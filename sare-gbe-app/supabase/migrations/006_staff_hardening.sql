-- 006_staff_hardening.sql
-- Harden dashboard views and reconcile cargo adjustment invoices through the
-- existing finance bank-transfer review queue.
begin;

-- Keep staff roster email addresses in profiles for secure administration.
alter table public.profiles
  add column if not exists email text;

update public.profiles p
set email=u.email
from auth.users u
where u.id=p.id and p.email is null;

create or replace function public.handle_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $profile_handle$
begin
  insert into public.profiles(id,email,full_name)
  values(
    new.id,
    new.email,
    nullif(new.raw_user_meta_data->>'full_name','')
  )
  on conflict(id) do update
    set email=excluded.email,
        full_name=coalesce(public.profiles.full_name,excluded.full_name);

  if new.email_confirmed_at is not null then
    update public.rfqs
    set shipper_id=new.id
    where shipper_id is null
      and lower(contact_email)=lower(new.email);
  end if;
  return new;
end
$profile_handle$;

-- Extend database audit capture to adjustments and the manual request archive.
drop trigger if exists audit_shipment_adjustment_invoices on public.shipment_adjustment_invoices;
create trigger audit_shipment_adjustment_invoices
after insert or update or delete on public.shipment_adjustment_invoices
for each row execute function public.capture_row_audit();

drop trigger if exists audit_legacy_requests on public.legacy_requests;
create trigger audit_legacy_requests
after insert or update or delete on public.legacy_requests
for each row execute function public.capture_row_audit();

-- Adjustment invoice transfers use the same private receipt bucket and finance
-- review queue as ordinary shipment transfers.
alter table public.bank_transfers
  add column if not exists adjustment_invoice_id uuid
    references public.shipment_adjustment_invoices(id);

create index if not exists bank_transfers_adjustment_invoice_idx
  on public.bank_transfers(adjustment_invoice_id)
  where adjustment_invoice_id is not null;

create unique index if not exists one_open_adjustment_transfer_per_invoice
  on public.bank_transfers(adjustment_invoice_id)
  where adjustment_invoice_id is not null
    and status in ('pending_review','flagged');

-- Views must execute with the querying user's privileges so the underlying
-- table RLS policies are respected for authenticated staff.
create or replace view public.dashboard_kpis_today
with (security_invoker = true)
as
select
  (select count(*) from public.shipments s where s.cargo_status not in ('delivered')) as active_shipments,
  (select count(*) from public.shipments s where s.cargo_status in ('awaiting_verification','held')) as pending_cargo_verification,
  (select count(*) from public.bank_transfers t where t.status in ('pending_review','flagged')) as unreconciled_transfers,
  (
    (select coalesce(sum(p.amount_kobo)/100.0,0)
      from public.payments p
      where p.status='confirmed' and p.created_at>=date_trunc('day',now()))
    +
    (select coalesce(sum(t.amount_ngn),0)
      from public.bank_transfers t
      where t.status='matched'
        and t.rfq_id is null
        and t.adjustment_invoice_id is null
        and t.created_at>=date_trunc('day',now()))
  ) as todays_air_freight_revenue_ngn;
grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_activity_7d
with (security_invoker = true)
as
with shipment_volume as (
  select s.created_at::date as activity_date,s.origin_iata,s.destination_iata,
         count(*)::integer as shipment_count,0::numeric as revenue_ngn
  from public.shipments s
  where s.created_at >= current_date - 6
    and s.origin_iata is not null and s.destination_iata is not null
  group by s.created_at::date,s.origin_iata,s.destination_iata
),
payment_revenue as (
  select p.created_at::date as activity_date,s.origin_iata,s.destination_iata,
         0::integer as shipment_count,coalesce(sum(p.amount_kobo)/100.0,0) as revenue_ngn
  from public.payments p
  join public.shipments s on s.rfq_id=p.rfq_id
  where p.status='confirmed' and p.created_at >= current_date - 6
    and s.origin_iata is not null and s.destination_iata is not null
  group by p.created_at::date,s.origin_iata,s.destination_iata
),
manual_transfer_revenue as (
  select coalesce(t.reviewed_at,t.created_at)::date as activity_date,s.origin_iata,s.destination_iata,
         0::integer as shipment_count,coalesce(sum(t.amount_ngn),0) as revenue_ngn
  from public.bank_transfers t
  join public.shipments s on s.id=t.shipment_id
  where t.status='matched'
    and t.rfq_id is null
    and t.adjustment_invoice_id is null
    and coalesce(t.reviewed_at,t.created_at) >= current_date - 6
    and s.origin_iata is not null and s.destination_iata is not null
  group by coalesce(t.reviewed_at,t.created_at)::date,s.origin_iata,s.destination_iata
),
combined as (
  select * from shipment_volume
  union all select * from payment_revenue
  union all select * from manual_transfer_revenue
)
select activity_date,origin_iata,destination_iata,
       sum(shipment_count)::integer as shipment_count,
       sum(revenue_ngn) as revenue_ngn
from combined
group by activity_date,origin_iata,destination_iata;
grant select on public.dashboard_route_activity_7d to authenticated;

create or replace function public.record_adjustment_invoice_transfer(
  p_invoice_id uuid,
  p_transfer_ref text,
  p_amount_ngn numeric,
  p_receipt_path text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.shipment_adjustment_invoices;
  s public.shipments;
  v_transfer_id uuid;
begin
  if not public.has_role('finance','admin') then
    raise exception 'Not authorised';
  end if;

  select * into i
  from public.shipment_adjustment_invoices
  where id=p_invoice_id
  for update;

  if not found or i.status<>'pending' then
    raise exception 'Adjustment invoice not found or already settled';
  end if;
  if i.amount_ngn<=0 then
    raise exception 'No additional payment is due for this adjustment invoice';
  end if;
  if p_amount_ngn<=0 or round(p_amount_ngn,2)<>round(i.amount_ngn,2) then
    raise exception 'Payment amount must match the adjustment invoice amount';
  end if;
  if trim(coalesce(p_transfer_ref,''))='' or trim(coalesce(p_receipt_path,''))='' then
    raise exception 'A bank reference and receipt are required';
  end if;
  if p_receipt_path not like 'adjustments/'||p_invoice_id::text||'/%' then
    raise exception 'Invalid adjustment receipt location';
  end if;

  select * into s from public.shipments where id=i.shipment_id;
  if not found then
    raise exception 'Shipment for this adjustment invoice was not found';
  end if;

  insert into public.bank_transfers(
    shipment_id,adjustment_invoice_id,transfer_ref,waybill_id,amount_ngn,
    receipt_path,status,created_by
  ) values (
    s.id,i.id,upper(trim(p_transfer_ref)),s.awb,p_amount_ngn,
    p_receipt_path,'pending_review',auth.uid()
  )
  returning id into v_transfer_id;

  return v_transfer_id;
end
$$;
revoke all on function public.record_adjustment_invoice_transfer(uuid,text,numeric,text) from public,anon;
grant execute on function public.record_adjustment_invoice_transfer(uuid,text,numeric,text) to authenticated,service_role;

-- A positive-value invoice cannot be settled without a matched bank transfer.
-- Zero-value discrepancies may be settled because no additional payment is due.
create or replace function public.settle_adjustment_invoice(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.shipment_adjustment_invoices;
  v_rfq_id uuid;
  v_released boolean;
begin
  if not public.has_role('finance','admin') then
    raise exception 'Not authorised';
  end if;

  select * into i
  from public.shipment_adjustment_invoices
  where id=p_invoice_id
  for update;

  if not found or i.status<>'pending' then
    raise exception 'Adjustment invoice not found or already settled';
  end if;

  if i.amount_ngn>0 and not exists (
    select 1
    from public.bank_transfers t
    where t.adjustment_invoice_id=i.id
      and t.status='matched'
      and round(t.amount_ngn,2)=round(i.amount_ngn,2)
  ) then
    raise exception 'A matching bank transfer must be approved before settling this invoice';
  end if;

  update public.shipment_adjustment_invoices
  set status='paid',paid_at=now(),settled_by=auth.uid()
  where id=i.id;

  update public.shipments s
  set cargo_status='verified',updated_at=now()
  where s.id=i.shipment_id
    and s.cargo_status='held'
    and not exists (
      select 1
      from public.shipment_adjustment_invoices x
      where x.shipment_id=i.shipment_id and x.status='pending'
    );

  v_released := found;

  select s.rfq_id into v_rfq_id
  from public.shipments s
  where s.id=i.shipment_id;

  if v_released and v_rfq_id is not null then
    update public.rfqs
    set status='RECEIVED_TERMINAL'
    where id=v_rfq_id and status='PAID_AND_BOOKED';

    if found then
      insert into public.shipment_milestones(rfq_id,status)
      values(v_rfq_id,'RECEIVED_TERMINAL');
    end if;
  end if;
end
$$;
revoke all on function public.settle_adjustment_invoice(uuid) from public,anon;
grant execute on function public.settle_adjustment_invoice(uuid) to authenticated,service_role;

-- Approving an adjustment transfer first records the matched receipt, then
-- settles the invoice through the evidence-checking function above.
create or replace function public.approve_bank_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.bank_transfers;
  p public.payments;
  v_shipment_id uuid;
  i public.shipment_adjustment_invoices;
begin
  if not public.has_role('finance','admin') then
    raise exception 'Not authorised';
  end if;

  select * into t
  from public.bank_transfers
  where id=p_transfer_id
  for update;

  if not found or t.status not in ('pending_review','flagged') then
    raise exception 'Transfer not found or no longer awaiting review';
  end if;

  if t.adjustment_invoice_id is not null then
    select * into i
    from public.shipment_adjustment_invoices
    where id=t.adjustment_invoice_id
    for update;

    if not found or i.status<>'pending' then
      raise exception 'Adjustment invoice is no longer awaiting payment';
    end if;
    if t.shipment_id is distinct from i.shipment_id
       or round(t.amount_ngn,2)<>round(i.amount_ngn,2) then
      raise exception 'Transfer does not match the adjustment invoice';
    end if;

    update public.bank_transfers
    set status='matched',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
    where id=t.id;

    perform public.settle_adjustment_invoice(i.id);
    return;
  end if;

  if t.rfq_id is not null then
    select * into p
    from public.payments
    where rfq_id=t.rfq_id
      and method='bank_transfer'
      and status='pending'
    order by created_at desc
    limit 1
    for update;

    if p.id is null then
      raise exception 'No pending customer bank-transfer payment exists';
    end if;

    perform public.confirm_payment(p.gateway_reference,p.amount_kobo,auth.uid());
    select id into v_shipment_id from public.shipments where rfq_id=t.rfq_id;
    update public.bank_transfers set shipment_id=v_shipment_id where id=t.id;
  end if;

  if t.shipment_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where id=t.shipment_id;
  elsif v_shipment_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where id=v_shipment_id;
  end if;

  update public.bank_transfers
  set status='matched',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  where id=t.id;
end
$$;
revoke all on function public.approve_bank_transfer(uuid) from public,anon;
grant execute on function public.approve_bank_transfer(uuid) to authenticated,service_role;

-- Ensure receipt uploads are kept private and finance-readable.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='storage'
      and tablename='objects'
      and policyname='finance staff read payment receipts'
  ) then
    create policy "finance staff read payment receipts"
      on storage.objects for select to authenticated
      using(bucket_id='payment-receipts' and public.has_role('finance','admin'));
  end if;
end
$$;

commit;
