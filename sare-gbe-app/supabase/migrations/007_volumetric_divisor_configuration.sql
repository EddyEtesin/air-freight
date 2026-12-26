-- 007_volumetric_divisor_configuration.sql
-- Make the platform volumetric divisor configurable while retaining
-- carrier-specific overrides. Existing carrier values remain unchanged.
begin;

create table if not exists public.platform_pricing_settings (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  default_volumetric_divisor numeric(10,2) not null default 6000
    check (default_volumetric_divisor in (5000, 6000)),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.platform_pricing_settings (singleton, default_volumetric_divisor)
values (true, 6000)
on conflict (singleton) do nothing;

-- Existing carrier divisors are retained as overrides. New carriers use the
-- platform default unless staff selects an explicit carrier override.
alter table public.carriers
  add column if not exists use_platform_volumetric_divisor boolean not null default false;

alter table public.carriers
  alter column use_platform_volumetric_divisor set default true;

-- Persist the divisor that governed each quotation and booking. NULL is
-- intentionally retained for historical records where the original divisor
-- was never recorded.
alter table public.rfqs
  add column if not exists pricing_snapshot jsonb;

alter table public.quotes
  add column if not exists volumetric_divisor numeric(10,2)
    check (volumetric_divisor is null or volumetric_divisor in (5000, 6000)),
  add column if not exists volumetric_divisor_source text
    check (volumetric_divisor_source is null or volumetric_divisor_source in (
      'platform_default','carrier_override','quote_snapshot','booking_fallback'
    ));

alter table public.shipments
  add column if not exists quoted_volumetric_divisor numeric(10,2)
    check (quoted_volumetric_divisor is null or quoted_volumetric_divisor in (5000, 6000)),
  add column if not exists quoted_divisor_source text
    check (quoted_divisor_source is null or quoted_divisor_source in (
      'platform_default','carrier_override','quote_snapshot','booking_fallback'
    ));

alter table public.platform_pricing_settings enable row level security;
revoke all on table public.platform_pricing_settings from public, anon;
grant select on table public.platform_pricing_settings to authenticated, service_role;

drop policy if exists pricing_admin_read_platform_settings
  on public.platform_pricing_settings;
create policy pricing_admin_read_platform_settings
  on public.platform_pricing_settings
  for select to authenticated
  using (public.has_role('pricing_desk', 'admin'));

drop trigger if exists touch_updated_at on public.platform_pricing_settings;
create trigger touch_updated_at
before update on public.platform_pricing_settings
for each row execute function public.touch_updated_at();

drop trigger if exists audit_platform_pricing_settings
  on public.platform_pricing_settings;
create trigger audit_platform_pricing_settings
after insert or update or delete on public.platform_pricing_settings
for each row execute function public.capture_row_audit();

drop trigger if exists audit_carriers on public.carriers;
create trigger audit_carriers
after insert or update or delete on public.carriers
for each row execute function public.capture_row_audit();

drop trigger if exists audit_quotes on public.quotes;
create trigger audit_quotes
after insert or update or delete on public.quotes
for each row execute function public.capture_row_audit();

-- New carriers use the platform default when p_volumetric_divisor is NULL.
-- Passing 5000 or 6000 creates a carrier-specific override.
create or replace function public.create_carrier(
  p_code text,
  p_name text,
  p_carrier_type text default 'airline',
  p_volumetric_divisor numeric default null,
  p_rounding_increment_kg numeric default 1
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_default_divisor numeric;
  v_use_platform_default boolean;
  v_divisor numeric;
begin
  if not public.has_role('pricing_desk', 'admin') then
    raise exception 'Not authorised';
  end if;

  if upper(trim(p_code)) !~ '^[A-Z0-9_-]{2,12}$' then
    raise exception 'Carrier code must be 2 to 12 letters or numbers';
  end if;
  if trim(p_name) = ''
     or p_carrier_type not in ('airline', 'courier')
     or p_rounding_increment_kg is null
     or p_rounding_increment_kg <= 0 then
    raise exception 'Invalid carrier details';
  end if;
  if p_volumetric_divisor is not null
     and p_volumetric_divisor not in (5000, 6000) then
    raise exception 'Volumetric divisor must be 5000 or 6000';
  end if;

  select default_volumetric_divisor
    into v_default_divisor
  from public.platform_pricing_settings
  where singleton = true;

  if v_default_divisor is null then
    raise exception 'Platform pricing settings have not been configured';
  end if;

  v_use_platform_default := p_volumetric_divisor is null;
  v_divisor := coalesce(p_volumetric_divisor, v_default_divisor);

  insert into public.carriers (
    code,
    name,
    carrier_type,
    volumetric_divisor,
    rounding_increment_kg,
    use_platform_volumetric_divisor
  )
  values (
    upper(trim(p_code)),
    trim(p_name),
    p_carrier_type,
    v_divisor,
    p_rounding_increment_kg,
    v_use_platform_default
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_carrier(text, text, text, numeric, numeric)
  from public, anon;
grant execute on function public.create_carrier(text, text, text, numeric, numeric)
  to authenticated, service_role;

-- Pass NULL to return a carrier to the platform default. Pass 5000 or 6000
-- to set a carrier-specific override.
create or replace function public.set_carrier_volumetric_divisor(
  p_carrier_id uuid,
  p_volumetric_divisor numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_default_divisor numeric;
begin
  if not public.has_role('pricing_desk', 'admin') then
    raise exception 'Not authorised';
  end if;

  if p_volumetric_divisor is not null
     and p_volumetric_divisor not in (5000, 6000) then
    raise exception 'Volumetric divisor must be 5000 or 6000';
  end if;

  select default_volumetric_divisor
    into v_default_divisor
  from public.platform_pricing_settings
  where singleton = true;

  if v_default_divisor is null then
    raise exception 'Platform pricing settings have not been configured';
  end if;

  update public.carriers
  set volumetric_divisor = coalesce(p_volumetric_divisor, v_default_divisor),
      use_platform_volumetric_divisor = (p_volumetric_divisor is null),
      updated_at = now()
  where id = p_carrier_id;

  if not found then
    raise exception 'Carrier not found';
  end if;
end;
$$;

revoke all on function public.set_carrier_volumetric_divisor(uuid, numeric)
  from public, anon;
grant execute on function public.set_carrier_volumetric_divisor(uuid, numeric)
  to authenticated, service_role;

create or replace function public.set_platform_volumetric_divisor(
  p_volumetric_divisor numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('pricing_desk', 'admin') then
    raise exception 'Not authorised';
  end if;

  if p_volumetric_divisor not in (5000, 6000) then
    raise exception 'Platform volumetric divisor must be 5000 or 6000';
  end if;

  update public.platform_pricing_settings
  set default_volumetric_divisor = p_volumetric_divisor,
      updated_by = auth.uid(),
      updated_at = now()
  where singleton = true;

  if not found then
    raise exception 'Platform pricing settings have not been configured';
  end if;
end;
$$;

revoke all on function public.set_platform_volumetric_divisor(numeric)
  from public, anon;
grant execute on function public.set_platform_volumetric_divisor(numeric)
  to authenticated, service_role;

-- Keep the staff pricing engine authoritative. The applicable divisor is
-- resolved at quote time and included in the result so the caller can freeze
-- it in the quotation's pricing snapshot.
create or replace function public.calculate_air_quote(
  origin_iata text,
  destination_iata text,
  actual_weight_kg numeric,
  length_cm numeric,
  width_cm numeric,
  height_cm numeric,
  carrier_id uuid,
  selected_surcharges uuid[] default '{}'::uuid[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_origin_zone uuid;
  v_destination_zone uuid;
  v_divisor numeric;
  v_divisor_source text;
  v_increment numeric;
  v_volumetric numeric;
  v_chargeable numeric;
  v_rate public.rate_cards;
  v_bracket public.weight_brackets;
  v_base numeric;
  v_surcharge_lines jsonb := '[]'::jsonb;
  v_surcharge_total numeric := 0;
  v_subtotal numeric;
  v_vat numeric;
  v_total numeric;
  v_selected uuid[];
begin
  if actual_weight_kg is null or actual_weight_kg <= 0
     or coalesce(length_cm, 0) < 0
     or coalesce(width_cm, 0) < 0
     or coalesce(height_cm, 0) < 0 then
    raise exception 'Weight must be positive and dimensions cannot be negative';
  end if;

  select zone_id into v_origin_zone
  from public.airport_hubs
  where iata_code = upper(origin_iata) and is_active;
  if v_origin_zone is null then
    raise exception 'Unknown or inactive origin airport %', origin_iata;
  end if;

  select zone_id into v_destination_zone
  from public.airport_hubs
  where iata_code = upper(destination_iata) and is_active;
  if v_destination_zone is null then
    raise exception 'Unknown or inactive destination airport %', destination_iata;
  end if;

  if v_origin_zone = v_destination_zone then
    raise exception 'Origin and destination resolve to the same pricing zone';
  end if;

  select
    case
      when c.use_platform_volumetric_divisor then settings.default_volumetric_divisor
      else c.volumetric_divisor
    end,
    c.rounding_increment_kg,
    case
      when c.use_platform_volumetric_divisor then 'platform_default'
      else 'carrier_override'
    end
  into v_divisor, v_increment, v_divisor_source
  from public.carriers c
  cross join public.platform_pricing_settings settings
  where c.id = calculate_air_quote.carrier_id
    and c.is_active
    and settings.singleton = true;

  if v_divisor is null then
    raise exception 'Unknown or inactive carrier or missing platform pricing settings';
  end if;

  v_volumetric :=
    (coalesce(length_cm, 0) * coalesce(width_cm, 0) * coalesce(height_cm, 0))
    / v_divisor;
  v_chargeable :=
    ceil(greatest(actual_weight_kg, v_volumetric) / v_increment) * v_increment;

  select * into v_rate
  from public.rate_cards r
  where r.origin_zone_id = v_origin_zone
    and r.destination_zone_id = v_destination_zone
    and r.carrier_id = calculate_air_quote.carrier_id
    and r.is_active
    and r.effective_from <= now()
    and (r.effective_to is null or r.effective_to > now())
  order by r.effective_from desc
  limit 1;

  if v_rate.id is null then
    raise exception 'No active rate card for this route and carrier';
  end if;

  select * into v_bracket
  from public.weight_brackets b
  where b.rate_card_id = v_rate.id
    and v_chargeable >= b.min_weight_kg
    and (b.max_weight_kg is null or v_chargeable < b.max_weight_kg)
  order by b.min_weight_kg desc
  limit 1;

  if v_bracket.id is null then
    raise exception 'No weight bracket covers chargeable weight % kg', v_chargeable;
  end if;

  v_base := case v_bracket.pricing_method
    when 'flat_fee' then v_bracket.flat_fee
    when 'base_plus_per_kg' then v_bracket.base_fee + (v_chargeable * v_bracket.per_kg_fee)
    when 'straight_per_kg' then v_chargeable * v_bracket.per_kg_fee
  end;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_selected
  from (
    select s.id
    from public.surcharges s
    where s.is_required
      and s.is_active
      and exists (
        select 1 from public.rate_card_surcharges rcs
        where rcs.rate_card_id = v_rate.id and rcs.surcharge_id = s.id
      )
    union
    select s.id
    from public.surcharges s
    where s.id = any(coalesce(selected_surcharges, '{}'::uuid[]))
      and s.is_active
      and exists (
        select 1 from public.rate_card_surcharges rcs
        where rcs.rate_card_id = v_rate.id and rcs.surcharge_id = s.id
      )
  ) picked;

  select
    coalesce(sum(case when s.is_percentage then v_base * s.percentage / 100 else s.amount_ngn end), 0),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id,
      'code', s.code,
      'name', s.name,
      'amount_ngn', round(case when s.is_percentage then v_base * s.percentage / 100 else s.amount_ngn end, 2),
      'required', s.is_required
    )), '[]'::jsonb)
  into v_surcharge_total, v_surcharge_lines
  from public.surcharges s
  where s.id = any(v_selected)
    and s.is_active;

  v_subtotal := v_base + v_surcharge_total;
  v_vat := round(v_subtotal * v_rate.vat_rate, 2);
  v_total := v_subtotal + v_vat;

  return jsonb_build_object(
    'rate_card_id', v_rate.id,
    'carrier_id', calculate_air_quote.carrier_id,
    'origin_iata', upper(origin_iata),
    'destination_iata', upper(destination_iata),
    'actual_weight_kg', actual_weight_kg,
    'volumetric_divisor', v_divisor,
    'volumetric_divisor_source', v_divisor_source,
    'volumetric_weight_kg', round(v_volumetric, 3),
    'chargeable_weight_kg', v_chargeable,
    'pricing_method', v_bracket.pricing_method,
    'base_freight_ngn', round(v_base, 2),
    'surcharges', v_surcharge_lines,
    'surcharge_total_ngn', round(v_surcharge_total, 2),
    'subtotal_ngn', round(v_subtotal, 2),
    'vat_rate', v_rate.vat_rate,
    'vat_ngn', v_vat,
    'total_ngn', round(v_total, 2),
    'currency', 'NGN'
  );
end;
$$;

revoke all on function public.calculate_air_quote(text, text, numeric, numeric, numeric, numeric, uuid, uuid[])
  from public, anon;
grant execute on function public.calculate_air_quote(text, text, numeric, numeric, numeric, numeric, uuid, uuid[])
  to authenticated, service_role;


-- Record the divisor used when a staff quotation is issued. If an upstream
-- quote calculation already supplied a divisor in the RFQ pricing snapshot,
-- preserve it. Otherwise, freeze the current platform default.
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
as $send_quote$
declare
  v_rfq public.rfqs;
  v_quote uuid;
  v_divisor numeric;
  v_source text;
begin
  select * into v_rfq
  from public.rfqs
  where id = p_rfq and status = 'RFQ_SUBMITTED'
  for update;

  if not found then
    raise exception 'request is not waiting for a quote';
  end if;

  select default_volumetric_divisor
    into v_divisor
  from public.platform_pricing_settings
  where singleton = true;

  if v_divisor is null then
    raise exception 'Platform pricing settings have not been configured';
  end if;

  if v_rfq.pricing_snapshot ? 'volumetric_divisor' then
    v_divisor := nullif(v_rfq.pricing_snapshot->>'volumetric_divisor', '')::numeric;
    v_source := coalesce(
      nullif(v_rfq.pricing_snapshot->>'volumetric_divisor_source', ''),
      'quote_snapshot'
    );
  else
    v_source := 'platform_default';
  end if;

  if v_divisor not in (5000, 6000) then
    raise exception 'Quotation contains an invalid volumetric divisor';
  end if;

  insert into public.quotes (
    rfq_id, breakdown, total_kobo, valid_until,
    volumetric_divisor, volumetric_divisor_source
  )
  values (
    p_rfq, p_breakdown, p_total,
    now() + make_interval(hours => p_hours),
    v_divisor, v_source
  )
  returning id into v_quote;

  insert into public.quote_costs values (v_quote, p_buy, p_margin);

  update public.rfqs
  set status = 'QUOTED',
      pricing_snapshot = (
        case
          when jsonb_typeof(pricing_snapshot) = 'object' then pricing_snapshot
          else '{}'::jsonb
        end
      ) || jsonb_build_object(
        'volumetric_divisor', v_divisor,
        'volumetric_divisor_source', v_source
      )
  where id = p_rfq;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    p_actor,
    'quote_priced',
    p_rfq,
    jsonb_build_object(
      'volumetric_divisor', v_divisor,
      'volumetric_divisor_source', v_source
    )
  );
end;
$send_quote$;

revoke all on function public.send_quote(uuid, uuid, jsonb, bigint, numeric, numeric, integer)
  from public, anon, authenticated;
grant execute on function public.send_quote(uuid, uuid, jsonb, bigint, numeric, numeric, integer)
  to service_role;

-- Copy the frozen quote divisor into the shipment at the point the initial
-- payment is confirmed. Historical quote rows with no divisor receive a
-- booking-time fallback, without rewriting the historical quote.
create or replace function public.confirm_payment(
  p_reference text,
  p_amount bigint,
  p_actor uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $confirm_payment$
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
  v_divisor numeric;
  v_divisor_source text;
begin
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

  if p.status <> 'pending' or q.id is null or p_amount <> q.total_kobo then
    raise exception 'payment does not match';
  end if;

  if (case when p.method = 'paystack' then now() else p.created_at end) > q.valid_until then
    raise exception 'quote expired';
  end if;

  select * into r
  from public.rfqs
  where id = p.rfq_id
    and status in ('QUOTE_ACCEPTED', 'PAYMENT_VERIFYING')
  for update;

  if not found then
    raise exception 'not awaiting payment';
  end if;

  select coalesce(sum(coalesce((item->>'kg')::numeric, 0)), r.chargeable_kg),
         coalesce(max((item->>'l')::numeric), 0),
         coalesce(max((item->>'w')::numeric), 0),
         coalesce(max((item->>'h')::numeric), 0)
    into v_gross, v_length, v_width, v_height
  from jsonb_array_elements(coalesce(r.details->'items', '[]'::jsonb)) as items(item);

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

  select coalesce(
           q.volumetric_divisor,
           nullif(r.pricing_snapshot->>'volumetric_divisor', '')::numeric,
           (select default_volumetric_divisor
            from public.platform_pricing_settings
            where singleton = true)
         ),
         coalesce(
           q.volumetric_divisor_source,
           nullif(r.pricing_snapshot->>'volumetric_divisor_source', ''),
           case
             when r.pricing_snapshot ? 'volumetric_divisor' then 'quote_snapshot'
             else 'booking_fallback'
           end
         )
    into v_divisor, v_divisor_source;

  if v_divisor not in (5000, 6000) then
    raise exception 'Could not determine a valid booking volumetric divisor';
  end if;

  loop
    code := 'SG-' || lpad(floor(random() * 100000000)::text, 8, '0');
    exit when not exists (select 1 from public.shipments where awb = code);
  end loop;

  update public.payments set status = 'confirmed' where id = p.id;
  update public.rfqs set status = 'PAID_AND_BOOKED' where id = p.rfq_id;

  insert into public.shipments (
    rfq_id, awb, origin_iata, destination_iata, carrier_id,
    declared_weight_kg, declared_length_cm, declared_width_cm, declared_height_cm,
    declared_chargeable_weight_kg, quoted_amount_ngn, cargo_status, payment_status,
    created_by, quoted_volumetric_divisor, quoted_divisor_source
  )
  values (
    p.rfq_id, code, r.origin, r.destination, v_carrier,
    coalesce(v_gross, r.chargeable_kg), v_length, v_width, v_height,
    r.chargeable_kg, q.total_kobo / 100.0, 'awaiting_verification', 'paid',
    coalesce(p_actor, auth.uid()), v_divisor, v_divisor_source
  );

  insert into public.shipment_milestones (rfq_id, status)
  values (p.rfq_id, 'PAID_AND_BOOKED');

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    coalesce(p_actor, auth.uid()),
    'awb_issued',
    p.rfq_id,
    jsonb_build_object(
      'awb', code,
      'volumetric_divisor', v_divisor,
      'volumetric_divisor_source', v_divisor_source
    )
  );

  return code;
end;
$confirm_payment$;

revoke all on function public.confirm_payment(text, bigint, uuid) from public, anon, authenticated;
grant execute on function public.confirm_payment(text, bigint, uuid) to service_role;

-- When an old shipment has no recorded quote divisor, lock the effective
-- carrier divisor the first time operations assigns a carrier. Existing
-- snapshots always take precedence.
create or replace function public.assign_shipment_carrier(
  p_shipment_id uuid,
  p_carrier_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $assign_shipment_carrier$
declare
  s public.shipments;
  v_origin_zone uuid;
  v_destination_zone uuid;
  v_divisor numeric;
  v_divisor_source text;
begin
  if not public.has_role('ops_agent', 'admin') then
    raise exception 'Not authorised';
  end if;

  select * into s
  from public.shipments
  where id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  if s.cargo_status not in ('awaiting_verification', 'held') then
    raise exception 'Carrier can only be changed before cargo is verified';
  end if;

  select zone_id into v_origin_zone
  from public.airport_hubs
  where iata_code = s.origin_iata and is_active;

  select zone_id into v_destination_zone
  from public.airport_hubs
  where iata_code = s.destination_iata and is_active;

  if v_origin_zone is null or v_destination_zone is null then
    raise exception 'Shipment route does not resolve to active airport hubs';
  end if;

  if not exists (
    select 1
    from public.carriers c
    join public.rate_cards rc on rc.carrier_id = c.id
    where c.id = p_carrier_id
      and c.is_active
      and rc.is_active
      and rc.origin_zone_id = v_origin_zone
      and rc.destination_zone_id = v_destination_zone
      and rc.effective_from <= now()
      and (rc.effective_to is null or rc.effective_to > now())
  ) then
    raise exception 'Selected carrier has no active rate card for this route';
  end if;

  select
    case
      when c.use_platform_volumetric_divisor then settings.default_volumetric_divisor
      else c.volumetric_divisor
    end,
    case
      when c.use_platform_volumetric_divisor then 'platform_default'
      else 'carrier_override'
    end
  into v_divisor, v_divisor_source
  from public.carriers c
  cross join public.platform_pricing_settings settings
  where c.id = p_carrier_id and c.is_active and settings.singleton = true;

  if v_divisor is null then
    raise exception 'Could not determine the selected carrier volumetric divisor';
  end if;

  update public.shipments
  set carrier_id = p_carrier_id,
      quoted_volumetric_divisor = coalesce(quoted_volumetric_divisor, v_divisor),
      quoted_divisor_source = coalesce(quoted_divisor_source, v_divisor_source),
      updated_at = now()
  where id = s.id;
end;
$assign_shipment_carrier$;

revoke all on function public.assign_shipment_carrier(uuid, uuid) from public, anon;
grant execute on function public.assign_shipment_carrier(uuid, uuid) to authenticated, service_role;

-- This internal helper recalculates a quote using the divisor frozen on the
-- original quotation/shipment, rather than today's platform setting.
create or replace function public.calculate_air_quote_at_divisor(
  origin_iata text,
  destination_iata text,
  actual_weight_kg numeric,
  length_cm numeric,
  width_cm numeric,
  height_cm numeric,
  carrier_id uuid,
  selected_surcharges uuid[],
  p_volumetric_divisor numeric
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $calculate_air_quote_at_divisor$
declare
  v_origin_zone uuid;
  v_destination_zone uuid;
  v_increment numeric;
  v_volumetric numeric;
  v_chargeable numeric;
  v_rate public.rate_cards;
  v_bracket public.weight_brackets;
  v_base numeric;
  v_surcharge_lines jsonb := '[]'::jsonb;
  v_surcharge_total numeric := 0;
  v_subtotal numeric;
  v_vat numeric;
  v_total numeric;
  v_selected uuid[];
begin
  if actual_weight_kg is null or actual_weight_kg <= 0
     or coalesce(length_cm, 0) < 0
     or coalesce(width_cm, 0) < 0
     or coalesce(height_cm, 0) < 0 then
    raise exception 'Weight must be positive and dimensions cannot be negative';
  end if;
  if p_volumetric_divisor not in (5000, 6000) then
    raise exception 'A valid saved volumetric divisor is required';
  end if;

  select zone_id into v_origin_zone
  from public.airport_hubs
  where iata_code = upper(origin_iata) and is_active;
  if v_origin_zone is null then
    raise exception 'Unknown or inactive origin airport %', origin_iata;
  end if;

  select zone_id into v_destination_zone
  from public.airport_hubs
  where iata_code = upper(destination_iata) and is_active;
  if v_destination_zone is null then
    raise exception 'Unknown or inactive destination airport %', destination_iata;
  end if;
  if v_origin_zone = v_destination_zone then
    raise exception 'Origin and destination resolve to the same pricing zone';
  end if;

  select rounding_increment_kg into v_increment
  from public.carriers
  where id = calculate_air_quote_at_divisor.carrier_id and is_active;
  if v_increment is null then
    raise exception 'Unknown or inactive carrier';
  end if;

  v_volumetric :=
    (coalesce(length_cm, 0) * coalesce(width_cm, 0) * coalesce(height_cm, 0))
    / p_volumetric_divisor;
  v_chargeable :=
    ceil(greatest(actual_weight_kg, v_volumetric) / v_increment) * v_increment;

  select * into v_rate
  from public.rate_cards r
  where r.origin_zone_id = v_origin_zone
    and r.destination_zone_id = v_destination_zone
    and r.carrier_id = calculate_air_quote_at_divisor.carrier_id
    and r.is_active
    and r.effective_from <= now()
    and (r.effective_to is null or r.effective_to > now())
  order by r.effective_from desc
  limit 1;
  if v_rate.id is null then
    raise exception 'No active rate card for this route and carrier';
  end if;

  select * into v_bracket
  from public.weight_brackets b
  where b.rate_card_id = v_rate.id
    and v_chargeable >= b.min_weight_kg
    and (b.max_weight_kg is null or v_chargeable < b.max_weight_kg)
  order by b.min_weight_kg desc
  limit 1;
  if v_bracket.id is null then
    raise exception 'No weight bracket covers chargeable weight % kg', v_chargeable;
  end if;

  v_base := case v_bracket.pricing_method
    when 'flat_fee' then v_bracket.flat_fee
    when 'base_plus_per_kg' then v_bracket.base_fee + (v_chargeable * v_bracket.per_kg_fee)
    when 'straight_per_kg' then v_chargeable * v_bracket.per_kg_fee
  end;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_selected
  from (
    select s.id
    from public.surcharges s
    where s.is_required
      and s.is_active
      and exists (
        select 1 from public.rate_card_surcharges rcs
        where rcs.rate_card_id = v_rate.id and rcs.surcharge_id = s.id
      )
    union
    select s.id
    from public.surcharges s
    where s.id = any(coalesce(selected_surcharges, '{}'::uuid[]))
      and s.is_active
      and exists (
        select 1 from public.rate_card_surcharges rcs
        where rcs.rate_card_id = v_rate.id and rcs.surcharge_id = s.id
      )
  ) picked;

  select
    coalesce(sum(case when s.is_percentage then v_base * s.percentage / 100 else s.amount_ngn end), 0),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id,
      'code', s.code,
      'name', s.name,
      'amount_ngn', round(case when s.is_percentage then v_base * s.percentage / 100 else s.amount_ngn end, 2),
      'required', s.is_required
    )), '[]'::jsonb)
  into v_surcharge_total, v_surcharge_lines
  from public.surcharges s
  where s.id = any(v_selected)
    and s.is_active;

  v_subtotal := v_base + v_surcharge_total;
  v_vat := round(v_subtotal * v_rate.vat_rate, 2);
  v_total := v_subtotal + v_vat;

  return jsonb_build_object(
    'rate_card_id', v_rate.id,
    'carrier_id', calculate_air_quote_at_divisor.carrier_id,
    'origin_iata', upper(origin_iata),
    'destination_iata', upper(destination_iata),
    'actual_weight_kg', actual_weight_kg,
    'volumetric_divisor', p_volumetric_divisor,
    'volumetric_divisor_source', 'quote_snapshot',
    'volumetric_weight_kg', round(v_volumetric, 3),
    'chargeable_weight_kg', v_chargeable,
    'pricing_method', v_bracket.pricing_method,
    'base_freight_ngn', round(v_base, 2),
    'surcharges', v_surcharge_lines,
    'surcharge_total_ngn', round(v_surcharge_total, 2),
    'subtotal_ngn', round(v_subtotal, 2),
    'vat_rate', v_rate.vat_rate,
    'vat_ngn', v_vat,
    'total_ngn', round(v_total, 2),
    'currency', 'NGN'
  );
end;
$calculate_air_quote_at_divisor$;

-- This helper is called only from SECURITY DEFINER lifecycle functions.
revoke all on function public.calculate_air_quote_at_divisor(
  text, text, numeric, numeric, numeric, numeric, uuid, uuid[], numeric
) from public, anon, authenticated, service_role;

-- Cargo verification uses the saved divisor when present. Legacy shipments
-- without a saved divisor retain the previous current-setting fallback until
-- operations assigns a carrier, which snapshots the effective divisor.
create or replace function public.verify_shipment_cargo(
  p_shipment_id uuid,
  p_verified_weight_kg numeric,
  p_length_cm numeric,
  p_width_cm numeric,
  p_height_cm numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $verify_shipment_cargo$
declare
  s public.shipments;
  v_declared_quote jsonb;
  v_verified_quote jsonb;
  v_declared_total numeric;
  v_verified_total numeric;
  v_adjustment numeric;
  v_discrepancy boolean;
  v_invoice_id uuid;
  v_invoice_number text;
begin
  if not public.has_role('ops_agent', 'admin') then
    raise exception 'Not authorised';
  end if;

  select * into s
  from public.shipments
  where id = p_shipment_id
  for update;
  if not found then
    raise exception 'Shipment not found';
  end if;
  if s.cargo_status not in ('awaiting_verification', 'held') then
    raise exception 'Shipment cannot be re-verified in its current state';
  end if;
  if s.carrier_id is null or s.origin_iata is null or s.destination_iata is null then
    raise exception 'Shipment is missing an active route or carrier';
  end if;
  if p_verified_weight_kg <= 0 or p_length_cm < 0 or p_width_cm < 0 or p_height_cm < 0 then
    raise exception 'Invalid verified weight or dimensions';
  end if;

  if s.quoted_volumetric_divisor is not null then
    v_declared_quote := public.calculate_air_quote_at_divisor(
      s.origin_iata,
      s.destination_iata,
      coalesce(s.declared_chargeable_weight_kg, s.declared_weight_kg),
      0, 0, 0,
      s.carrier_id,
      '{}'::uuid[],
      s.quoted_volumetric_divisor
    );
    v_verified_quote := public.calculate_air_quote_at_divisor(
      s.origin_iata,
      s.destination_iata,
      p_verified_weight_kg,
      p_length_cm,
      p_width_cm,
      p_height_cm,
      s.carrier_id,
      '{}'::uuid[],
      s.quoted_volumetric_divisor
    );
  else
    v_declared_quote := public.calculate_air_quote(
      s.origin_iata,
      s.destination_iata,
      coalesce(s.declared_chargeable_weight_kg, s.declared_weight_kg),
      0, 0, 0,
      s.carrier_id,
      '{}'::uuid[]
    );
    v_verified_quote := public.calculate_air_quote(
      s.origin_iata,
      s.destination_iata,
      p_verified_weight_kg,
      p_length_cm,
      p_width_cm,
      p_height_cm,
      s.carrier_id,
      '{}'::uuid[]
    );
  end if;

  v_declared_total := (v_declared_quote->>'total_ngn')::numeric;
  v_verified_total := (v_verified_quote->>'total_ngn')::numeric;
  v_adjustment := greatest(0, round(v_verified_total - v_declared_total, 2));
  v_discrepancy :=
    (v_verified_quote->>'chargeable_weight_kg')::numeric
    > coalesce(s.declared_chargeable_weight_kg, s.declared_weight_kg);

  update public.shipments
  set verified_weight_kg = p_verified_weight_kg,
      verified_length_cm = p_length_cm,
      verified_width_cm = p_width_cm,
      verified_height_cm = p_height_cm,
      verified_chargeable_weight_kg = (v_verified_quote->>'chargeable_weight_kg')::numeric,
      adjustment_amount_ngn = v_adjustment,
      verified_by = auth.uid(),
      verified_at = now(),
      cargo_status = case
        when v_discrepancy then 'held'::public.cargo_status
        else 'verified'::public.cargo_status
      end,
      updated_at = now()
  where id = s.id;

  if v_discrepancy then
    v_invoice_number := 'ADJ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    insert into public.shipment_adjustment_invoices (
      shipment_id, invoice_number, declared_quote_ngn, verified_quote_ngn, amount_ngn
    )
    values (
      s.id, v_invoice_number, v_declared_total, v_verified_total, v_adjustment
    )
    on conflict (shipment_id) where status = 'pending'
    do update set
      declared_quote_ngn = excluded.declared_quote_ngn,
      verified_quote_ngn = excluded.verified_quote_ngn,
      amount_ngn = excluded.amount_ngn
    returning id, invoice_number into v_invoice_id, v_invoice_number;
  else
    update public.shipment_adjustment_invoices
    set status = 'void'
    where shipment_id = s.id and status = 'pending';

    if s.rfq_id is not null then
      update public.rfqs
      set status = 'RECEIVED_TERMINAL'
      where id = s.rfq_id and status = 'PAID_AND_BOOKED';

      if found then
        insert into public.shipment_milestones (rfq_id, status)
        values (s.rfq_id, 'RECEIVED_TERMINAL');
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'shipment_id', s.id,
    'declared_chargeable_weight_kg', s.declared_chargeable_weight_kg,
    'verified_chargeable_weight_kg', (v_verified_quote->>'chargeable_weight_kg')::numeric,
    'declared_quote_ngn', v_declared_total,
    'verified_quote_ngn', v_verified_total,
    'adjustment_amount_ngn', v_adjustment,
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'chargeable_discrepancy', v_discrepancy,
    'volumetric_divisor', coalesce(s.quoted_volumetric_divisor, (v_verified_quote->>'volumetric_divisor')::numeric),
    'status', case when v_discrepancy then 'held' else 'verified' end
  );
end;
$verify_shipment_cargo$;

revoke all on function public.verify_shipment_cargo(uuid, numeric, numeric, numeric, numeric)
  from public, anon;
grant execute on function public.verify_shipment_cargo(uuid, numeric, numeric, numeric, numeric)
  to authenticated, service_role;

commit;
