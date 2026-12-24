-- Fix PL/pgSQL variable/column ambiguity in payment confirmation.
-- Apply after 004_workflow_hardening.sql. Safe for existing installations.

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
  payment_row public.payments;
  quote_row public.quotes;
  v_rfq_id uuid;
  v_rfq_status public.rfq_status;
  v_awb text;
begin
  -- Resolve the RFQ first, then lock it before locking the payment row.
  -- Prefix local variables to avoid collisions with table column names.
  select pay.rfq_id into v_rfq_id
  from public.payments as pay
  where pay.gateway_reference = p_reference;

  if not found then
    raise exception 'unknown reference';
  end if;

  select rfq.status into v_rfq_status
  from public.rfqs as rfq
  where rfq.id = v_rfq_id
  for update;

  if not found then
    raise exception 'request not found';
  end if;

  select pay.* into payment_row
  from public.payments as pay
  where pay.gateway_reference = p_reference
  for update;

  if not found then
    raise exception 'unknown reference';
  end if;

  -- Webhook retries are idempotent. Return the already-created AWB.
  if payment_row.status = 'confirmed' then
    select shipment.awb into v_awb
    from public.shipments as shipment
    where shipment.rfq_id = payment_row.rfq_id;

    return v_awb;
  end if;

  select quote.* into quote_row
  from public.quotes as quote
  where quote.id = payment_row.quote_id
    and quote.rfq_id = payment_row.rfq_id;

  if payment_row.status <> 'pending'
     or quote_row.id is null
     or p_amount <> quote_row.total_kobo
     or payment_row.amount_kobo <> quote_row.total_kobo then
    raise exception 'payment does not match';
  end if;

  if payment_row.method = 'bank_transfer'
     and payment_row.created_at > quote_row.valid_until then
    raise exception 'quote expired';
  end if;

  if v_rfq_status not in ('QUOTE_ACCEPTED', 'PAYMENT_VERIFYING') then
    raise exception 'not awaiting payment';
  end if;

  loop
    v_awb := 'SG-' || lpad(floor(random() * 100000000)::text, 8, '0');
    exit when not exists (
      select 1
      from public.shipments as shipment
      where shipment.awb = v_awb
    );
  end loop;

  update public.payments
  set status = 'confirmed',
      authorization_url = null
  where id = payment_row.id;

  update public.rfqs
  set status = 'PAID_AND_BOOKED'
  where id = payment_row.rfq_id;

  insert into public.shipments (rfq_id, awb)
  values (payment_row.rfq_id, v_awb);

  insert into public.shipment_milestones (rfq_id, status)
  values (payment_row.rfq_id, 'PAID_AND_BOOKED');

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    p_actor,
    'awb_issued',
    payment_row.rfq_id,
    jsonb_build_object('awb', v_awb)
  );

  return v_awb;
end;
$$;

revoke execute on function public.confirm_payment(text, bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_payment(text, bigint, uuid)
  to service_role;

comment on function public.confirm_payment(text, bigint, uuid)
  is 'Confirms a verified shipment payment and issues one AWB. Safe for webhook retries.';
