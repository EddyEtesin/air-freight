-- Customer request archiving with payment and staff-workflow safeguards.
-- Apply after 005_payment_confirmation_ambiguity_fix.sql.

alter table public.rfqs
  add column if not exists archived_at timestamptz;

create index if not exists rfqs_active_pricing_queue_idx
  on public.rfqs (created_at)
  where archived_at is null and status = 'RFQ_SUBMITTED';

-- Customers may hide only their own unbooked requests. Financial and audit
-- records remain intact. A payment must be rejected or absent before archive.
create or replace function public.archive_own_rfq(p_rfq uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required';
  end if;

  select rfq.* into v_rfq
  from public.rfqs as rfq
  where rfq.id = p_rfq
    and rfq.shipper_id = v_user
  for update;

  if not found then
    raise exception 'request not found';
  end if;

  if v_rfq.archived_at is not null then
    return;
  end if;

  if v_rfq.status not in ('RFQ_SUBMITTED', 'QUOTED', 'QUOTE_ACCEPTED', 'DECLINED') then
    raise exception 'this request can no longer be removed';
  end if;

  if exists (
    select 1
    from public.payments as payment
    where payment.rfq_id = p_rfq
      and payment.status in ('pending', 'confirmed')
  ) then
    raise exception 'payment must be resolved before removing this request';
  end if;

  if exists (
    select 1
    from public.shipments as shipment
    where shipment.rfq_id = p_rfq
  ) then
    raise exception 'a booked shipment cannot be removed';
  end if;

  update public.rfqs
  set archived_at = now()
  where id = p_rfq
    and shipper_id = v_user
    and archived_at is null;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    v_user,
    'customer_request_archived',
    p_rfq,
    jsonb_build_object('previous_status', v_rfq.status)
  );
end;
$$;

revoke execute on function public.archive_own_rfq(uuid)
  from public, anon;
grant execute on function public.archive_own_rfq(uuid)
  to authenticated;

-- Archived requests cannot be reserved for a new Paystack checkout.
create or replace function public.reserve_paystack_payment(
  p_rfq uuid,
  p_user uuid,
  p_reference text
)
returns table(reference text, amount_kobo bigint, authorization_url text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rfqs;
  q public.quotes;
  p public.payments;
begin
  select * into r
  from public.rfqs
  where id = p_rfq
    and shipper_id = p_user
    and archived_at is null
  for update;

  if not found or r.status <> 'QUOTE_ACCEPTED' then
    raise exception 'request is not awaiting payment';
  end if;

  select * into q
  from public.quotes
  where rfq_id = p_rfq
  order by created_at desc
  limit 1
  for update;

  if q.id is null or q.valid_until <= now() then
    raise exception 'quote expired or unavailable';
  end if;

  select * into p
  from public.payments
  where rfq_id = p_rfq and status = 'pending'
  order by created_at desc
  limit 1
  for update;

  if found then
    if p.method <> 'paystack' or p.quote_id <> q.id then
      raise exception 'another payment is awaiting verification';
    end if;
    return query select p.gateway_reference, p.amount_kobo, p.authorization_url;
    return;
  end if;

  insert into public.payments (
    rfq_id, quote_id, method, gateway_reference, amount_kobo
  ) values (
    p_rfq, q.id, 'paystack', p_reference, q.total_kobo
  );

  return query select p_reference, q.total_kobo, null::text;
end;
$$;

revoke execute on function public.reserve_paystack_payment(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.reserve_paystack_payment(uuid, uuid, text)
  to service_role;

-- Bank transfers cannot be started for archived requests.
create or replace function public.submit_transfer(
  p_rfq uuid,
  p_user uuid,
  p_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotes;
begin
  perform 1
  from public.rfqs
  where id = p_rfq
    and shipper_id = p_user
    and status = 'QUOTE_ACCEPTED'
    and archived_at is null
  for update;

  if not found then
    raise exception 'not awaiting payment';
  end if;

  if p_path is null
     or p_path not like p_user::text || '/' || p_rfq::text || '/%' then
    raise exception 'invalid receipt path';
  end if;

  if exists (
    select 1 from public.payments
    where rfq_id = p_rfq and status = 'pending'
  ) then
    raise exception 'another payment is already pending';
  end if;

  select * into q
  from public.quotes
  where rfq_id = p_rfq
  order by created_at desc
  limit 1
  for update;

  if q.id is null or q.valid_until <= now() then
    raise exception 'quote expired';
  end if;

  insert into public.payments (
    rfq_id, quote_id, method, gateway_reference, amount_kobo, receipt_path
  ) values (
    p_rfq, q.id, 'bank_transfer', 'BT-' || gen_random_uuid(), q.total_kobo, p_path
  );

  update public.rfqs
  set status = 'PAYMENT_VERIFYING'
  where id = p_rfq and archived_at is null;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_user, 'transfer_submitted', p_rfq, jsonb_build_object('receipt_path', p_path));
end;
$$;

revoke execute on function public.submit_transfer(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.submit_transfer(uuid, uuid, text)
  to service_role;

-- Enforce the pricing role and active-request state inside the database
-- function as well as in the server action.
create or replace function public.send_quote(
  p_rfq uuid,
  p_actor uuid,
  p_breakdown jsonb,
  p_total bigint,
  p_buy numeric,
  p_margin numeric,
  p_hours int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q uuid;
begin
  if not exists (
    select 1
    from public.profiles as profile
    where profile.id = p_actor
      and profile.role in ('pricing_desk', 'admin')
  ) then
    raise exception 'not authorised to price requests';
  end if;

  perform 1
  from public.rfqs as rfq
  where rfq.id = p_rfq
    and rfq.status = 'RFQ_SUBMITTED'
    and rfq.archived_at is null
  for update;

  if not found then
    raise exception 'request is not waiting for a quote';
  end if;

  insert into public.quotes (rfq_id, breakdown, total_kobo, valid_until)
  values (p_rfq, p_breakdown, p_total, now() + make_interval(hours => p_hours))
  returning id into q;

  insert into public.quote_costs (quote_id, airline_buy_rate_ngn, margin_ngn)
  values (q, p_buy, p_margin);

  update public.rfqs
  set status = 'QUOTED'
  where id = p_rfq and archived_at is null;

  insert into public.audit_logs (actor_id, action, entity_id)
  values (p_actor, 'quote_priced', p_rfq);
end;
$$;

revoke execute on function public.send_quote(uuid, uuid, jsonb, bigint, numeric, numeric, int)
  from public, anon, authenticated;
grant execute on function public.send_quote(uuid, uuid, jsonb, bigint, numeric, numeric, int)
  to service_role;

comment on column public.rfqs.archived_at
  is 'When set, the request is hidden from the customer active list and staff pricing queue. Related payment and audit records are retained.';
