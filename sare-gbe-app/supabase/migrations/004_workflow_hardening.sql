-- Sáré-gbé Express workflow hardening and dispatch support.
-- Apply after 003_bank_transfer.sql.

alter table public.payments
  add column if not exists authorization_url text;

update storage.buckets
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png']
where id = 'receipts';

-- A payment row is reserved while Paystack initialisation is in progress.
-- Reuse an existing pending Paystack reference instead of creating duplicates.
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
  where id = p_rfq and shipper_id = p_user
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

-- Bank transfers must not race an existing Paystack attempt.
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
  where id = p_rfq;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_user, 'transfer_submitted', p_rfq, jsonb_build_object('receipt_path', p_path));
end;
$$;

revoke execute on function public.submit_transfer(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.submit_transfer(uuid, uuid, text)
  to service_role;

-- A Paystack event is only allowed to confirm a Paystack-created payment.
-- paid_at is checked against quote validity, rather than webhook arrival time.
create or replace function public.confirm_paystack_payment(
  p_reference text,
  p_amount bigint,
  p_paid_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  q public.quotes;
begin
  -- Do not lock the payment row here. confirm_payment locks RFQ then payment,
  -- matching reservation order and avoiding payment/RFQ lock inversion.
  select * into p
  from public.payments
  where gateway_reference = p_reference;

  if not found then
    raise exception 'unknown reference';
  end if;
  if p.method <> 'paystack' then
    raise exception 'payment method mismatch';
  end if;
  if p.status = 'confirmed' then
    return (select awb from public.shipments where rfq_id = p.rfq_id);
  end if;
  if p.status <> 'pending' then
    raise exception 'payment is no longer pending';
  end if;

  select * into q
  from public.quotes
  where id = p.quote_id and rfq_id = p.rfq_id;

  if q.id is null
     or p_amount <> q.total_kobo
     or p.amount_kobo <> q.total_kobo then
    raise exception 'payment amount does not match';
  end if;
  if p_paid_at is null or p_paid_at > q.valid_until then
    raise exception 'payment was made after the quote expired';
  end if;

  return public.confirm_payment(p_reference, p_amount, null);
end;
$$;

revoke execute on function public.confirm_paystack_payment(text, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function public.confirm_paystack_payment(text, bigint, timestamptz)
  to service_role;

-- Lock the RFQ before the payment row. This is the same order used by the
-- payment reservation and bank-transfer submission functions.
create or replace function public.confirm_payment(
  p_reference text,
  p_amount bigint,
  p_actor uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  q public.quotes;
  rfq_id uuid;
  rfq_current_status public.rfq_status;
  code text;
begin
  select payments.rfq_id into rfq_id
  from public.payments
  where gateway_reference = p_reference;

  if not found then
    raise exception 'unknown reference';
  end if;

  select status into rfq_current_status
  from public.rfqs
  where id = rfq_id
  for update;

  if not found then
    raise exception 'request not found';
  end if;

  select * into p
  from public.payments
  where gateway_reference = p_reference
  for update;

  if not found then
    raise exception 'unknown reference';
  end if;

  if p.status = 'confirmed' then
    return (select awb from public.shipments where rfq_id = p.rfq_id);
  end if;

  select * into q
  from public.quotes
  where id = p.quote_id and rfq_id = p.rfq_id;

  if p.status <> 'pending'
     or q.id is null
     or p_amount <> q.total_kobo
     or p.amount_kobo <> q.total_kobo then
    raise exception 'payment does not match';
  end if;

  if p.method = 'bank_transfer' and p.created_at > q.valid_until then
    raise exception 'quote expired';
  end if;

  if rfq_current_status not in ('QUOTE_ACCEPTED', 'PAYMENT_VERIFYING') then
    raise exception 'not awaiting payment';
  end if;

  loop
    code := 'SG-' || lpad(floor(random() * 100000000)::text, 8, '0');
    exit when not exists (
      select 1 from public.shipments where awb = code
    );
  end loop;

  update public.payments
  set status = 'confirmed', authorization_url = null
  where id = p.id;

  update public.rfqs
  set status = 'PAID_AND_BOOKED'
  where id = p.rfq_id;

  insert into public.shipments (rfq_id, awb)
  values (p.rfq_id, code);

  insert into public.shipment_milestones (rfq_id, status)
  values (p.rfq_id, 'PAID_AND_BOOKED');

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_actor, 'awb_issued', p.rfq_id, jsonb_build_object('awb', code));

  return code;
end;
$$;

revoke execute on function public.confirm_payment(text, bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_payment(text, bigint, uuid)
  to service_role;

-- Reject only a pending bank transfer and roll the shipment back atomically.
create or replace function public.reject_bank_transfer(
  p_payment uuid,
  p_actor uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_actor and role in ('finance', 'admin')
  ) then
    raise exception 'not authorised';
  end if;

  select * into p
  from public.payments
  where id = p_payment
  for update;

  if not found or p.method <> 'bank_transfer' or p.status <> 'pending' then
    raise exception 'bank transfer is not pending';
  end if;

  update public.payments
  set status = 'rejected'
  where id = p_payment;

  update public.rfqs
  set status = 'QUOTE_ACCEPTED'
  where id = p.rfq_id and status = 'PAYMENT_VERIFYING';

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_actor, 'payment_rejected', p.rfq_id,
          jsonb_build_object('payment_id', p_payment));
end;
$$;

revoke execute on function public.reject_bank_transfer(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.reject_bank_transfer(uuid, uuid)
  to service_role;

-- Controlled shipment updates. The caller's role is checked again in the database.
create or replace function public.update_shipment_status(
  p_rfq uuid,
  p_actor uuid,
  p_status public.rfq_status,
  p_flight_number text default null,
  p_recipient_name text default null,
  p_pod_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status public.rfq_status;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_actor and role in ('ops_agent', 'admin')
  ) then
    raise exception 'not authorised';
  end if;

  select status into current_status
  from public.rfqs
  where id = p_rfq
  for update;

  if current_status is null then
    raise exception 'shipment not found';
  end if;

  if (current_status::text || '>' || p_status::text) <> all (array[
    'PAID_AND_BOOKED>RECEIVED_TERMINAL',
    'RECEIVED_TERMINAL>SCREENED_MANIFESTED',
    'SCREENED_MANIFESTED>DEPARTED_ORIGIN',
    'DEPARTED_ORIGIN>ARRIVED_DESTINATION',
    'ARRIVED_DESTINATION>OUT_FOR_DELIVERY',
    'OUT_FOR_DELIVERY>DELIVERED'
  ]) then
    raise exception 'invalid shipment status transition';
  end if;

  if p_status = 'DELIVERED'
     and (nullif(trim(p_recipient_name), '') is null
          or nullif(trim(p_pod_path), '') is null
          or p_pod_path not like p_rfq::text || '/%') then
    raise exception 'recipient and proof of delivery are required';
  end if;

  update public.shipments
  set flight_number = coalesce(nullif(trim(p_flight_number), ''), flight_number),
      recipient_name = coalesce(nullif(trim(p_recipient_name), ''), recipient_name),
      pod_path = coalesce(nullif(trim(p_pod_path), ''), pod_path)
  where rfq_id = p_rfq;

  if not found then
    raise exception 'shipment record not found';
  end if;

  update public.rfqs
  set status = p_status
  where id = p_rfq;

  insert into public.shipment_milestones (rfq_id, status)
  values (p_rfq, p_status);

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_actor, 'shipment_status_updated', p_rfq,
          jsonb_build_object('from', current_status, 'to', p_status,
                             'flight_number', p_flight_number,
                             'recipient_name', p_recipient_name));
end;
$$;

revoke execute on function public.update_shipment_status(uuid, uuid, public.rfq_status, text, text, text)
  from public, anon, authenticated;
grant execute on function public.update_shipment_status(uuid, uuid, public.rfq_status, text, text, text)
  to service_role;


-- Private storage for receipts and proof-of-delivery documents.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proof-of-delivery', 'proof-of-delivery', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
