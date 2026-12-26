-- 008_rfq_tariff_pricing.sql
-- Connect customer RFQs to the staff tariff engine and persist the quote's
-- tariff inputs so later tariff edits do not rewrite an already-issued quote.

begin;

alter table public.quotes
  add column if not exists pricing_snapshot jsonb not null default '{}'::jsonb;

alter table public.shipments
  add column if not exists pricing_snapshot jsonb not null default '{}'::jsonb;

create or replace function public.calculate_rfq_air_quote(
  p_rfq_id uuid,
  p_carrier_id uuid,
  p_selected_surcharges uuid[] default '{}'::uuid[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_item jsonb;
  v_items_count integer := 0;
  v_pieces numeric;
  v_weight numeric;
  v_length numeric;
  v_width numeric;
  v_height numeric;
  v_actual_weight numeric := 0;
  v_volume_numerator numeric := 0;
  v_base_quote jsonb;
  v_quote jsonb;
  v_rate_card_id uuid;
  v_rate_card record;
  v_carrier record;
  v_available_surcharges jsonb := '[]'::jsonb;
  v_surcharge_rules jsonb := '[]'::jsonb;
  v_weight_brackets jsonb := '[]'::jsonb;
  v_auto_surcharges uuid[] := '{}'::uuid[];
  v_selected_surcharges uuid[] := '{}'::uuid[];
  v_required_id uuid;
  v_snapshot jsonb;
  v_insured_value numeric;
  v_surcharge_line jsonb;
  v_surcharge_lines jsonb := '[]'::jsonb;
  v_surcharge_is_percentage boolean;
  v_surcharge_percentage numeric;
  v_surcharge_fixed numeric;
  v_surcharge_amount numeric;
  v_surcharge_total numeric := 0;
  v_subtotal numeric;
  v_vat_rate numeric;
  v_vat numeric;
  v_total numeric;
begin
  if not public.has_role('pricing_desk', 'admin') then
    raise exception 'Not authorised to price RFQs';
  end if;

  select *
    into v_rfq
  from public.rfqs
  where id = p_rfq_id
    and status = 'RFQ_SUBMITTED';

  if not found then
    raise exception 'RFQ not found or no longer awaiting a quote';
  end if;

  if jsonb_typeof(v_rfq.details->'items') is distinct from 'array'
     or jsonb_array_length(coalesce(v_rfq.details->'items', '[]'::jsonb)) = 0 then
    raise exception 'This RFQ has no package measurements. Review the request before pricing.';
  end if;

  for v_item in
    select value
    from jsonb_array_elements(v_rfq.details->'items') as package_items(value)
  loop
    v_items_count := v_items_count + 1;
    v_pieces := coalesce(nullif(v_item->>'pcs', '')::numeric, 0);
    v_weight := coalesce(nullif(v_item->>'kg', '')::numeric, 0);
    v_length := coalesce(nullif(v_item->>'l', '')::numeric, 0);
    v_width := coalesce(nullif(v_item->>'w', '')::numeric, 0);
    v_height := coalesce(nullif(v_item->>'h', '')::numeric, 0);

    if v_pieces <= 0 or v_weight <= 0
       or v_length <= 0 or v_width <= 0 or v_height <= 0 then
      raise exception 'One or more package rows contain missing or invalid measurements';
    end if;

    v_actual_weight := v_actual_weight + v_weight;
    v_volume_numerator := v_volume_numerator + (v_pieces * v_length * v_width * v_height);
  end loop;

  if v_items_count > 20 or v_actual_weight <= 0 or v_volume_numerator <= 0 then
    raise exception 'RFQ package measurements are outside the supported range';
  end if;

  -- The existing calculator accepts one set of dimensions. Passing the sum
  -- of each package's cubic dimensions as L x 1 x 1 preserves per-piece volume
  -- when a request contains several package rows or multiple pieces.
  v_base_quote := public.calculate_air_quote(
    v_rfq.origin,
    v_rfq.destination,
    v_actual_weight,
    v_volume_numerator,
    1,
    1,
    p_carrier_id,
    '{}'::uuid[]
  );

  v_rate_card_id := (v_base_quote->>'rate_card_id')::uuid;

  select
    c.id,
    c.code,
    c.name,
    c.rounding_increment_kg,
    case
      when c.use_platform_volumetric_divisor then settings.default_volumetric_divisor
      else c.volumetric_divisor
    end as effective_volumetric_divisor
  into v_carrier
  from public.carriers c
  cross join public.platform_pricing_settings settings
  where c.id = p_carrier_id
    and c.is_active
    and settings.singleton = true;

  if v_carrier.id is null then
    raise exception 'Selected carrier is inactive or has no pricing settings';
  end if;

  select
    rc.id,
    rc.name,
    rc.vat_rate,
    rc.currency,
    rc.origin_zone_id,
    rc.destination_zone_id,
    oz.code as origin_zone_code,
    dz.code as destination_zone_code
  into v_rate_card
  from public.rate_cards rc
  join public.pricing_zones oz on oz.id = rc.origin_zone_id
  join public.pricing_zones dz on dz.id = rc.destination_zone_id
  where rc.id = v_rate_card_id;

  if v_rate_card.id is null then
    raise exception 'The selected route rate card could not be loaded';
  end if;

  if coalesce(array_length(p_selected_surcharges, 1), 0) > 0
     and exists (
       select 1
       from unnest(p_selected_surcharges) as selected_surcharge(id)
       where not exists (
         select 1
         from public.rate_card_surcharges rcs
         join public.surcharges s on s.id = rcs.surcharge_id
         where rcs.rate_card_id = v_rate_card_id
           and s.id = selected_surcharge.id
           and s.is_active
       )
     ) then
    raise exception 'One or more selected surcharges are not active on this route rate card';
  end if;

  -- Dispatch and insurance are conditional customer services. They must not
  -- be marked required on the route, or they would be charged on every RFQ.
  if exists (
    select 1
    from public.rate_card_surcharges rcs
    join public.surcharges s on s.id = rcs.surcharge_id
    where rcs.rate_card_id = v_rate_card_id
      and upper(s.code) in ('DISPATCH', 'INSURANCE')
      and s.is_required
  ) then
    raise exception 'DISPATCH and INSURANCE surcharges must be optional route charges. RFQ pricing applies them when the customer requests the service.';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_selected_surcharges, '{}'::uuid[])) as chosen(id)
    join public.surcharges s on s.id = chosen.id
    where (upper(s.code) = 'DISPATCH'
           and not (coalesce((v_rfq.details->>'pickup')::boolean, false)
                    or coalesce((v_rfq.details->>'delivery')::boolean, false)))
       or (upper(s.code) = 'INSURANCE'
           and not coalesce((v_rfq.details->>'insure')::boolean, false))
  ) then
    raise exception 'DISPATCH and INSURANCE can only be selected when the customer requested those services';
  end if;

  -- Pickup/delivery and insurance requested by the customer are priced from
  -- the route's DISPATCH and INSURANCE surcharge rules, not staff-entered amounts.
  if coalesce((v_rfq.details->>'pickup')::boolean, false)
     or coalesce((v_rfq.details->>'delivery')::boolean, false) then
    select s.id into v_required_id
    from public.surcharges s
    join public.rate_card_surcharges rcs on rcs.surcharge_id = s.id
    where rcs.rate_card_id = v_rate_card_id
      and upper(s.code) = 'DISPATCH'
      and s.is_active
    limit 1;

    if v_required_id is null then
      raise exception 'This RFQ includes pickup or delivery. Add a DISPATCH surcharge to the route rate card before quoting.';
    end if;
    v_auto_surcharges := array_append(v_auto_surcharges, v_required_id);
    v_required_id := null;
  end if;

  if coalesce((v_rfq.details->>'insure')::boolean, false) then
    v_insured_value := nullif(v_rfq.details->>'value', '')::numeric;
    if v_insured_value is null or v_insured_value <= 0 then
      raise exception 'Insurance was requested but the declared goods value is missing or invalid';
    end if;

    select s.id into v_required_id
    from public.surcharges s
    join public.rate_card_surcharges rcs on rcs.surcharge_id = s.id
    where rcs.rate_card_id = v_rate_card_id
      and upper(s.code) = 'INSURANCE'
      and s.is_active
    limit 1;

    if v_required_id is null then
      raise exception 'This RFQ includes insurance. Add an INSURANCE surcharge to the route rate card before quoting.';
    end if;
    v_auto_surcharges := array_append(v_auto_surcharges, v_required_id);
    v_required_id := null;
  end if;

  select coalesce(array_agg(distinct selected_id), '{}'::uuid[])
    into v_selected_surcharges
  from unnest(
    coalesce(p_selected_surcharges, '{}'::uuid[]) || v_auto_surcharges
  ) as selected(selected_id);

  v_quote := public.calculate_air_quote(
    v_rfq.origin,
    v_rfq.destination,
    v_actual_weight,
    v_volume_numerator,
    1,
    1,
    p_carrier_id,
    v_selected_surcharges
  );

  -- Insurance percentages apply to the declared value of the goods.
  -- Other percentage surcharges continue to apply to base freight.
  for v_surcharge_line in
    select value
    from jsonb_array_elements(coalesce(v_quote->'surcharges', '[]'::jsonb)) as quote_lines(value)
  loop
    v_surcharge_amount := round((v_surcharge_line->>'amount_ngn')::numeric, 2);

    if upper(coalesce(v_surcharge_line->>'code', '')) = 'INSURANCE'
       and coalesce((v_rfq.details->>'insure')::boolean, false) then
      select s.is_percentage, s.percentage, s.amount_ngn
        into v_surcharge_is_percentage, v_surcharge_percentage, v_surcharge_fixed
      from public.surcharges s
      where s.id = (v_surcharge_line->>'id')::uuid
        and s.is_active;

      if not found then
        raise exception 'The selected insurance surcharge is no longer active';
      end if;

      if v_surcharge_is_percentage then
        v_surcharge_amount := round(v_insured_value * v_surcharge_percentage / 100, 2);
      else
        v_surcharge_amount := round(coalesce(v_surcharge_fixed, 0), 2);
      end if;
    end if;

    v_surcharge_total := v_surcharge_total + v_surcharge_amount;
    v_surcharge_lines := v_surcharge_lines || jsonb_build_array(
      v_surcharge_line || jsonb_build_object('amount_ngn', v_surcharge_amount)
    );
  end loop;

  v_subtotal := round((v_quote->>'base_freight_ngn')::numeric + v_surcharge_total, 2);
  v_vat_rate := (v_quote->>'vat_rate')::numeric;
  v_vat := round(v_subtotal * v_vat_rate, 2);
  v_total := round(v_subtotal + v_vat, 2);

  v_quote := v_quote || jsonb_build_object(
    'surcharges', v_surcharge_lines,
    'surcharge_total_ngn', v_surcharge_total,
    'subtotal_ngn', v_subtotal,
    'vat_ngn', v_vat,
    'total_ngn', v_total
  );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'code', s.code,
        'name', s.name,
        'is_required', s.is_required,
        'is_percentage', s.is_percentage,
        'amount_ngn', s.amount_ngn,
        'percentage', s.percentage
      ) order by s.is_required desc, s.name
    ),
    '[]'::jsonb
  )
  into v_available_surcharges
  from public.surcharges s
  join public.rate_card_surcharges rcs on rcs.surcharge_id = s.id
  where rcs.rate_card_id = v_rate_card_id
    and s.is_active;

  v_surcharge_rules := v_available_surcharges;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'min_weight_kg', b.min_weight_kg,
        'max_weight_kg', b.max_weight_kg,
        'pricing_method', b.pricing_method,
        'flat_fee', b.flat_fee,
        'base_fee', b.base_fee,
        'per_kg_fee', b.per_kg_fee
      ) order by b.min_weight_kg
    ),
    '[]'::jsonb
  )
  into v_weight_brackets
  from public.weight_brackets b
  where b.rate_card_id = v_rate_card_id;

  v_snapshot := jsonb_build_object(
    'schema_version', 1,
    'pricing_source', 'staff_tariff_manager',
    'rfq_id', v_rfq.id,
    'rate_card_id', v_rate_card.id,
    'rate_card_name', v_rate_card.name,
    'origin_zone_code', v_rate_card.origin_zone_code,
    'destination_zone_code', v_rate_card.destination_zone_code,
    'carrier_id', v_carrier.id,
    'carrier_code', v_carrier.code,
    'carrier_name', v_carrier.name,
    'volumetric_divisor', (v_quote->>'volumetric_divisor')::numeric,
    'volumetric_divisor_source', v_quote->>'volumetric_divisor_source',
    'rounding_increment_kg', v_carrier.rounding_increment_kg,
    'vat_rate', v_rate_card.vat_rate,
    'currency', v_rate_card.currency,
    'package_items', v_rfq.details->'items',
    'service_requests', jsonb_build_object(
      'pickup', coalesce((v_rfq.details->>'pickup')::boolean, false),
      'delivery', coalesce((v_rfq.details->>'delivery')::boolean, false),
      'insure', coalesce((v_rfq.details->>'insure')::boolean, false),
      'insured_value_ngn', nullif(v_rfq.details->>'value', '')::numeric,
      'pickup_address', v_rfq.details->>'pickupAddress',
      'delivery_address', v_rfq.details->>'deliveryAddress'
    ),
    'selected_surcharges', to_jsonb(v_selected_surcharges),
    'weight_brackets', v_weight_brackets,
    'surcharge_rules', v_surcharge_rules,
    'calculation', v_quote
  );

  return v_quote || jsonb_build_object(
    'package_count', v_items_count,
    'actual_weight_kg', v_actual_weight,
    'available_surcharges', v_available_surcharges,
    'selected_surcharge_ids', to_jsonb(v_selected_surcharges),
    'pricing_snapshot', v_snapshot
  );
end;
$$;

revoke all on function public.calculate_rfq_air_quote(uuid, uuid, uuid[])
  from public, anon;
grant execute on function public.calculate_rfq_air_quote(uuid, uuid, uuid[])
  to authenticated, service_role;

create or replace function public.send_rfq_tariff_quote(
  p_rfq_id uuid,
  p_carrier_id uuid,
  p_selected_surcharges uuid[] default '{}'::uuid[],
  p_hours integer default 24,
  p_expected_total_ngn numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote jsonb;
  v_snapshot jsonb;
  v_breakdown jsonb;
  v_line jsonb;
  v_quote_id uuid;
  v_valid_until timestamptz;
  v_total_ngn numeric;
  v_total_kobo bigint;
  v_vat numeric;
begin
  if not public.has_role('pricing_desk', 'admin') then
    raise exception 'Not authorised to issue RFQ quotations';
  end if;

  if p_hours is null or p_hours < 1 or p_hours > 168 then
    raise exception 'Quote validity must be between 1 and 168 hours';
  end if;

  perform 1
  from public.rfqs
  where id = p_rfq_id and status = 'RFQ_SUBMITTED'
  for update;

  if not found then
    raise exception 'RFQ not found or no longer awaiting a quote';
  end if;

  v_quote := public.calculate_rfq_air_quote(
    p_rfq_id,
    p_carrier_id,
    coalesce(p_selected_surcharges, '{}'::uuid[])
  );

  v_total_ngn := round((v_quote->>'total_ngn')::numeric, 2);
  if v_total_ngn <= 0 then
    raise exception 'The calculated quote total must be greater than zero';
  end if;

  if p_expected_total_ngn is not null
     and round(p_expected_total_ngn, 2) <> v_total_ngn then
    raise exception 'The tariff changed after the preview. Recalculate the quote before sending it.';
  end if;

  v_total_kobo := round(v_total_ngn * 100)::bigint;
  v_vat := round((v_quote->>'vat_ngn')::numeric, 2);
  v_snapshot := v_quote->'pricing_snapshot';

  v_breakdown := jsonb_build_object(
    'Air freight', round((v_quote->>'base_freight_ngn')::numeric, 2)
  );

  for v_line in
    select value
    from jsonb_array_elements(coalesce(v_quote->'surcharges', '[]'::jsonb)) as quote_lines(value)
  loop
    v_breakdown := v_breakdown || jsonb_build_object(
      coalesce(v_line->>'name', 'Surcharge') || ' (' || coalesce(v_line->>'code', 'OTHER') || ')',
      round((v_line->>'amount_ngn')::numeric, 2)
    );
  end loop;

  v_breakdown := v_breakdown || jsonb_build_object('VAT', v_vat);
  v_valid_until := now() + make_interval(hours => p_hours);

  insert into public.quotes (
    rfq_id,
    breakdown,
    total_kobo,
    valid_until,
    pricing_snapshot
  )
  values (
    p_rfq_id,
    v_breakdown,
    v_total_kobo,
    v_valid_until,
    v_snapshot
  )
  returning id into v_quote_id;

  update public.rfqs
  set status = 'QUOTED',
      chargeable_kg = (v_quote->>'chargeable_weight_kg')::numeric
  where id = p_rfq_id;

  insert into public.audit_logs(actor_id, action, entity_id, metadata)
  values (
    auth.uid(),
    'quote_priced',
    p_rfq_id,
    jsonb_build_object(
      'quote_id', v_quote_id,
      'pricing_source', 'staff_tariff_manager',
      'rate_card_id', v_quote->>'rate_card_id',
      'carrier_id', v_quote->>'carrier_id',
      'total_ngn', v_total_ngn,
      'valid_until', v_valid_until
    )
  );

  return jsonb_build_object(
    'quote_id', v_quote_id,
    'total_ngn', v_total_ngn,
    'total_kobo', v_total_kobo,
    'valid_until', v_valid_until,
    'rate_card_id', v_quote->>'rate_card_id',
    'carrier_id', v_quote->>'carrier_id'
  );
end;
$$;

revoke all on function public.send_rfq_tariff_quote(uuid, uuid, uuid[], integer, numeric)
  from public, anon;
grant execute on function public.send_rfq_tariff_quote(uuid, uuid, uuid[], integer, numeric)
  to authenticated, service_role;

-- Keep the selected carrier and the quote's pricing inputs when payment is
-- confirmed. Legacy quotes without a tariff snapshot retain the prior fallback.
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
  r public.rfqs;
  code text;
  v_origin_zone uuid;
  v_destination_zone uuid;
  v_carrier uuid;
  v_gross numeric;
  v_length numeric;
  v_width numeric;
  v_height numeric;
  v_declared_chargeable numeric;
  v_pricing_snapshot jsonb;
begin
  select *
    into p
  from public.payments
  where gateway_reference = p_reference
  for update;

  if not found then
    raise exception 'unknown reference';
  end if;

  if p.status = 'confirmed' then
    return (
      select awb
      from public.shipments
      where rfq_id = p.rfq_id
    );
  end if;

  select *
    into q
  from public.quotes
  where id = p.quote_id
    and rfq_id = p.rfq_id;

  if p.status <> 'pending' or q.id is null or p_amount <> q.total_kobo then
    raise exception 'payment does not match';
  end if;

  if (case when p.method = 'paystack' then now() else p.created_at end) > q.valid_until then
    raise exception 'quote expired';
  end if;

  select *
    into r
  from public.rfqs
  where id = p.rfq_id
    and status in ('QUOTE_ACCEPTED', 'PAYMENT_VERIFYING')
  for update;

  if not found then
    raise exception 'not awaiting payment';
  end if;

  select
    coalesce(sum(coalesce((item->>'kg')::numeric, 0)), r.chargeable_kg),
    coalesce(max((item->>'l')::numeric), 0),
    coalesce(max((item->>'w')::numeric), 0),
    coalesce(max((item->>'h')::numeric), 0)
  into v_gross, v_length, v_width, v_height
  from jsonb_array_elements(coalesce(r.details->'items', '[]'::jsonb)) as items(item);

  v_pricing_snapshot := coalesce(q.pricing_snapshot, '{}'::jsonb);
  v_carrier := nullif(v_pricing_snapshot->>'carrier_id', '')::uuid;
  v_declared_chargeable := coalesce(
    nullif(v_pricing_snapshot->'calculation'->>'chargeable_weight_kg', '')::numeric,
    r.chargeable_kg
  );

  if v_carrier is null then
    select zone_id into v_origin_zone
    from public.airport_hubs
    where iata_code = r.origin and is_active;

    select zone_id into v_destination_zone
    from public.airport_hubs
    where iata_code = r.destination and is_active;

    select rc.carrier_id into v_carrier
    from public.rate_cards rc
    where rc.origin_zone_id = v_origin_zone
      and rc.destination_zone_id = v_destination_zone
      and rc.is_active
      and rc.effective_from <= now()
      and (rc.effective_to is null or rc.effective_to > now())
    order by rc.effective_from desc
    limit 1;
  end if;

  loop
    code := 'SG-' || lpad(floor(random() * 100000000)::text, 8, '0');
    exit when not exists (
      select 1 from public.shipments where awb = code
    );
  end loop;

  update public.payments
  set status = 'confirmed'
  where id = p.id;

  update public.rfqs
  set status = 'PAID_AND_BOOKED'
  where id = p.rfq_id;

  insert into public.shipments (
    rfq_id,
    awb,
    origin_iata,
    destination_iata,
    carrier_id,
    declared_weight_kg,
    declared_length_cm,
    declared_width_cm,
    declared_height_cm,
    declared_chargeable_weight_kg,
    quoted_amount_ngn,
    cargo_status,
    payment_status,
    pricing_snapshot,
    created_by
  )
  values (
    p.rfq_id,
    code,
    r.origin,
    r.destination,
    v_carrier,
    coalesce(v_gross, r.chargeable_kg),
    coalesce(v_length, 0),
    coalesce(v_width, 0),
    coalesce(v_height, 0),
    v_declared_chargeable,
    q.total_kobo / 100.0,
    'awaiting_verification',
    'paid',
    v_pricing_snapshot,
    coalesce(p_actor, auth.uid())
  );

  insert into public.shipment_milestones(rfq_id, status)
  values (p.rfq_id, 'PAID_AND_BOOKED');

  insert into public.audit_logs(actor_id, action, entity_id, metadata)
  values (
    coalesce(p_actor, auth.uid()),
    'awb_issued',
    p.rfq_id,
    jsonb_build_object(
      'awb', code,
      'quote_id', q.id,
      'carrier_id', v_carrier,
      'pricing_snapshot_preserved', v_pricing_snapshot <> '{}'::jsonb
    )
  );

  return code;
end;
$$;

revoke execute on function public.confirm_payment(text, bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_payment(text, bigint, uuid)
  to service_role;

notify pgrst, 'reload schema';

commit;
