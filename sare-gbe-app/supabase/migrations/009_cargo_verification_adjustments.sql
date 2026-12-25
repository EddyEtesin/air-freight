-- Cargo intake verification, balance collection and refunds for instant air-freight quotations.
-- Apply after 008_air_freight_tariffs.sql.

alter table public.rfqs
  add column if not exists requires_weight_verification boolean not null default false,
  add column if not exists cargo_verification_status text
    check (cargo_verification_status in (
      'awaiting_payment',
      'awaiting_intake',
      'adjustment_due',
      'refund_due',
      'refund_processing',
      'completed'
    ));

create table if not exists public.weight_adjustments (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null unique references public.rfqs(id),
  quote_id uuid not null references public.quotes(id),
  estimated_total_kobo bigint not null check (estimated_total_kobo > 0),
  actual_total_kobo bigint not null check (actual_total_kobo > 0),
  initial_paid_kobo bigint not null check (initial_paid_kobo > 0),
  adjustment_kobo bigint not null,
  verified_actual_kg numeric(12,3) not null check (verified_actual_kg > 0),
  verified_volumetric_kg numeric(12,3) not null check (verified_volumetric_kg > 0),
  verified_chargeable_kg numeric(12,3) not null check (verified_chargeable_kg > 0),
  verified_items jsonb not null,
  final_breakdown jsonb not null,
  status text not null check (status in ('balance_due','refund_due','refund_processing','settled')),
  refund_status text not null default 'not_started'
    check (refund_status in ('not_started','pending','processing','processed','failed','needs_attention')),
  paystack_refund_reference text unique,
  paystack_transaction_reference text,
  refund_amount_kobo bigint not null default 0 check (refund_amount_kobo >= 0),
  refund_reference text,
  refund_completed_at timestamptz,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (adjustment_kobo = actual_total_kobo - initial_paid_kobo),
  check (
    (adjustment_kobo > 0 and status in ('balance_due','settled') and refund_amount_kobo = 0)
    or
    (adjustment_kobo < 0 and status in ('refund_due','refund_processing','settled')
      and refund_amount_kobo = abs(adjustment_kobo))
    or
    (adjustment_kobo = 0 and status = 'settled' and refund_amount_kobo = 0)
  )
);

alter table public.payments
  add column if not exists payment_purpose text not null default 'initial'
    check (payment_purpose in ('initial','weight_adjustment')),
  add column if not exists weight_adjustment_id uuid
    references public.weight_adjustments(id);

create index if not exists weight_adjustments_status_idx
  on public.weight_adjustments(status, created_at);
create unique index if not exists payments_one_pending_weight_adjustment
  on public.payments(weight_adjustment_id)
  where weight_adjustment_id is not null and status = 'pending';

alter table public.weight_adjustments enable row level security;
revoke all on public.weight_adjustments from anon, authenticated;
grant select on public.weight_adjustments to authenticated;
grant all on public.weight_adjustments to service_role;

create policy weight_adjustment_customer_read on public.weight_adjustments
  for select to authenticated
  using (public.owns(rfq_id) or public.has_role('pricing_desk','ops_agent','finance','admin'));

-- Only verified, settled cargo can receive an airway bill.
create or replace function public.issue_verified_airway_bill(
  p_rfq uuid,
  p_actor uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_awb text;
  v_adjustment public.weight_adjustments;
begin
  select * into v_adjustment
  from public.weight_adjustments
  where rfq_id = p_rfq
  for update;

  if not found or v_adjustment.status <> 'settled' then
    raise exception 'cargo price adjustment is not settled';
  end if;

  select shipment.awb into v_awb
  from public.shipments as shipment
  where shipment.rfq_id = p_rfq;

  if v_awb is not null then
    return v_awb;
  end if;

  loop
    v_awb := 'SG-' || lpad(floor(random() * 100000000)::text, 8, '0');
    exit when not exists (select 1 from public.shipments where awb = v_awb);
  end loop;

  insert into public.shipments (rfq_id, awb)
  values (p_rfq, v_awb);

  update public.rfqs
  set status = 'PAID_AND_BOOKED',
      cargo_verification_status = 'completed'
  where id = p_rfq;

  insert into public.shipment_milestones (rfq_id, status)
  values (p_rfq, 'PAID_AND_BOOKED');

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    p_actor,
    'verified_awb_issued',
    p_rfq,
    jsonb_build_object(
      'awb', v_awb,
      'estimated_total_kobo', v_adjustment.estimated_total_kobo,
      'actual_total_kobo', v_adjustment.actual_total_kobo,
      'adjustment_kobo', v_adjustment.adjustment_kobo
    )
  );

  return v_awb;
end;
$$;

revoke execute on function public.issue_verified_airway_bill(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.issue_verified_airway_bill(uuid,uuid)
  to service_role;

-- Instant quotations are explicitly marked for physical cargo verification.
create or replace function public.create_instant_air_freight_quote(
  p_shipper uuid,
  p_email text,
  p_phone text,
  p_origin text,
  p_destination text,
  p_details jsonb,
  p_chargeable_kg numeric,
  p_actual_kg numeric,
  p_volumetric_kg numeric,
  p_rate_card_id uuid,
  p_pricing_snapshot jsonb,
  p_total_kobo bigint,
  p_valid_hours integer,
  p_policy_version text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq uuid;
  v_quote uuid;
begin
  if p_policy_version is null or trim(p_policy_version) = '' then
    raise exception 'weight adjustment policy acknowledgement is required';
  end if;
  if p_chargeable_kg <= 0 or p_actual_kg <= 0 or p_volumetric_kg <= 0
     or p_total_kobo <= 0 or p_valid_hours < 1 or p_valid_hours > 168 then
    raise exception 'invalid quotation values';
  end if;
  if not exists (
    select 1 from public.air_freight_rate_cards as card
    where card.id = p_rate_card_id and card.active = true
  ) then
    raise exception 'tariff is no longer active';
  end if;

  insert into public.rfqs (
    shipper_id, contact_email, contact_phone, origin, destination, details,
    chargeable_kg, pricing_rate_card_id, pricing_snapshot,
    estimated_actual_kg, estimated_volumetric_kg,
    weight_adjustment_policy_accepted_at, weight_adjustment_policy_version,
    requires_weight_verification, cargo_verification_status
  ) values (
    p_shipper, p_email, p_phone, p_origin, p_destination, p_details,
    p_chargeable_kg, p_rate_card_id, p_pricing_snapshot,
    p_actual_kg, p_volumetric_kg,
    now(), p_policy_version,
    true, 'awaiting_payment'
  ) returning id into v_rfq;

  insert into public.quotes (rfq_id, breakdown, total_kobo, valid_until)
  values (
    v_rfq,
    p_pricing_snapshot -> 'breakdown',
    p_total_kobo,
    now() + make_interval(hours => p_valid_hours)
  ) returning id into v_quote;

  update public.rfqs
  set status = 'QUOTED'
  where id = v_rfq;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    p_shipper,
    'instant_quote_generated',
    v_rfq,
    jsonb_build_object(
      'quote_id', v_quote,
      'rate_card_id', p_rate_card_id,
      'chargeable_kg', p_chargeable_kg,
      'policy_version', p_policy_version
    )
  );

  return v_rfq;
end;
$$;

revoke execute on function public.create_instant_air_freight_quote(
  uuid,text,text,text,text,jsonb,numeric,numeric,numeric,uuid,jsonb,bigint,integer,text
) from public, anon, authenticated;
grant execute on function public.create_instant_air_freight_quote(
  uuid,text,text,text,text,jsonb,numeric,numeric,numeric,uuid,jsonb,bigint,integer,text
) to service_role;

create function public.record_cargo_weight_verification(
  p_rfq uuid,
  p_actor uuid,
  p_verified_items jsonb,
  p_actual_kg numeric,
  p_volumetric_kg numeric,
  p_chargeable_kg numeric,
  p_final_breakdown jsonb,
  p_final_total_kobo bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_quote public.quotes;
  v_paid bigint;
  v_adjustment bigint;
  v_status text;
  v_id uuid;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to verify cargo weight';
  end if;

  select * into v_rfq
  from public.rfqs
  where id = p_rfq
  for update;

  if not found
     or v_rfq.requires_weight_verification is not true
     or v_rfq.status <> 'QUOTE_ACCEPTED'
     or v_rfq.cargo_verification_status <> 'awaiting_intake' then
    raise exception 'request is not awaiting physical cargo verification';
  end if;

  if exists (select 1 from public.weight_adjustments where rfq_id = p_rfq) then
    raise exception 'cargo has already been verified';
  end if;

  select * into v_quote
  from public.quotes
  where rfq_id = p_rfq
  order by created_at desc
  limit 1;

  if v_quote.id is null
     or p_final_total_kobo <= 0
     or p_actual_kg <= 0
     or p_volumetric_kg <= 0
     or p_chargeable_kg < greatest(p_actual_kg, p_volumetric_kg) then
    raise exception 'verified cargo or final quotation is invalid';
  end if;

  select coalesce(sum(payment.amount_kobo),0)::bigint into v_paid
  from public.payments as payment
  where payment.rfq_id = p_rfq
    and payment.payment_purpose = 'initial'
    and payment.status = 'confirmed';

  if v_paid <> v_quote.total_kobo then
    raise exception 'the initial quotation payment is not fully confirmed';
  end if;

  v_adjustment := p_final_total_kobo - v_paid;
  if v_adjustment > 0 then
    v_status := 'balance_due';
  elsif v_adjustment < 0 then
    v_status := 'refund_due';
  else
    v_status := 'settled';
  end if;

  insert into public.weight_adjustments (
    rfq_id, quote_id, estimated_total_kobo, actual_total_kobo,
    initial_paid_kobo, adjustment_kobo,
    verified_actual_kg, verified_volumetric_kg, verified_chargeable_kg,
    verified_items, final_breakdown, status, refund_amount_kobo, verified_by
  ) values (
    p_rfq, v_quote.id, v_quote.total_kobo, p_final_total_kobo,
    v_paid, v_adjustment,
    p_actual_kg, p_volumetric_kg, p_chargeable_kg,
    p_verified_items, p_final_breakdown, v_status,
    greatest(-v_adjustment, 0), p_actor
  ) returning id into v_id;

  update public.rfqs
  set cargo_verification_status = case
    when v_adjustment > 0 then 'adjustment_due'
    when v_adjustment < 0 then 'refund_due'
    else 'completed'
  end
  where id = p_rfq;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    p_actor,
    'cargo_weight_verified',
    p_rfq,
    jsonb_build_object(
      'weight_adjustment_id', v_id,
      'estimated_total_kobo', v_paid,
      'actual_total_kobo', p_final_total_kobo,
      'adjustment_kobo', v_adjustment,
      'verified_chargeable_kg', p_chargeable_kg
    )
  );

  if v_adjustment = 0 then
    perform public.issue_verified_airway_bill(p_rfq, p_actor);
  end if;

  return v_id;
end;
$$;

revoke execute on function public.record_cargo_weight_verification(
  uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint
) from public, anon, authenticated;
grant execute on function public.record_cargo_weight_verification(
  uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint
) to service_role;

-- A positive difference is collected as a separate payment against the verified amount.
create function public.reserve_weight_adjustment_payment(
  p_adjustment uuid,
  p_user uuid,
  p_reference text
)
returns table(reference text, amount_kobo bigint, authorization_url text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment public.weight_adjustments;
  v_rfq public.rfqs;
  v_quote public.quotes;
  v_payment public.payments;
begin
  select * into v_adjustment
  from public.weight_adjustments
  where id = p_adjustment
  for update;

  if not found or v_adjustment.status <> 'balance_due' then
    raise exception 'no weight adjustment is awaiting payment';
  end if;

  select * into v_rfq
  from public.rfqs
  where id = v_adjustment.rfq_id and shipper_id = p_user
  for update;

  if not found then
    raise exception 'request not found';
  end if;

  select * into v_quote from public.quotes where id = v_adjustment.quote_id;
  if v_quote.id is null then raise exception 'quotation not found'; end if;

  select * into v_payment
  from public.payments
  where weight_adjustment_id = p_adjustment and status = 'pending'
  order by created_at desc limit 1
  for update;

  if found then
    if v_payment.method <> 'paystack' then
      raise exception 'another payment method is awaiting verification';
    end if;
    return query select v_payment.gateway_reference, v_payment.amount_kobo, v_payment.authorization_url;
    return;
  end if;

  insert into public.payments (
    rfq_id, quote_id, method, gateway_reference, amount_kobo,
    payment_purpose, weight_adjustment_id
  ) values (
    v_rfq.id, v_quote.id, 'paystack', p_reference,
    v_adjustment.adjustment_kobo, 'weight_adjustment', p_adjustment
  );

  return query select p_reference, v_adjustment.adjustment_kobo, null::text;
end;
$$;

revoke execute on function public.reserve_weight_adjustment_payment(uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.reserve_weight_adjustment_payment(uuid,uuid,text)
  to service_role;

create function public.submit_weight_adjustment_transfer(
  p_adjustment uuid,
  p_user uuid,
  p_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment public.weight_adjustments;
  v_rfq public.rfqs;
  v_quote public.quotes;
begin
  select * into v_adjustment
  from public.weight_adjustments
  where id = p_adjustment and status = 'balance_due'
  for update;
  if not found then raise exception 'no weight adjustment is awaiting payment'; end if;

  select * into v_rfq
  from public.rfqs
  where id = v_adjustment.rfq_id
    and shipper_id = p_user
    and cargo_verification_status = 'adjustment_due'
  for update;
  if not found then raise exception 'request not found'; end if;

  if p_path is null or p_path not like p_user::text || '/' || v_rfq.id::text || '/%' then
    raise exception 'invalid receipt path';
  end if;

  if exists (select 1 from public.payments where weight_adjustment_id = p_adjustment and status = 'pending') then
    raise exception 'another adjustment payment is already pending';
  end if;

  select * into v_quote from public.quotes where id = v_adjustment.quote_id;
  if v_quote.id is null then raise exception 'quotation not found'; end if;

  insert into public.payments (
    rfq_id, quote_id, method, gateway_reference, amount_kobo, receipt_path,
    payment_purpose, weight_adjustment_id
  ) values (
    v_rfq.id, v_quote.id, 'bank_transfer', 'BT-' || gen_random_uuid(),
    v_adjustment.adjustment_kobo, p_path, 'weight_adjustment', p_adjustment
  );

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_user, 'weight_adjustment_transfer_submitted', v_rfq.id,
          jsonb_build_object('weight_adjustment_id', p_adjustment, 'amount_kobo', v_adjustment.adjustment_kobo));
end;
$$;

revoke execute on function public.submit_weight_adjustment_transfer(uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.submit_weight_adjustment_transfer(uuid,uuid,text)
  to service_role;

-- Reserve a refund reference before calling Paystack. Reusing the same reference
-- makes recovery from an uncertain API response safe.
create function public.reserve_weight_adjustment_refund(
  p_adjustment uuid,
  p_reference text
)
returns table(amount_kobo bigint, transaction_reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment public.weight_adjustments;
  v_transaction text;
begin
  select * into v_adjustment
  from public.weight_adjustments
  where id = p_adjustment
  for update;

  if not found or v_adjustment.status not in ('refund_due','refund_processing') then
    raise exception 'no refund is awaiting processing';
  end if;

  if v_adjustment.refund_status not in ('not_started','failed') then
    raise exception 'refund is already being processed or has been completed';
  end if;

  select gateway_reference into v_transaction
  from public.payments
  where rfq_id = v_adjustment.rfq_id
    and payment_purpose = 'initial'
    and method = 'paystack'
    and status = 'confirmed'
  order by created_at asc
  limit 1;

  if v_transaction is null then
    raise exception 'no confirmed Paystack transaction is available for this refund';
  end if;

  update public.weight_adjustments
  set refund_status = 'pending',
      status = 'refund_processing',
      paystack_refund_reference = p_reference,
      paystack_transaction_reference = v_transaction,
      updated_at = now()
  where id = p_adjustment;

  update public.rfqs set cargo_verification_status = 'refund_processing'
  where id = v_adjustment.rfq_id;

  return query select v_adjustment.refund_amount_kobo, v_transaction;
end;
$$;

revoke execute on function public.reserve_weight_adjustment_refund(uuid,text)
  from public, anon, authenticated;
grant execute on function public.reserve_weight_adjustment_refund(uuid,text)
  to service_role;

create function public.update_weight_adjustment_refund_status(
  p_refund_reference text,
  p_transaction_reference text,
  p_status text,
  p_amount_kobo bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment public.weight_adjustments;
begin
  if p_status not in ('pending','processing','processed','failed','needs_attention') then
    raise exception 'invalid refund status';
  end if;

  select * into v_adjustment
  from public.weight_adjustments
  where (p_refund_reference is not null and paystack_refund_reference = p_refund_reference)
     or (p_transaction_reference is not null and paystack_transaction_reference = p_transaction_reference)
  order by created_at desc
  limit 1
  for update;

  if not found then return false; end if;

  if p_amount_kobo is null or p_amount_kobo <> v_adjustment.refund_amount_kobo then
    raise exception 'refund amount does not match the expected adjustment';
  end if;

  if v_adjustment.status = 'settled' and v_adjustment.refund_status = 'processed' then
    return true;
  end if;

  if p_status = 'processed' then
    update public.weight_adjustments
    set refund_status = 'processed',
        status = 'settled',
        refund_reference = coalesce(p_refund_reference, paystack_refund_reference),
        refund_completed_at = now(),
        updated_at = now()
    where id = v_adjustment.id;

    update public.rfqs
    set cargo_verification_status = 'completed'
    where id = v_adjustment.rfq_id;

    perform public.issue_verified_airway_bill(v_adjustment.rfq_id, null);
  elsif p_status = 'failed' or p_status = 'needs_attention' then
    update public.weight_adjustments
    set refund_status = p_status, status = 'refund_due', updated_at = now()
    where id = v_adjustment.id;
    update public.rfqs
    set cargo_verification_status = 'refund_due'
    where id = v_adjustment.rfq_id;
  else
    update public.weight_adjustments
    set refund_status = p_status, status = 'refund_processing', updated_at = now()
    where id = v_adjustment.id;
    update public.rfqs
    set cargo_verification_status = 'refund_processing'
    where id = v_adjustment.rfq_id;
  end if;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    null,
    'weight_adjustment_refund_' || p_status,
    v_adjustment.rfq_id,
    jsonb_build_object('weight_adjustment_id', v_adjustment.id, 'refund_reference', p_refund_reference, 'amount_kobo', p_amount_kobo)
  );

  return true;
end;
$$;

revoke execute on function public.update_weight_adjustment_refund_status(text,text,text,bigint)
  from public, anon, authenticated;
grant execute on function public.update_weight_adjustment_refund_status(text,text,text,bigint)
  to service_role;

-- Bank-transfer refunds are sent outside Paystack and must be confirmed by Finance.
create function public.complete_manual_weight_adjustment_refund(
  p_adjustment uuid,
  p_actor uuid,
  p_reference text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment public.weight_adjustments;
  v_method text;
  v_awb text;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_actor and role in ('finance','admin')
  ) then
    raise exception 'not authorised to confirm a refund';
  end if;

  select * into v_adjustment
  from public.weight_adjustments
  where id = p_adjustment
    and status = 'refund_due'
    and refund_status = 'not_started'
  for update;
  if not found then raise exception 'refund is not awaiting manual completion'; end if;

  select method into v_method
  from public.payments
  where rfq_id = v_adjustment.rfq_id
    and payment_purpose = 'initial'
    and status = 'confirmed'
  order by created_at asc limit 1;

  if v_method <> 'bank_transfer' then
    raise exception 'this refund must be processed through Paystack';
  end if;

  if p_reference is null or length(trim(p_reference)) < 5 or length(trim(p_reference)) > 100 then
    raise exception 'enter the bank refund transaction reference';
  end if;

  update public.weight_adjustments
  set refund_status = 'processed',
      status = 'settled',
      refund_reference = trim(p_reference),
      refund_completed_at = now(),
      updated_at = now()
  where id = p_adjustment;

  update public.rfqs set cargo_verification_status = 'completed'
  where id = v_adjustment.rfq_id;

  v_awb := public.issue_verified_airway_bill(v_adjustment.rfq_id, p_actor);

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_actor, 'weight_adjustment_manual_refund_completed', v_adjustment.rfq_id,
          jsonb_build_object('weight_adjustment_id', p_adjustment, 'refund_reference', trim(p_reference), 'refund_kobo', v_adjustment.refund_amount_kobo));

  return v_awb;
end;
$$;

revoke execute on function public.complete_manual_weight_adjustment_refund(uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.complete_manual_weight_adjustment_refund(uuid,uuid,text)
  to service_role;

-- Existing initial payment confirmation now waits for physical verification for
-- instant quotations. Legacy requests retain their previous immediate AWB flow.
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
  v_rfq_id uuid;
  v_rfq public.rfqs;
  v_payment public.payments;
  v_quote public.quotes;
  v_adjustment public.weight_adjustments;
  v_awb text;
begin
  select pay.rfq_id into v_rfq_id
  from public.payments as pay
  where pay.gateway_reference = p_reference;

  if not found then raise exception 'unknown reference'; end if;

  select rfq.* into v_rfq
  from public.rfqs as rfq
  where rfq.id = v_rfq_id
  for update;
  if not found then raise exception 'request not found'; end if;

  select pay.* into v_payment
  from public.payments as pay
  where pay.gateway_reference = p_reference
  for update;
  if not found then raise exception 'unknown reference'; end if;

  if v_payment.status = 'confirmed' then
    select shipment.awb into v_awb
    from public.shipments as shipment
    where shipment.rfq_id = v_payment.rfq_id;
    return v_awb;
  end if;

  if v_payment.status <> 'pending' or p_amount <> v_payment.amount_kobo then
    raise exception 'payment does not match';
  end if;

  if v_payment.payment_purpose = 'weight_adjustment' then
    select * into v_adjustment
    from public.weight_adjustments
    where id = v_payment.weight_adjustment_id
      and rfq_id = v_payment.rfq_id
    for update;

    if not found or v_adjustment.status <> 'balance_due'
       or v_payment.amount_kobo <> v_adjustment.adjustment_kobo
       or v_adjustment.adjustment_kobo <= 0
       or v_rfq.cargo_verification_status <> 'adjustment_due' then
      raise exception 'weight adjustment is no longer awaiting payment';
    end if;

    update public.payments set status = 'confirmed', authorization_url = null
    where id = v_payment.id;

    update public.weight_adjustments
    set status = 'settled', updated_at = now()
    where id = v_adjustment.id;

    update public.rfqs set cargo_verification_status = 'completed'
    where id = v_payment.rfq_id;

    v_awb := public.issue_verified_airway_bill(v_payment.rfq_id, p_actor);
    insert into public.audit_logs (actor_id, action, entity_id, metadata)
    values (p_actor, 'weight_adjustment_payment_confirmed', v_payment.rfq_id,
            jsonb_build_object('weight_adjustment_id', v_adjustment.id, 'amount_kobo', p_amount, 'awb', v_awb));
    return v_awb;
  end if;

  select quote.* into v_quote
  from public.quotes as quote
  where quote.id = v_payment.quote_id and quote.rfq_id = v_payment.rfq_id;

  if v_quote.id is null or p_amount <> v_quote.total_kobo
     or v_payment.amount_kobo <> v_quote.total_kobo then
    raise exception 'payment does not match quotation';
  end if;

  if v_payment.method = 'paystack' then
    -- The paid_at timestamp is validated by confirm_paystack_payment.
    null;
  elsif v_payment.created_at > v_quote.valid_until then
    raise exception 'quotation expired';
  end if;

  if v_rfq.status not in ('QUOTE_ACCEPTED','PAYMENT_VERIFYING') then
    raise exception 'not awaiting payment';
  end if;

  update public.payments
  set status = 'confirmed', authorization_url = null
  where id = v_payment.id;

  if v_rfq.requires_weight_verification then
    if v_rfq.cargo_verification_status <> 'awaiting_payment' then
      raise exception 'cargo is not awaiting initial payment';
    end if;

    -- Restore QUOTE_ACCEPTED after a bank-transfer review changed it to
    -- PAYMENT_VERIFYING. Cargo verification operates on accepted quotations.
    update public.rfqs
    set status = 'QUOTE_ACCEPTED',
        cargo_verification_status = 'awaiting_intake'
    where id = v_payment.rfq_id;

    insert into public.audit_logs (actor_id, action, entity_id, metadata)
    values (p_actor, 'initial_payment_confirmed_waiting_for_cargo_verification', v_payment.rfq_id,
            jsonb_build_object('amount_kobo', p_amount));
    return null;
  end if;

  -- Legacy manually priced RFQs continue to issue an AWB on verified payment.
  loop
    v_awb := 'SG-' || lpad(floor(random() * 100000000)::text, 8, '0');
    exit when not exists (select 1 from public.shipments where awb = v_awb);
  end loop;

  update public.rfqs set status = 'PAID_AND_BOOKED' where id = v_payment.rfq_id;
  insert into public.shipments (rfq_id, awb) values (v_payment.rfq_id, v_awb);
  insert into public.shipment_milestones (rfq_id, status)
  values (v_payment.rfq_id, 'PAID_AND_BOOKED');
  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_actor, 'awb_issued', v_payment.rfq_id, jsonb_build_object('awb', v_awb));

  return v_awb;
end;
$$;

revoke execute on function public.confirm_payment(text,bigint,uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_payment(text,bigint,uuid)
  to service_role;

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
  v_payment public.payments;
  v_quote public.quotes;
begin
  select * into v_payment
  from public.payments
  where gateway_reference = p_reference;

  if not found then raise exception 'unknown reference'; end if;
  if v_payment.method <> 'paystack' then raise exception 'payment method mismatch'; end if;
  if v_payment.status = 'confirmed' then
    return public.confirm_payment(p_reference, p_amount, null);
  end if;
  if v_payment.status <> 'pending' or p_amount <> v_payment.amount_kobo then
    raise exception 'payment amount does not match';
  end if;

  if v_payment.payment_purpose = 'weight_adjustment' then
    if v_payment.weight_adjustment_id is null or p_paid_at is null then
      raise exception 'invalid weight adjustment payment';
    end if;
    return public.confirm_payment(p_reference, p_amount, null);
  end if;

  select * into v_quote
  from public.quotes
  where id = v_payment.quote_id and rfq_id = v_payment.rfq_id;

  if v_quote.id is null or p_amount <> v_quote.total_kobo
     or v_payment.amount_kobo <> v_quote.total_kobo then
    raise exception 'payment amount does not match';
  end if;
  if p_paid_at is null or p_paid_at > v_quote.valid_until then
    raise exception 'payment was made after the quote expired';
  end if;

  return public.confirm_payment(p_reference, p_amount, null);
end;
$$;

revoke execute on function public.confirm_paystack_payment(text,bigint,timestamptz)
  from public, anon, authenticated;
grant execute on function public.confirm_paystack_payment(text,bigint,timestamptz)
  to service_role;

comment on table public.weight_adjustments is
  'One verified airport cargo measurement and final-price adjustment per instantly quoted RFQ. AWBs are issued only after the price difference is settled.';


-- Prevent a second initial payment after the first estimated invoice is confirmed.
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
  v_rfq public.rfqs;
  v_quote public.quotes;
  v_payment public.payments;
begin
  select * into v_rfq
  from public.rfqs
  where id = p_rfq and shipper_id = p_user
  for update;

  if not found or v_rfq.status <> 'QUOTE_ACCEPTED' then
    raise exception 'request is not awaiting payment';
  end if;

  if v_rfq.requires_weight_verification
     and v_rfq.cargo_verification_status <> 'awaiting_payment' then
    raise exception 'initial payment has already been completed or cargo verification has started';
  end if;

  if exists (
    select 1 from public.payments
    where rfq_id = p_rfq and payment_purpose = 'initial' and status = 'confirmed'
  ) then
    raise exception 'initial quotation payment is already confirmed';
  end if;

  select * into v_quote
  from public.quotes
  where rfq_id = p_rfq
  order by created_at desc
  limit 1
  for update;

  if v_quote.id is null or v_quote.valid_until <= now() then
    raise exception 'quote expired or unavailable';
  end if;

  select * into v_payment
  from public.payments
  where rfq_id = p_rfq
    and payment_purpose = 'initial'
    and status = 'pending'
  order by created_at desc
  limit 1
  for update;

  if found then
    if v_payment.method <> 'paystack' or v_payment.quote_id <> v_quote.id then
      raise exception 'another initial payment is awaiting verification';
    end if;
    return query select v_payment.gateway_reference, v_payment.amount_kobo, v_payment.authorization_url;
    return;
  end if;

  insert into public.payments (
    rfq_id, quote_id, method, gateway_reference, amount_kobo, payment_purpose
  ) values (
    p_rfq, v_quote.id, 'paystack', p_reference, v_quote.total_kobo, 'initial'
  );

  return query select p_reference, v_quote.total_kobo, null::text;
end;
$$;

revoke execute on function public.reserve_paystack_payment(uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.reserve_paystack_payment(uuid,uuid,text)
  to service_role;

-- Apply the same single-initial-payment rule to bank transfers.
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
  v_rfq public.rfqs;
  v_quote public.quotes;
begin
  select * into v_rfq
  from public.rfqs
  where id = p_rfq
    and shipper_id = p_user
    and status = 'QUOTE_ACCEPTED'
  for update;

  if not found then raise exception 'not awaiting payment'; end if;

  if v_rfq.requires_weight_verification
     and v_rfq.cargo_verification_status <> 'awaiting_payment' then
    raise exception 'initial payment has already been completed or cargo verification has started';
  end if;

  if exists (
    select 1 from public.payments
    where rfq_id = p_rfq
      and payment_purpose = 'initial'
      and status in ('pending','confirmed')
  ) then
    raise exception 'an initial payment is already pending or confirmed';
  end if;

  if p_path is null or p_path not like p_user::text || '/' || p_rfq::text || '/%' then
    raise exception 'invalid receipt path';
  end if;

  select * into v_quote
  from public.quotes
  where rfq_id = p_rfq
  order by created_at desc
  limit 1
  for update;

  if v_quote.id is null or v_quote.valid_until <= now() then
    raise exception 'quote expired';
  end if;

  insert into public.payments (
    rfq_id, quote_id, method, gateway_reference, amount_kobo, receipt_path, payment_purpose
  ) values (
    p_rfq, v_quote.id, 'bank_transfer', 'BT-' || gen_random_uuid(),
    v_quote.total_kobo, p_path, 'initial'
  );

  update public.rfqs
  set status = 'PAYMENT_VERIFYING'
  where id = p_rfq;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (p_user, 'transfer_submitted', p_rfq, jsonb_build_object('receipt_path', p_path));
end;
$$;

revoke execute on function public.submit_transfer(uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.submit_transfer(uuid,uuid,text)
  to service_role;
