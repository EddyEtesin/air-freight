-- Sáré-gbé workspace redesign backend.
-- Extends the existing RFQ/payment/shipment model without duplicating it.
-- Apply after 011_editable_airport_hub_assignments.sql.

-- ---------------------------------------------------------------------------
-- 1. Permissions and actor-aware writes for the tariff workspace
-- ---------------------------------------------------------------------------

grant insert, update on public.air_freight_zones,
  public.air_freight_carriers,
  public.air_freight_rate_cards,
  public.air_freight_weight_brackets,
  public.air_freight_surcharges
to authenticated;

drop policy if exists tariff_editor_insert_zones on public.air_freight_zones;
create policy tariff_editor_insert_zones on public.air_freight_zones
  for insert to authenticated
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_update_zones on public.air_freight_zones;
create policy tariff_editor_update_zones on public.air_freight_zones
  for update to authenticated
  using (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_insert_carriers on public.air_freight_carriers;
create policy tariff_editor_insert_carriers on public.air_freight_carriers
  for insert to authenticated
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_update_carriers on public.air_freight_carriers;
create policy tariff_editor_update_carriers on public.air_freight_carriers
  for update to authenticated
  using (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_insert_rate_cards on public.air_freight_rate_cards;
create policy tariff_editor_insert_rate_cards on public.air_freight_rate_cards
  for insert to authenticated
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_update_rate_cards on public.air_freight_rate_cards;
create policy tariff_editor_update_rate_cards on public.air_freight_rate_cards
  for update to authenticated
  using (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_insert_brackets on public.air_freight_weight_brackets;
create policy tariff_editor_insert_brackets on public.air_freight_weight_brackets
  for insert to authenticated
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_update_brackets on public.air_freight_weight_brackets;
create policy tariff_editor_update_brackets on public.air_freight_weight_brackets
  for update to authenticated
  using (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_insert_surcharges on public.air_freight_surcharges;
create policy tariff_editor_insert_surcharges on public.air_freight_surcharges
  for insert to authenticated
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

drop policy if exists tariff_editor_update_surcharges on public.air_freight_surcharges;
create policy tariff_editor_update_surcharges on public.air_freight_surcharges
  for update to authenticated
  using (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (public.has_role('pricing_desk','admin') and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

-- Existing protected functions are retained. These wrappers supply the staff
-- actor to the audit trigger while keeping writes behind service_role RPCs.

create or replace function public.activate_air_freight_rate_card(p_rate_card uuid, p_actor uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('pricing_desk','admin')
  ) then
    raise exception 'not authorised to activate a rate card';
  end if;
  perform set_config('app.audit_actor_id', p_actor::text, true);
  perform public.activate_air_freight_rate_card(p_rate_card);
end;
$$;

create or replace function public.set_air_freight_zone_active(
  p_zone_code text, p_active boolean, p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('pricing_desk','admin')
  ) then
    raise exception 'not authorised to change pricing zones';
  end if;
  perform set_config('app.audit_actor_id', p_actor::text, true);
  perform public.set_air_freight_zone_active(p_zone_code, p_active);
end;
$$;

create or replace function public.delete_air_freight_zone(p_zone_code text, p_actor uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('pricing_desk','admin')
  ) then
    raise exception 'not authorised to remove pricing zones';
  end if;
  perform set_config('app.audit_actor_id', p_actor::text, true);
  perform public.delete_air_freight_zone(p_zone_code);
end;
$$;

create or replace function public.assign_air_freight_hub_to_zone(
  p_hub_code text, p_zone_code text, p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('pricing_desk','admin')
  ) then
    raise exception 'not authorised to manage airport assignments';
  end if;
  perform set_config('app.audit_actor_id', p_actor::text, true);
  perform public.assign_air_freight_hub_to_zone(p_hub_code, p_zone_code);
end;
$$;

create or replace function public.unassign_air_freight_hub(p_hub_code text, p_actor uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('pricing_desk','admin')
  ) then
    raise exception 'not authorised to manage airport assignments';
  end if;
  perform set_config('app.audit_actor_id', p_actor::text, true);
  perform public.unassign_air_freight_hub(p_hub_code);
end;
$$;

revoke execute on function public.activate_air_freight_rate_card(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.set_air_freight_zone_active(text,boolean,uuid) from public, anon, authenticated;
revoke execute on function public.delete_air_freight_zone(text,uuid) from public, anon, authenticated;
revoke execute on function public.assign_air_freight_hub_to_zone(text,text,uuid) from public, anon, authenticated;
revoke execute on function public.unassign_air_freight_hub(text,uuid) from public, anon, authenticated;
grant execute on function public.activate_air_freight_rate_card(uuid,uuid) to service_role;
grant execute on function public.set_air_freight_zone_active(text,boolean,uuid) to service_role;
grant execute on function public.delete_air_freight_zone(text,uuid) to service_role;
grant execute on function public.assign_air_freight_hub_to_zone(text,text,uuid) to service_role;
grant execute on function public.unassign_air_freight_hub(text,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. A single server-side tariff calculator for the simulator and staff tools
-- ---------------------------------------------------------------------------

create or replace function public.calculate_air_quote(
  p_origin_iata text,
  p_destination_iata text,
  p_actual_weight_kg numeric,
  p_length_cm numeric,
  p_width_cm numeric,
  p_height_cm numeric,
  p_carrier_id uuid,
  p_selected_surcharges text[] default array[]::text[],
  p_declared_value_ngn numeric default 0,
  p_pieces integer default 1,
  p_items jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_origin_zone text;
  v_destination_zone text;
  v_card public.air_freight_rate_cards;
  v_carrier public.air_freight_carriers;
  v_bracket public.air_freight_weight_brackets;
  v_surcharge public.air_freight_surcharges;
  v_actual numeric(14,3);
  v_volumetric numeric(14,3);
  v_item_actual numeric(14,3);
  v_item_volumetric numeric(14,3);
  v_chargeable numeric(14,3);
  v_freight numeric(14,2);
  v_line_amount numeric(14,2);
  v_taxable numeric(14,2) := 0;
  v_vat numeric(14,2) := 0;
  v_total numeric(14,2) := 0;
  v_lines jsonb := '[]'::jsonb;
  v_breakdown jsonb := '{}'::jsonb;
  v_label text;
begin
  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' then
      raise exception 'Cargo items must be supplied as an array.';
    end if;
    if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 20 then
      raise exception 'Enter between one and twenty cargo entries.';
    end if;
  end if;

  if p_origin_iata is null or p_destination_iata is null
     or p_origin_iata = p_destination_iata
     or p_actual_weight_kg is null or p_actual_weight_kg <= 0
     or p_carrier_id is null
     or (p_items is null and (
       p_length_cm is null or p_length_cm <= 0
       or p_width_cm is null or p_width_cm <= 0
       or p_height_cm is null or p_height_cm <= 0
       or p_pieces is null or p_pieces < 1
     ))
     or coalesce(p_declared_value_ngn, 0) < 0 then
    raise exception 'Enter valid route, cargo dimensions, weight and carrier details.';
  end if;

  select hub.zone_code into v_origin_zone
  from public.air_freight_hubs hub
  join public.air_freight_zones zone on zone.code = hub.zone_code and zone.active
  where hub.hub_code = upper(trim(p_origin_iata));

  select hub.zone_code into v_destination_zone
  from public.air_freight_hubs hub
  join public.air_freight_zones zone on zone.code = hub.zone_code and zone.active
  where hub.hub_code = upper(trim(p_destination_iata));

  if v_origin_zone is null or v_destination_zone is null then
    raise exception 'The selected airport is not assigned to an active pricing zone.';
  end if;
  if v_origin_zone = v_destination_zone then
    raise exception 'Origin and destination resolve to the same pricing zone.';
  end if;

  select * into v_carrier
  from public.air_freight_carriers
  where id = p_carrier_id and active = true;

  if not found then
    raise exception 'The selected carrier is inactive or unavailable.';
  end if;

  select * into v_card
  from public.air_freight_rate_cards
  where origin_zone_code = v_origin_zone
    and destination_zone_code = v_destination_zone
    and carrier_id = p_carrier_id
    and active = true
    and is_default = true
    and effective_from <= current_date
    and (effective_to is null or effective_to >= current_date)
  limit 1;

  if not found then
    raise exception 'No active default rate card is configured for this airport route and carrier.';
  end if;

  if p_items is not null then
    -- Validate numeric text before casting. This keeps malformed JSON values
    -- from raising low-level cast errors and produces a useful staff message.
    if exists (
      select 1
      from jsonb_array_elements(p_items) as cargo(value)
      where coalesce(cargo.value ->> 'pcs','') !~ '^[0-9]+$'
         or coalesce(cargo.value ->> 'l','') !~ '^[0-9]+([.][0-9]+)?$'
         or coalesce(cargo.value ->> 'w','') !~ '^[0-9]+([.][0-9]+)?$'
         or coalesce(cargo.value ->> 'h','') !~ '^[0-9]+([.][0-9]+)?$'
         or coalesce(cargo.value ->> 'kg','') !~ '^[0-9]+([.][0-9]+)?$'
    ) then
      raise exception 'One or more cargo entries have invalid numeric values.';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(p_items) as cargo(value)
      where (cargo.value ->> 'pcs')::numeric < 1
         or (cargo.value ->> 'pcs')::numeric > 1000
         or (cargo.value ->> 'l')::numeric <= 0
         or (cargo.value ->> 'l')::numeric > 10000
         or (cargo.value ->> 'w')::numeric <= 0
         or (cargo.value ->> 'w')::numeric > 10000
         or (cargo.value ->> 'h')::numeric <= 0
         or (cargo.value ->> 'h')::numeric > 10000
         or (cargo.value ->> 'kg')::numeric <= 0
         or (cargo.value ->> 'kg')::numeric > 10000
    ) then
      raise exception 'One or more cargo entries have out-of-range pieces, dimensions or actual weight.';
    end if;

    select
      round(sum((cargo.value ->> 'kg')::numeric),3),
      round(sum(
        (cargo.value ->> 'pcs')::numeric
        * (cargo.value ->> 'l')::numeric
        * (cargo.value ->> 'w')::numeric
        * (cargo.value ->> 'h')::numeric
      ) / v_carrier.volumetric_divisor,3)
    into v_item_actual, v_item_volumetric
    from jsonb_array_elements(p_items) as cargo(value);

    if abs(v_item_actual - p_actual_weight_kg) > 0.001 then
      raise exception 'The actual weight does not match the total of the cargo entries.';
    end if;

    v_actual := v_item_actual;
    v_volumetric := v_item_volumetric;
  else
    v_actual := round(p_actual_weight_kg,3);
    v_volumetric := round(
      (p_length_cm * p_width_cm * p_height_cm * p_pieces) / v_carrier.volumetric_divisor,
      3
    );
  end if;

  v_chargeable := ceil(
    (greatest(v_actual, v_volumetric, v_carrier.minimum_billable_kg)
      - 0.0000000001) / v_carrier.rounding_increment_kg
  ) * v_carrier.rounding_increment_kg;
  v_chargeable := round(v_chargeable, 3);

  select * into v_bracket
  from public.air_freight_weight_brackets
  where rate_card_id = v_card.id
    and active = true
    and minimum_kg <= v_chargeable
    and (maximum_kg is null or maximum_kg >= v_chargeable)
  order by minimum_kg desc
  limit 1;

  if not found then
    raise exception 'No active weight bracket covers the calculated chargeable weight of % kg.', v_chargeable;
  end if;

  if v_bracket.pricing_model = 'fixed' then
    v_freight := v_bracket.fixed_fee_ngn;
  elsif v_bracket.pricing_model = 'base_plus_per_kg' then
    v_freight := v_bracket.base_fee_ngn + (v_bracket.rate_per_kg_ngn * v_chargeable);
  elsif v_bracket.pricing_model = 'per_kg' then
    v_freight := v_bracket.rate_per_kg_ngn * v_chargeable;
  else
    raise exception 'The selected weight bracket has an unsupported pricing method.';
  end if;

  if v_freight is null or v_freight <= 0 then
    raise exception 'The configured air-freight tariff does not produce a payable amount.';
  end if;

  v_freight := round(v_freight, 2);
  v_lines := v_lines || jsonb_build_array(jsonb_build_object(
    'code','air_freight','label','Air freight','amount_ngn',v_freight,'vat_applicable',true
  ));
  v_breakdown := v_breakdown || jsonb_build_object('Air freight',v_freight);
  v_taxable := v_taxable + v_freight;

  if coalesce(cardinality(p_selected_surcharges),0) > 0 and exists (
    select 1
    from unnest(p_selected_surcharges) selected(code)
    where not exists (
      select 1 from public.air_freight_surcharges charge
      where charge.rate_card_id = v_card.id
        and charge.code = selected.code
        and charge.active = true
        and charge.optional = true
    )
  ) then
    raise exception 'One or more selected optional services are not available on this route.';
  end if;

  for v_surcharge in
    select * from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and (optional = false or code = any(coalesce(p_selected_surcharges, array[]::text[])))
    order by optional, label
  loop
    if v_surcharge.calculation_method = 'fixed' then
      v_line_amount := v_surcharge.amount;
    elsif v_surcharge.calculation_method = 'per_kg' then
      v_line_amount := v_surcharge.amount * v_chargeable;
    elsif v_surcharge.calculation_method = 'percentage' then
      if v_surcharge.code = 'insurance' then
        if coalesce(p_declared_value_ngn,0) <= 0 then
          raise exception 'Enter the declared value of the goods to calculate insurance.';
        end if;
        v_line_amount := p_declared_value_ngn * v_surcharge.amount / 100;
      else
        v_line_amount := v_freight * v_surcharge.amount / 100;
      end if;
    else
      raise exception 'The % surcharge has an unsupported calculation method.', v_surcharge.label;
    end if;

    v_line_amount := round(v_line_amount, 2);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code',v_surcharge.code,
      'label',v_surcharge.label,
      'amount_ngn',v_line_amount,
      'vat_applicable',v_surcharge.vat_applicable
    ));
    v_breakdown := v_breakdown || jsonb_build_object(v_surcharge.label,v_line_amount);
    if v_surcharge.vat_applicable then
      v_taxable := v_taxable + v_line_amount;
    end if;
  end loop;

  v_vat := round(v_taxable * v_card.vat_rate_percent / 100, 2);
  if v_vat > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code','vat',
      'label',format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),
      'amount_ngn',v_vat,
      'vat_applicable',false
    ));
    v_breakdown := v_breakdown || jsonb_build_object(
      format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),v_vat
    );
  end if;

  select coalesce(sum((line ->> 'amount_ngn')::numeric),0)
    into v_total
  from jsonb_array_elements(v_lines) line;

  if v_total <= 0 or round(v_total * 100) > 9000000000000000 then
    raise exception 'The calculated quotation is invalid.';
  end if;

  return jsonb_build_object(
    'rate_card_id',v_card.id,
    'carrier_id',v_carrier.id,
    'carrier_name',v_carrier.name,
    'origin_iata',upper(trim(p_origin_iata)),
    'destination_iata',upper(trim(p_destination_iata)),
    'origin_zone',v_origin_zone,
    'destination_zone',v_destination_zone,
    'actual_weight_kg',v_actual,
    'volumetric_weight_kg',v_volumetric,
    'chargeable_weight_kg',v_chargeable,
    'weight_bracket',jsonb_build_object(
      'id',v_bracket.id,
      'name',v_bracket.name,
      'minimum_kg',v_bracket.minimum_kg,
      'maximum_kg',v_bracket.maximum_kg,
      'pricing_model',v_bracket.pricing_model
    ),
    'vat_rate_percent',v_card.vat_rate_percent,
    'taxable_amount_ngn',round(v_taxable,2),
    'vat_ngn',v_vat,
    'total_ngn',round(v_total,2),
    'total_kobo',round(v_total * 100)::bigint,
    'breakdown',v_breakdown,
    'lines',v_lines
  );
end;
$$;

revoke execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer,jsonb)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Flight manifests and shipment assignment
-- ---------------------------------------------------------------------------

create table if not exists public.flight_manifests (
  id uuid primary key default gen_random_uuid(),
  flight_number text not null check (length(trim(flight_number)) between 2 and 40),
  carrier_id uuid not null references public.air_freight_carriers(id),
  origin_iata text not null references public.air_freight_hubs(hub_code),
  destination_iata text not null references public.air_freight_hubs(hub_code),
  departure_at timestamptz not null,
  ground_handler text not null check (length(trim(ground_handler)) between 2 and 100),
  payload_capacity_kg numeric(12,3) not null check (payload_capacity_kg > 0),
  status text not null default 'planned'
    check (status in ('planned','boarding','dispatched','cancelled')),
  created_by uuid references public.profiles(id),
  dispatched_by uuid references public.profiles(id),
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_iata <> destination_iata)
);

create table if not exists public.manifest_items (
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  rfq_id uuid not null unique references public.rfqs(id),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (manifest_id, rfq_id)
);

alter table public.shipments
  add column if not exists manifest_id uuid references public.flight_manifests(id);
create index if not exists shipments_manifest_id_idx on public.shipments(manifest_id);

create index if not exists flight_manifests_departure_idx
  on public.flight_manifests(status, departure_at);
create index if not exists manifest_items_rfq_idx
  on public.manifest_items(rfq_id);

alter table public.flight_manifests enable row level security;
alter table public.manifest_items enable row level security;
revoke all on public.flight_manifests, public.manifest_items from anon, authenticated;
grant select on public.flight_manifests, public.manifest_items to authenticated;
grant all on public.flight_manifests, public.manifest_items to service_role;

drop policy if exists operations_read_flight_manifests on public.flight_manifests;
create policy operations_read_flight_manifests on public.flight_manifests
  for select to authenticated using (public.has_role('ops_agent','admin'));

drop policy if exists operations_read_manifest_items on public.manifest_items;
create policy operations_read_manifest_items on public.manifest_items
  for select to authenticated using (public.has_role('ops_agent','admin'));

create or replace function public.create_flight_manifest(
  p_actor uuid,
  p_flight_number text,
  p_carrier_id uuid,
  p_origin_iata text,
  p_destination_iata text,
  p_departure_at timestamptz,
  p_ground_handler text,
  p_payload_capacity_kg numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to create flight manifests';
  end if;
  if p_departure_at is null or p_departure_at <= now()
     or p_payload_capacity_kg is null or p_payload_capacity_kg <= 0
     or nullif(trim(p_flight_number),'') is null
     or nullif(trim(p_ground_handler),'') is null then
    raise exception 'Enter valid flight details, departure time, handler and payload capacity.';
  end if;
  if not exists (select 1 from public.air_freight_carriers where id = p_carrier_id and active) then
    raise exception 'Select an active carrier.';
  end if;
  if p_origin_iata = p_destination_iata
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_origin_iata)
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_destination_iata) then
    raise exception 'Choose valid origin and destination airport hubs.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.flight_manifests (
    flight_number,carrier_id,origin_iata,destination_iata,departure_at,
    ground_handler,payload_capacity_kg,created_by
  ) values (
    upper(trim(p_flight_number)),p_carrier_id,upper(trim(p_origin_iata)),
    upper(trim(p_destination_iata)),p_departure_at,trim(p_ground_handler),
    p_payload_capacity_kg,p_actor
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.assign_shipment_to_manifest(p_actor uuid,p_rfq uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_manifest public.flight_manifests;
  v_awb text;
  v_verified_weight numeric;
  v_loaded numeric;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to assign shipments to manifests';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight is not accepting cargo.';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq for update;
  if not found or v_rfq.status <> 'RECEIVED_TERMINAL'
     or (
       coalesce(v_rfq.requires_weight_verification,false) = true
       and v_rfq.cargo_verification_status <> 'completed'
     ) then
    raise exception 'Only terminal-received shipments with a completed verification when required can be assigned.';
  end if;

  if v_rfq.origin <> v_manifest.origin_iata or v_rfq.destination <> v_manifest.destination_iata then
    raise exception 'This shipment route does not match the selected flight.';
  end if;

  select awb into v_awb from public.shipments where rfq_id = p_rfq;
  if v_awb is null then
    raise exception 'The shipment does not have an airway bill yet.';
  end if;

  select verified_actual_kg into v_verified_weight
  from public.weight_adjustments
  where rfq_id = p_rfq and status = 'settled'
  order by created_at desc
  limit 1;

  -- Legacy manual-quote shipments do not have a weight_adjustments row.
  -- Use their saved chargeable weight as a conservative payload estimate.
  if v_verified_weight is null
     and coalesce(v_rfq.requires_weight_verification,false) = false then
    v_verified_weight := v_rfq.chargeable_kg;
  end if;
  if v_verified_weight is null then
    raise exception 'The cargo verification and payment adjustment must be settled before this shipment can be loaded.';
  end if;

  select coalesce(sum(coalesce(
    (
      select adjustment.verified_actual_kg
      from public.weight_adjustments adjustment
      where adjustment.rfq_id = request.id and adjustment.status = 'settled'
      order by adjustment.created_at desc
      limit 1
    ),
    request.chargeable_kg
  )),0)
    into v_loaded
  from public.manifest_items item
  join public.rfqs request on request.id = item.rfq_id
  where item.manifest_id = p_manifest;

  if v_loaded + v_verified_weight > v_manifest.payload_capacity_kg then
    raise exception 'Assigning this shipment would exceed the flight payload capacity.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.manifest_items(manifest_id,rfq_id,assigned_by)
  values (p_manifest,p_rfq,p_actor);

  update public.shipments set manifest_id = p_manifest where rfq_id = p_rfq;

  update public.rfqs set status = 'SCREENED_MANIFESTED' where id = p_rfq;
  insert into public.shipment_milestones(rfq_id,status)
  values (p_rfq,'SCREENED_MANIFESTED');

  if v_loaded + v_verified_weight >= v_manifest.payload_capacity_kg then
    update public.flight_manifests set status = 'boarding', updated_at = now()
    where id = p_manifest;
  end if;
end;
$$;

create or replace function public.dispatch_flight_manifest(p_actor uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manifest public.flight_manifests;
  v_item record;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to dispatch flights';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight cannot be dispatched.';
  end if;
  if not exists (select 1 from public.manifest_items where manifest_id = p_manifest) then
    raise exception 'Add at least one eligible AWB to this manifest before dispatch.';
  end if;
  if exists (
    select 1 from public.manifest_items item
    join public.rfqs request on request.id = item.rfq_id
    where item.manifest_id = p_manifest and request.status <> 'SCREENED_MANIFESTED'
  ) then
    raise exception 'Every shipment on this flight must be ready for dispatch.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  for v_item in
    select item.rfq_id from public.manifest_items item
    where item.manifest_id = p_manifest
  loop
    update public.shipments set flight_number = v_manifest.flight_number
    where rfq_id = v_item.rfq_id;

    update public.rfqs set status = 'DEPARTED_ORIGIN'
    where id = v_item.rfq_id;

    insert into public.shipment_milestones(rfq_id,status)
    values (v_item.rfq_id,'DEPARTED_ORIGIN');
  end loop;

  update public.flight_manifests
  set status = 'dispatched', dispatched_by = p_actor,
      dispatched_at = now(), updated_at = now()
  where id = p_manifest;
end;
$$;

revoke execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) from public, anon, authenticated;
revoke execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) from public, anon, authenticated;
revoke execute on function public.dispatch_flight_manifest(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) to service_role;
grant execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) to service_role;
grant execute on function public.dispatch_flight_manifest(uuid,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Operations KPI and route summary views
-- ---------------------------------------------------------------------------

create or replace view public.dashboard_kpis_today
with (security_invoker = false)
as
select
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and status in (
        'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
        'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY'
      )
  ) as active_shipments,
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and requires_weight_verification = true
      and cargo_verification_status = 'awaiting_intake'
  ) as pending_cargo_verification,
  (
    select count(*)::bigint
    from public.payments
    where method = 'bank_transfer' and status = 'pending'
  ) as unreconciled_transfers,
  (
    select coalesce(sum(amount_kobo),0)::numeric / 100
    from public.payments
    where status = 'confirmed'
      and payment_purpose in ('initial','weight_adjustment')
      and created_at >= ((date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos')
      and created_at < (((date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day')) at time zone 'Africa/Lagos')
  ) as air_freight_revenue_ngn;

grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_daily
with (security_invoker = false)
as
select
  date_trunc('day', request.created_at at time zone 'Africa/Lagos')::date as service_day,
  request.origin as origin_iata,
  request.destination as destination_iata,
  count(distinct request.id)::bigint as shipment_count,
  coalesce(sum(case when payment.status = 'confirmed' then payment.amount_kobo else 0 end),0)::numeric / 100 as revenue_ngn
from public.rfqs request
left join public.payments payment
  on payment.rfq_id = request.id
 and payment.payment_purpose = 'initial'
where request.archived_at is null
  and request.status in (
    'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
    'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
  )
  and public.has_role('pricing_desk','ops_agent','finance','admin')
group by 1,2,3;

grant select on public.dashboard_route_daily to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Immutable row-level audit trail with old/new JSONB snapshots
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  add column if not exists entity_table text,
  add column if not exists operation text,
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists terminal_ip text,
  add column if not exists terminal_tag text;

create or replace function public.audit_workspace_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_headers jsonb := '{}'::jsonb;
  v_actor uuid;
  v_entity_id uuid;
  v_ip text;
  v_terminal text;
begin
  if tg_op in ('UPDATE','DELETE') then
    v_old := to_jsonb(old);
    if tg_table_name = 'payments' then
      v_old := v_old - 'authorization_url';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_new := to_jsonb(new);
    if tg_table_name = 'payments' then
      v_new := v_new - 'authorization_url';
    end if;
  end if;

  v_row := coalesce(v_new,v_old);
  v_entity_id := coalesce(nullif(v_row ->> 'id','')::uuid, nullif(v_row ->> 'rfq_id','')::uuid);
  v_actor := coalesce(auth.uid(), nullif(current_setting('app.audit_actor_id',true),'')::uuid);

  begin
    v_headers := coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_ip := nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for',v_headers ->> 'x-real-ip',''),',',1),'');
  v_terminal := nullif(coalesce(v_headers ->> 'x-terminal-tag',v_headers ->> 'x-client-info'),'');
  if v_entity_id is null then
    raise exception 'Cannot audit a row change without an entity identifier on table %.',tg_table_name;
  end if;

  insert into public.audit_logs (
    actor_id,action,entity_id,metadata,entity_table,operation,
    old_data,new_data,terminal_ip,terminal_tag
  ) values (
    v_actor,
    lower(tg_table_name) || '.' || lower(tg_op),
    v_entity_id,
    jsonb_build_object('source','database_trigger','table',tg_table_name,'operation',tg_op),
    tg_table_name,
    tg_op,
    v_old,
    v_new,
    v_ip,
    v_terminal
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists audit_air_freight_rate_cards on public.air_freight_rate_cards;
create trigger audit_air_freight_rate_cards
  after insert or update or delete on public.air_freight_rate_cards
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_air_freight_weight_brackets on public.air_freight_weight_brackets;
create trigger audit_air_freight_weight_brackets
  after insert or update or delete on public.air_freight_weight_brackets
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_payments on public.payments;
create trigger audit_payments
  after insert or update or delete on public.payments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_shipments on public.shipments;
create trigger audit_shipments
  after insert or update or delete on public.shipments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests
  after insert or update or delete on public.flight_manifests
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_manifest_items on public.manifest_items;
create trigger audit_manifest_items
  after insert or update or delete on public.manifest_items
  for each row execute function public.audit_workspace_row_change();

-- Add actor context around the existing user-initiated payment, cargo and
-- shipment RPCs. Automated webhook calls may correctly remain attributed
-- to the system when no staff actor exists.
create or replace function public.confirm_payment_with_audit_actor(
  p_reference text,p_amount bigint,p_actor uuid
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is not null and not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to confirm bank transfers'; end if;
  perform set_config('app.audit_actor_id',coalesce(p_actor::text,''),true);
  return public.confirm_payment(p_reference,p_amount,p_actor);
end;
$$;

create or replace function public.reject_bank_transfer_with_audit_actor(
  p_payment uuid,p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to reject bank transfers'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.reject_bank_transfer(p_payment,p_actor);
end;
$$;

create or replace function public.update_shipment_status_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_status public.rfq_status,
  p_flight_number text default null,p_recipient_name text default null,p_pod_path text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to update shipments'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.update_shipment_status(
    p_rfq,p_actor,p_status,p_flight_number,p_recipient_name,p_pod_path
  );
end;
$$;

create or replace function public.record_cargo_weight_verification_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_verified_items jsonb,p_actual_kg numeric,
  p_volumetric_kg numeric,p_chargeable_kg numeric,p_final_breakdown jsonb,p_final_total_kobo bigint
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to verify cargo'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  return public.record_cargo_weight_verification(
    p_rfq,p_actor,p_verified_items,p_actual_kg,p_volumetric_kg,
    p_chargeable_kg,p_final_breakdown,p_final_total_kobo
  );
end;
$$;

revoke execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) from public, anon, authenticated;
revoke execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) from public, anon, authenticated;
revoke execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) to service_role;
grant execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) to service_role;
grant execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) to service_role;
grant execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) to service_role;

-- Enable Supabase Realtime for the tables used by the overview. Avoid failing
-- if a project has already added one of the tables to the publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shipments'
    ) then
      alter publication supabase_realtime add table public.shipments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
    ) then
      alter publication supabase_realtime add table public.payments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rfqs'
    ) then
      alter publication supabase_realtime add table public.rfqs;
    end if;
  end if;
end;
$$;

comment on table public.flight_manifests is
  'Flight-level dispatch manifest with carrier, route, handler and payload capacity.';
comment on table public.manifest_items is
  'Verified Sáré-gbé shipments assigned to a flight manifest.';
comment on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer,jsonb) is
  'Server-side air-freight quote calculation using the configured zones, carrier, active rate card, weight bracket, surcharges and VAT.';

         or coalesce(cargo.value ->> 'l','') !~ '^[0-9]+([.][0-9]+)?
  v_chargeable := round(v_chargeable, 3);

  select * into v_bracket
  from public.air_freight_weight_brackets
  where rate_card_id = v_card.id
    and active = true
    and minimum_kg <= v_chargeable
    and (maximum_kg is null or maximum_kg >= v_chargeable)
  order by minimum_kg desc
  limit 1;

  if not found then
    raise exception 'No active weight bracket covers the calculated chargeable weight of % kg.', v_chargeable;
  end if;

  if v_bracket.pricing_model = 'fixed' then
    v_freight := v_bracket.fixed_fee_ngn;
  elsif v_bracket.pricing_model = 'base_plus_per_kg' then
    v_freight := v_bracket.base_fee_ngn + (v_bracket.rate_per_kg_ngn * v_chargeable);
  elsif v_bracket.pricing_model = 'per_kg' then
    v_freight := v_bracket.rate_per_kg_ngn * v_chargeable;
  else
    raise exception 'The selected weight bracket has an unsupported pricing method.';
  end if;

  if v_freight is null or v_freight <= 0 then
    raise exception 'The configured air-freight tariff does not produce a payable amount.';
  end if;

  v_freight := round(v_freight, 2);
  v_lines := v_lines || jsonb_build_array(jsonb_build_object(
    'code','air_freight','label','Air freight','amount_ngn',v_freight,'vat_applicable',true
  ));
  v_breakdown := v_breakdown || jsonb_build_object('Air freight',v_freight);
  v_taxable := v_taxable + v_freight;

  if coalesce(cardinality(p_selected_surcharges),0) > 0 and exists (
    select 1
    from unnest(p_selected_surcharges) selected(code)
    where not exists (
      select 1 from public.air_freight_surcharges charge
      where charge.rate_card_id = v_card.id
        and charge.code = selected.code
        and charge.active = true
        and charge.optional = true
    )
  ) then
    raise exception 'One or more selected optional services are not available on this route.';
  end if;

  for v_surcharge in
    select * from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and (optional = false or code = any(coalesce(p_selected_surcharges, array[]::text[])))
    order by optional, label
  loop
    if v_surcharge.calculation_method = 'fixed' then
      v_line_amount := v_surcharge.amount;
    elsif v_surcharge.calculation_method = 'per_kg' then
      v_line_amount := v_surcharge.amount * v_chargeable;
    elsif v_surcharge.calculation_method = 'percentage' then
      if v_surcharge.code = 'insurance' then
        if coalesce(p_declared_value_ngn,0) <= 0 then
          raise exception 'Enter the declared value of the goods to calculate insurance.';
        end if;
        v_line_amount := p_declared_value_ngn * v_surcharge.amount / 100;
      else
        v_line_amount := v_freight * v_surcharge.amount / 100;
      end if;
    else
      raise exception 'The % surcharge has an unsupported calculation method.', v_surcharge.label;
    end if;

    v_line_amount := round(v_line_amount, 2);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code',v_surcharge.code,
      'label',v_surcharge.label,
      'amount_ngn',v_line_amount,
      'vat_applicable',v_surcharge.vat_applicable
    ));
    v_breakdown := v_breakdown || jsonb_build_object(v_surcharge.label,v_line_amount);
    if v_surcharge.vat_applicable then
      v_taxable := v_taxable + v_line_amount;
    end if;
  end loop;

  v_vat := round(v_taxable * v_card.vat_rate_percent / 100, 2);
  if v_vat > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code','vat',
      'label',format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),
      'amount_ngn',v_vat,
      'vat_applicable',false
    ));
    v_breakdown := v_breakdown || jsonb_build_object(
      format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),v_vat
    );
  end if;

  select coalesce(sum((line ->> 'amount_ngn')::numeric),0)
    into v_total
  from jsonb_array_elements(v_lines) line;

  if v_total <= 0 or round(v_total * 100) > 9000000000000000 then
    raise exception 'The calculated quotation is invalid.';
  end if;

  return jsonb_build_object(
    'rate_card_id',v_card.id,
    'carrier_id',v_carrier.id,
    'carrier_name',v_carrier.name,
    'origin_iata',upper(trim(p_origin_iata)),
    'destination_iata',upper(trim(p_destination_iata)),
    'origin_zone',v_origin_zone,
    'destination_zone',v_destination_zone,
    'actual_weight_kg',round(p_actual_weight_kg,3),
    'volumetric_weight_kg',v_volumetric,
    'chargeable_weight_kg',v_chargeable,
    'weight_bracket',jsonb_build_object(
      'id',v_bracket.id,
      'name',v_bracket.name,
      'minimum_kg',v_bracket.minimum_kg,
      'maximum_kg',v_bracket.maximum_kg,
      'pricing_model',v_bracket.pricing_model
    ),
    'vat_rate_percent',v_card.vat_rate_percent,
    'taxable_amount_ngn',round(v_taxable,2),
    'vat_ngn',v_vat,
    'total_ngn',round(v_total,2),
    'total_kobo',round(v_total * 100)::bigint,
    'breakdown',v_breakdown,
    'lines',v_lines
  );
end;
$$;

revoke execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  from public, anon, authenticated;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Flight manifests and shipment assignment
-- ---------------------------------------------------------------------------

create table if not exists public.flight_manifests (
  id uuid primary key default gen_random_uuid(),
  flight_number text not null check (length(trim(flight_number)) between 2 and 40),
  carrier_id uuid not null references public.air_freight_carriers(id),
  origin_iata text not null references public.air_freight_hubs(hub_code),
  destination_iata text not null references public.air_freight_hubs(hub_code),
  departure_at timestamptz not null,
  ground_handler text not null check (length(trim(ground_handler)) between 2 and 100),
  payload_capacity_kg numeric(12,3) not null check (payload_capacity_kg > 0),
  status text not null default 'planned'
    check (status in ('planned','boarding','dispatched','cancelled')),
  created_by uuid references public.profiles(id),
  dispatched_by uuid references public.profiles(id),
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_iata <> destination_iata)
);

create table if not exists public.manifest_items (
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  rfq_id uuid not null unique references public.rfqs(id),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (manifest_id, rfq_id)
);

alter table public.shipments
  add column if not exists manifest_id uuid references public.flight_manifests(id);
create index if not exists shipments_manifest_id_idx on public.shipments(manifest_id);

create index if not exists flight_manifests_departure_idx
  on public.flight_manifests(status, departure_at);
create index if not exists manifest_items_rfq_idx
  on public.manifest_items(rfq_id);

alter table public.flight_manifests enable row level security;
alter table public.manifest_items enable row level security;
revoke all on public.flight_manifests, public.manifest_items from anon, authenticated;
grant select on public.flight_manifests, public.manifest_items to authenticated;
grant all on public.flight_manifests, public.manifest_items to service_role;

drop policy if exists operations_read_flight_manifests on public.flight_manifests;
create policy operations_read_flight_manifests on public.flight_manifests
  for select to authenticated using (public.has_role('ops_agent','admin'));

drop policy if exists operations_read_manifest_items on public.manifest_items;
create policy operations_read_manifest_items on public.manifest_items
  for select to authenticated using (public.has_role('ops_agent','admin'));

create or replace function public.create_flight_manifest(
  p_actor uuid,
  p_flight_number text,
  p_carrier_id uuid,
  p_origin_iata text,
  p_destination_iata text,
  p_departure_at timestamptz,
  p_ground_handler text,
  p_payload_capacity_kg numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to create flight manifests';
  end if;
  if p_departure_at is null or p_departure_at <= now()
     or p_payload_capacity_kg is null or p_payload_capacity_kg <= 0
     or nullif(trim(p_flight_number),'') is null
     or nullif(trim(p_ground_handler),'') is null then
    raise exception 'Enter valid flight details, departure time, handler and payload capacity.';
  end if;
  if not exists (select 1 from public.air_freight_carriers where id = p_carrier_id and active) then
    raise exception 'Select an active carrier.';
  end if;
  if p_origin_iata = p_destination_iata
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_origin_iata)
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_destination_iata) then
    raise exception 'Choose valid origin and destination airport hubs.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.flight_manifests (
    flight_number,carrier_id,origin_iata,destination_iata,departure_at,
    ground_handler,payload_capacity_kg,created_by
  ) values (
    upper(trim(p_flight_number)),p_carrier_id,upper(trim(p_origin_iata)),
    upper(trim(p_destination_iata)),p_departure_at,trim(p_ground_handler),
    p_payload_capacity_kg,p_actor
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.assign_shipment_to_manifest(p_actor uuid,p_rfq uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_manifest public.flight_manifests;
  v_awb text;
  v_verified_weight numeric;
  v_loaded numeric;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to assign shipments to manifests';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight is not accepting cargo.';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq for update;
  if not found or v_rfq.status <> 'RECEIVED_TERMINAL'
     or v_rfq.requires_weight_verification is not true
     or v_rfq.cargo_verification_status <> 'completed' then
    raise exception 'Only cargo that has completed terminal verification can be assigned.';
  end if;

  if v_rfq.origin <> v_manifest.origin_iata or v_rfq.destination <> v_manifest.destination_iata then
    raise exception 'This shipment route does not match the selected flight.';
  end if;

  select awb into v_awb from public.shipments where rfq_id = p_rfq;
  if v_awb is null then
    raise exception 'The shipment does not have an airway bill yet.';
  end if;

  select verified_actual_kg into v_verified_weight
  from public.weight_adjustments where rfq_id = p_rfq and status = 'settled';
  if v_verified_weight is null then
    raise exception 'The cargo verification and payment adjustment must be settled first.';
  end if;

  select coalesce(sum(adjustment.verified_actual_kg),0)
    into v_loaded
  from public.manifest_items item
  join public.weight_adjustments adjustment on adjustment.rfq_id = item.rfq_id
  where item.manifest_id = p_manifest and adjustment.status = 'settled';

  if v_loaded + v_verified_weight > v_manifest.payload_capacity_kg then
    raise exception 'Assigning this shipment would exceed the flight payload capacity.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.manifest_items(manifest_id,rfq_id,assigned_by)
  values (p_manifest,p_rfq,p_actor);

  update public.shipments set manifest_id = p_manifest where rfq_id = p_rfq;

  update public.rfqs set status = 'SCREENED_MANIFESTED' where id = p_rfq;
  insert into public.shipment_milestones(rfq_id,status)
  values (p_rfq,'SCREENED_MANIFESTED');

  if v_loaded + v_verified_weight >= v_manifest.payload_capacity_kg then
    update public.flight_manifests set status = 'boarding', updated_at = now()
    where id = p_manifest;
  end if;
end;
$$;

create or replace function public.dispatch_flight_manifest(p_actor uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manifest public.flight_manifests;
  v_item record;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to dispatch flights';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight cannot be dispatched.';
  end if;
  if not exists (select 1 from public.manifest_items where manifest_id = p_manifest) then
    raise exception 'Add at least one verified shipment to this manifest before dispatch.';
  end if;
  if exists (
    select 1 from public.manifest_items item
    join public.rfqs request on request.id = item.rfq_id
    where item.manifest_id = p_manifest and request.status <> 'SCREENED_MANIFESTED'
  ) then
    raise exception 'Every shipment on this flight must be ready for dispatch.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  for v_item in
    select item.rfq_id from public.manifest_items item
    where item.manifest_id = p_manifest
  loop
    update public.shipments set flight_number = v_manifest.flight_number
    where rfq_id = v_item.rfq_id;

    update public.rfqs set status = 'DEPARTED_ORIGIN'
    where id = v_item.rfq_id;

    insert into public.shipment_milestones(rfq_id,status)
    values (v_item.rfq_id,'DEPARTED_ORIGIN');
  end loop;

  update public.flight_manifests
  set status = 'dispatched', dispatched_by = p_actor,
      dispatched_at = now(), updated_at = now()
  where id = p_manifest;
end;
$$;

revoke execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) from public, anon, authenticated;
revoke execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) from public, anon, authenticated;
revoke execute on function public.dispatch_flight_manifest(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) to service_role;
grant execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) to service_role;
grant execute on function public.dispatch_flight_manifest(uuid,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Operations KPI and route summary views
-- ---------------------------------------------------------------------------

create or replace view public.dashboard_kpis_today
with (security_invoker = false)
as
select
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and status in (
        'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
        'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY'
      )
  ) as active_shipments,
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and requires_weight_verification = true
      and cargo_verification_status = 'awaiting_intake'
  ) as pending_cargo_verification,
  (
    select count(*)::bigint
    from public.payments
    where method = 'bank_transfer' and status = 'pending'
  ) as unreconciled_transfers,
  (
    select coalesce(sum(amount_kobo),0)::numeric / 100
    from public.payments
    where status = 'confirmed'
      and payment_purpose in ('initial','weight_adjustment')
      and created_at >= ((date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos')
      and created_at < (((date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day')) at time zone 'Africa/Lagos')
  ) as air_freight_revenue_ngn;

grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_daily
with (security_invoker = false)
as
select
  date_trunc('day', request.created_at at time zone 'Africa/Lagos')::date as service_day,
  request.origin as origin_iata,
  request.destination as destination_iata,
  count(distinct request.id)::bigint as shipment_count,
  coalesce(sum(case when payment.status = 'confirmed' then payment.amount_kobo else 0 end),0)::numeric / 100 as revenue_ngn
from public.rfqs request
left join public.payments payment
  on payment.rfq_id = request.id
 and payment.payment_purpose = 'initial'
where request.archived_at is null
  and request.status in (
    'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
    'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
  )
  and public.has_role('pricing_desk','ops_agent','finance','admin')
group by 1,2,3;

grant select on public.dashboard_route_daily to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Immutable row-level audit trail with old/new JSONB snapshots
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  add column if not exists entity_table text,
  add column if not exists operation text,
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists terminal_ip text,
  add column if not exists terminal_tag text;

create or replace function public.audit_workspace_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_headers jsonb := '{}'::jsonb;
  v_actor uuid;
  v_entity_id uuid;
  v_ip text;
  v_terminal text;
begin
  if tg_op in ('UPDATE','DELETE') then
    v_old := to_jsonb(old);
    if tg_table_name = 'payments' then
      v_old := v_old - 'authorization_url';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_new := to_jsonb(new);
    if tg_table_name = 'payments' then
      v_new := v_new - 'authorization_url';
    end if;
  end if;

  v_row := coalesce(v_new,v_old);
  v_entity_id := coalesce(nullif(v_row ->> 'id','')::uuid, nullif(v_row ->> 'rfq_id','')::uuid);
  v_actor := coalesce(auth.uid(), nullif(current_setting('app.audit_actor_id',true),'')::uuid);

  begin
    v_headers := coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_ip := nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for',v_headers ->> 'x-real-ip',''),',',1),'');
  v_terminal := nullif(coalesce(v_headers ->> 'x-terminal-tag',v_headers ->> 'x-client-info'),'');
  if v_entity_id is null then
    raise exception 'Cannot audit a row change without an entity identifier on table %.',tg_table_name;
  end if;

  insert into public.audit_logs (
    actor_id,action,entity_id,metadata,entity_table,operation,
    old_data,new_data,terminal_ip,terminal_tag
  ) values (
    v_actor,
    lower(tg_table_name) || '.' || lower(tg_op),
    v_entity_id,
    jsonb_build_object('source','database_trigger','table',tg_table_name,'operation',tg_op),
    tg_table_name,
    tg_op,
    v_old,
    v_new,
    v_ip,
    v_terminal
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists audit_air_freight_rate_cards on public.air_freight_rate_cards;
create trigger audit_air_freight_rate_cards
  after insert or update or delete on public.air_freight_rate_cards
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_air_freight_weight_brackets on public.air_freight_weight_brackets;
create trigger audit_air_freight_weight_brackets
  after insert or update or delete on public.air_freight_weight_brackets
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_payments on public.payments;
create trigger audit_payments
  after insert or update or delete on public.payments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_shipments on public.shipments;
create trigger audit_shipments
  after insert or update or delete on public.shipments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests
  after insert or update or delete on public.flight_manifests
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_manifest_items on public.manifest_items;
create trigger audit_manifest_items
  after insert or update or delete on public.manifest_items
  for each row execute function public.audit_workspace_row_change();

-- Add actor context around the existing user-initiated payment, cargo and
-- shipment RPCs. Automated webhook calls may correctly remain attributed
-- to the system when no staff actor exists.
create or replace function public.confirm_payment_with_audit_actor(
  p_reference text,p_amount bigint,p_actor uuid
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is not null and not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to confirm bank transfers'; end if;
  perform set_config('app.audit_actor_id',coalesce(p_actor::text,''),true);
  return public.confirm_payment(p_reference,p_amount,p_actor);
end;
$$;

create or replace function public.reject_bank_transfer_with_audit_actor(
  p_payment uuid,p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to reject bank transfers'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.reject_bank_transfer(p_payment,p_actor);
end;
$$;

create or replace function public.update_shipment_status_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_status public.rfq_status,
  p_flight_number text default null,p_recipient_name text default null,p_pod_path text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to update shipments'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.update_shipment_status(
    p_rfq,p_actor,p_status,p_flight_number,p_recipient_name,p_pod_path
  );
end;
$$;

create or replace function public.record_cargo_weight_verification_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_verified_items jsonb,p_actual_kg numeric,
  p_volumetric_kg numeric,p_chargeable_kg numeric,p_final_breakdown jsonb,p_final_total_kobo bigint
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to verify cargo'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  return public.record_cargo_weight_verification(
    p_rfq,p_actor,p_verified_items,p_actual_kg,p_volumetric_kg,
    p_chargeable_kg,p_final_breakdown,p_final_total_kobo
  );
end;
$$;

revoke execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) from public, anon, authenticated;
revoke execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) from public, anon, authenticated;
revoke execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) to service_role;
grant execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) to service_role;
grant execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) to service_role;
grant execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) to service_role;

-- Enable Supabase Realtime for the tables used by the overview. Avoid failing
-- if a project has already added one of the tables to the publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shipments'
    ) then
      alter publication supabase_realtime add table public.shipments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
    ) then
      alter publication supabase_realtime add table public.payments;
    end if;
  end if;
end;
$$;

comment on table public.flight_manifests is
  'Flight-level dispatch manifest with carrier, route, handler and payload capacity.';
comment on table public.manifest_items is
  'Verified Sáré-gbé shipments assigned to a flight manifest.';
comment on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer) is
  'Server-side air-freight quote calculation using the configured zones, carrier, active rate card, weight bracket, surcharges and VAT.';

         or coalesce(cargo.value ->> 'w','') !~ '^[0-9]+([.][0-9]+)?
  v_chargeable := round(v_chargeable, 3);

  select * into v_bracket
  from public.air_freight_weight_brackets
  where rate_card_id = v_card.id
    and active = true
    and minimum_kg <= v_chargeable
    and (maximum_kg is null or maximum_kg >= v_chargeable)
  order by minimum_kg desc
  limit 1;

  if not found then
    raise exception 'No active weight bracket covers the calculated chargeable weight of % kg.', v_chargeable;
  end if;

  if v_bracket.pricing_model = 'fixed' then
    v_freight := v_bracket.fixed_fee_ngn;
  elsif v_bracket.pricing_model = 'base_plus_per_kg' then
    v_freight := v_bracket.base_fee_ngn + (v_bracket.rate_per_kg_ngn * v_chargeable);
  elsif v_bracket.pricing_model = 'per_kg' then
    v_freight := v_bracket.rate_per_kg_ngn * v_chargeable;
  else
    raise exception 'The selected weight bracket has an unsupported pricing method.';
  end if;

  if v_freight is null or v_freight <= 0 then
    raise exception 'The configured air-freight tariff does not produce a payable amount.';
  end if;

  v_freight := round(v_freight, 2);
  v_lines := v_lines || jsonb_build_array(jsonb_build_object(
    'code','air_freight','label','Air freight','amount_ngn',v_freight,'vat_applicable',true
  ));
  v_breakdown := v_breakdown || jsonb_build_object('Air freight',v_freight);
  v_taxable := v_taxable + v_freight;

  if coalesce(cardinality(p_selected_surcharges),0) > 0 and exists (
    select 1
    from unnest(p_selected_surcharges) selected(code)
    where not exists (
      select 1 from public.air_freight_surcharges charge
      where charge.rate_card_id = v_card.id
        and charge.code = selected.code
        and charge.active = true
        and charge.optional = true
    )
  ) then
    raise exception 'One or more selected optional services are not available on this route.';
  end if;

  for v_surcharge in
    select * from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and (optional = false or code = any(coalesce(p_selected_surcharges, array[]::text[])))
    order by optional, label
  loop
    if v_surcharge.calculation_method = 'fixed' then
      v_line_amount := v_surcharge.amount;
    elsif v_surcharge.calculation_method = 'per_kg' then
      v_line_amount := v_surcharge.amount * v_chargeable;
    elsif v_surcharge.calculation_method = 'percentage' then
      if v_surcharge.code = 'insurance' then
        if coalesce(p_declared_value_ngn,0) <= 0 then
          raise exception 'Enter the declared value of the goods to calculate insurance.';
        end if;
        v_line_amount := p_declared_value_ngn * v_surcharge.amount / 100;
      else
        v_line_amount := v_freight * v_surcharge.amount / 100;
      end if;
    else
      raise exception 'The % surcharge has an unsupported calculation method.', v_surcharge.label;
    end if;

    v_line_amount := round(v_line_amount, 2);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code',v_surcharge.code,
      'label',v_surcharge.label,
      'amount_ngn',v_line_amount,
      'vat_applicable',v_surcharge.vat_applicable
    ));
    v_breakdown := v_breakdown || jsonb_build_object(v_surcharge.label,v_line_amount);
    if v_surcharge.vat_applicable then
      v_taxable := v_taxable + v_line_amount;
    end if;
  end loop;

  v_vat := round(v_taxable * v_card.vat_rate_percent / 100, 2);
  if v_vat > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code','vat',
      'label',format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),
      'amount_ngn',v_vat,
      'vat_applicable',false
    ));
    v_breakdown := v_breakdown || jsonb_build_object(
      format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),v_vat
    );
  end if;

  select coalesce(sum((line ->> 'amount_ngn')::numeric),0)
    into v_total
  from jsonb_array_elements(v_lines) line;

  if v_total <= 0 or round(v_total * 100) > 9000000000000000 then
    raise exception 'The calculated quotation is invalid.';
  end if;

  return jsonb_build_object(
    'rate_card_id',v_card.id,
    'carrier_id',v_carrier.id,
    'carrier_name',v_carrier.name,
    'origin_iata',upper(trim(p_origin_iata)),
    'destination_iata',upper(trim(p_destination_iata)),
    'origin_zone',v_origin_zone,
    'destination_zone',v_destination_zone,
    'actual_weight_kg',round(p_actual_weight_kg,3),
    'volumetric_weight_kg',v_volumetric,
    'chargeable_weight_kg',v_chargeable,
    'weight_bracket',jsonb_build_object(
      'id',v_bracket.id,
      'name',v_bracket.name,
      'minimum_kg',v_bracket.minimum_kg,
      'maximum_kg',v_bracket.maximum_kg,
      'pricing_model',v_bracket.pricing_model
    ),
    'vat_rate_percent',v_card.vat_rate_percent,
    'taxable_amount_ngn',round(v_taxable,2),
    'vat_ngn',v_vat,
    'total_ngn',round(v_total,2),
    'total_kobo',round(v_total * 100)::bigint,
    'breakdown',v_breakdown,
    'lines',v_lines
  );
end;
$$;

revoke execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  from public, anon, authenticated;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Flight manifests and shipment assignment
-- ---------------------------------------------------------------------------

create table if not exists public.flight_manifests (
  id uuid primary key default gen_random_uuid(),
  flight_number text not null check (length(trim(flight_number)) between 2 and 40),
  carrier_id uuid not null references public.air_freight_carriers(id),
  origin_iata text not null references public.air_freight_hubs(hub_code),
  destination_iata text not null references public.air_freight_hubs(hub_code),
  departure_at timestamptz not null,
  ground_handler text not null check (length(trim(ground_handler)) between 2 and 100),
  payload_capacity_kg numeric(12,3) not null check (payload_capacity_kg > 0),
  status text not null default 'planned'
    check (status in ('planned','boarding','dispatched','cancelled')),
  created_by uuid references public.profiles(id),
  dispatched_by uuid references public.profiles(id),
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_iata <> destination_iata)
);

create table if not exists public.manifest_items (
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  rfq_id uuid not null unique references public.rfqs(id),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (manifest_id, rfq_id)
);

alter table public.shipments
  add column if not exists manifest_id uuid references public.flight_manifests(id);
create index if not exists shipments_manifest_id_idx on public.shipments(manifest_id);

create index if not exists flight_manifests_departure_idx
  on public.flight_manifests(status, departure_at);
create index if not exists manifest_items_rfq_idx
  on public.manifest_items(rfq_id);

alter table public.flight_manifests enable row level security;
alter table public.manifest_items enable row level security;
revoke all on public.flight_manifests, public.manifest_items from anon, authenticated;
grant select on public.flight_manifests, public.manifest_items to authenticated;
grant all on public.flight_manifests, public.manifest_items to service_role;

drop policy if exists operations_read_flight_manifests on public.flight_manifests;
create policy operations_read_flight_manifests on public.flight_manifests
  for select to authenticated using (public.has_role('ops_agent','admin'));

drop policy if exists operations_read_manifest_items on public.manifest_items;
create policy operations_read_manifest_items on public.manifest_items
  for select to authenticated using (public.has_role('ops_agent','admin'));

create or replace function public.create_flight_manifest(
  p_actor uuid,
  p_flight_number text,
  p_carrier_id uuid,
  p_origin_iata text,
  p_destination_iata text,
  p_departure_at timestamptz,
  p_ground_handler text,
  p_payload_capacity_kg numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to create flight manifests';
  end if;
  if p_departure_at is null or p_departure_at <= now()
     or p_payload_capacity_kg is null or p_payload_capacity_kg <= 0
     or nullif(trim(p_flight_number),'') is null
     or nullif(trim(p_ground_handler),'') is null then
    raise exception 'Enter valid flight details, departure time, handler and payload capacity.';
  end if;
  if not exists (select 1 from public.air_freight_carriers where id = p_carrier_id and active) then
    raise exception 'Select an active carrier.';
  end if;
  if p_origin_iata = p_destination_iata
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_origin_iata)
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_destination_iata) then
    raise exception 'Choose valid origin and destination airport hubs.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.flight_manifests (
    flight_number,carrier_id,origin_iata,destination_iata,departure_at,
    ground_handler,payload_capacity_kg,created_by
  ) values (
    upper(trim(p_flight_number)),p_carrier_id,upper(trim(p_origin_iata)),
    upper(trim(p_destination_iata)),p_departure_at,trim(p_ground_handler),
    p_payload_capacity_kg,p_actor
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.assign_shipment_to_manifest(p_actor uuid,p_rfq uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_manifest public.flight_manifests;
  v_awb text;
  v_verified_weight numeric;
  v_loaded numeric;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to assign shipments to manifests';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight is not accepting cargo.';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq for update;
  if not found or v_rfq.status <> 'RECEIVED_TERMINAL'
     or v_rfq.requires_weight_verification is not true
     or v_rfq.cargo_verification_status <> 'completed' then
    raise exception 'Only cargo that has completed terminal verification can be assigned.';
  end if;

  if v_rfq.origin <> v_manifest.origin_iata or v_rfq.destination <> v_manifest.destination_iata then
    raise exception 'This shipment route does not match the selected flight.';
  end if;

  select awb into v_awb from public.shipments where rfq_id = p_rfq;
  if v_awb is null then
    raise exception 'The shipment does not have an airway bill yet.';
  end if;

  select verified_actual_kg into v_verified_weight
  from public.weight_adjustments where rfq_id = p_rfq and status = 'settled';
  if v_verified_weight is null then
    raise exception 'The cargo verification and payment adjustment must be settled first.';
  end if;

  select coalesce(sum(adjustment.verified_actual_kg),0)
    into v_loaded
  from public.manifest_items item
  join public.weight_adjustments adjustment on adjustment.rfq_id = item.rfq_id
  where item.manifest_id = p_manifest and adjustment.status = 'settled';

  if v_loaded + v_verified_weight > v_manifest.payload_capacity_kg then
    raise exception 'Assigning this shipment would exceed the flight payload capacity.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.manifest_items(manifest_id,rfq_id,assigned_by)
  values (p_manifest,p_rfq,p_actor);

  update public.shipments set manifest_id = p_manifest where rfq_id = p_rfq;

  update public.rfqs set status = 'SCREENED_MANIFESTED' where id = p_rfq;
  insert into public.shipment_milestones(rfq_id,status)
  values (p_rfq,'SCREENED_MANIFESTED');

  if v_loaded + v_verified_weight >= v_manifest.payload_capacity_kg then
    update public.flight_manifests set status = 'boarding', updated_at = now()
    where id = p_manifest;
  end if;
end;
$$;

create or replace function public.dispatch_flight_manifest(p_actor uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manifest public.flight_manifests;
  v_item record;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to dispatch flights';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight cannot be dispatched.';
  end if;
  if not exists (select 1 from public.manifest_items where manifest_id = p_manifest) then
    raise exception 'Add at least one verified shipment to this manifest before dispatch.';
  end if;
  if exists (
    select 1 from public.manifest_items item
    join public.rfqs request on request.id = item.rfq_id
    where item.manifest_id = p_manifest and request.status <> 'SCREENED_MANIFESTED'
  ) then
    raise exception 'Every shipment on this flight must be ready for dispatch.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  for v_item in
    select item.rfq_id from public.manifest_items item
    where item.manifest_id = p_manifest
  loop
    update public.shipments set flight_number = v_manifest.flight_number
    where rfq_id = v_item.rfq_id;

    update public.rfqs set status = 'DEPARTED_ORIGIN'
    where id = v_item.rfq_id;

    insert into public.shipment_milestones(rfq_id,status)
    values (v_item.rfq_id,'DEPARTED_ORIGIN');
  end loop;

  update public.flight_manifests
  set status = 'dispatched', dispatched_by = p_actor,
      dispatched_at = now(), updated_at = now()
  where id = p_manifest;
end;
$$;

revoke execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) from public, anon, authenticated;
revoke execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) from public, anon, authenticated;
revoke execute on function public.dispatch_flight_manifest(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) to service_role;
grant execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) to service_role;
grant execute on function public.dispatch_flight_manifest(uuid,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Operations KPI and route summary views
-- ---------------------------------------------------------------------------

create or replace view public.dashboard_kpis_today
with (security_invoker = false)
as
select
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and status in (
        'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
        'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY'
      )
  ) as active_shipments,
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and requires_weight_verification = true
      and cargo_verification_status = 'awaiting_intake'
  ) as pending_cargo_verification,
  (
    select count(*)::bigint
    from public.payments
    where method = 'bank_transfer' and status = 'pending'
  ) as unreconciled_transfers,
  (
    select coalesce(sum(amount_kobo),0)::numeric / 100
    from public.payments
    where status = 'confirmed'
      and payment_purpose in ('initial','weight_adjustment')
      and created_at >= ((date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos')
      and created_at < (((date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day')) at time zone 'Africa/Lagos')
  ) as air_freight_revenue_ngn;

grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_daily
with (security_invoker = false)
as
select
  date_trunc('day', request.created_at at time zone 'Africa/Lagos')::date as service_day,
  request.origin as origin_iata,
  request.destination as destination_iata,
  count(distinct request.id)::bigint as shipment_count,
  coalesce(sum(case when payment.status = 'confirmed' then payment.amount_kobo else 0 end),0)::numeric / 100 as revenue_ngn
from public.rfqs request
left join public.payments payment
  on payment.rfq_id = request.id
 and payment.payment_purpose = 'initial'
where request.archived_at is null
  and request.status in (
    'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
    'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
  )
  and public.has_role('pricing_desk','ops_agent','finance','admin')
group by 1,2,3;

grant select on public.dashboard_route_daily to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Immutable row-level audit trail with old/new JSONB snapshots
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  add column if not exists entity_table text,
  add column if not exists operation text,
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists terminal_ip text,
  add column if not exists terminal_tag text;

create or replace function public.audit_workspace_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_headers jsonb := '{}'::jsonb;
  v_actor uuid;
  v_entity_id uuid;
  v_ip text;
  v_terminal text;
begin
  if tg_op in ('UPDATE','DELETE') then
    v_old := to_jsonb(old);
    if tg_table_name = 'payments' then
      v_old := v_old - 'authorization_url';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_new := to_jsonb(new);
    if tg_table_name = 'payments' then
      v_new := v_new - 'authorization_url';
    end if;
  end if;

  v_row := coalesce(v_new,v_old);
  v_entity_id := coalesce(nullif(v_row ->> 'id','')::uuid, nullif(v_row ->> 'rfq_id','')::uuid);
  v_actor := coalesce(auth.uid(), nullif(current_setting('app.audit_actor_id',true),'')::uuid);

  begin
    v_headers := coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_ip := nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for',v_headers ->> 'x-real-ip',''),',',1),'');
  v_terminal := nullif(coalesce(v_headers ->> 'x-terminal-tag',v_headers ->> 'x-client-info'),'');
  if v_entity_id is null then
    raise exception 'Cannot audit a row change without an entity identifier on table %.',tg_table_name;
  end if;

  insert into public.audit_logs (
    actor_id,action,entity_id,metadata,entity_table,operation,
    old_data,new_data,terminal_ip,terminal_tag
  ) values (
    v_actor,
    lower(tg_table_name) || '.' || lower(tg_op),
    v_entity_id,
    jsonb_build_object('source','database_trigger','table',tg_table_name,'operation',tg_op),
    tg_table_name,
    tg_op,
    v_old,
    v_new,
    v_ip,
    v_terminal
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists audit_air_freight_rate_cards on public.air_freight_rate_cards;
create trigger audit_air_freight_rate_cards
  after insert or update or delete on public.air_freight_rate_cards
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_air_freight_weight_brackets on public.air_freight_weight_brackets;
create trigger audit_air_freight_weight_brackets
  after insert or update or delete on public.air_freight_weight_brackets
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_payments on public.payments;
create trigger audit_payments
  after insert or update or delete on public.payments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_shipments on public.shipments;
create trigger audit_shipments
  after insert or update or delete on public.shipments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests
  after insert or update or delete on public.flight_manifests
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_manifest_items on public.manifest_items;
create trigger audit_manifest_items
  after insert or update or delete on public.manifest_items
  for each row execute function public.audit_workspace_row_change();

-- Add actor context around the existing user-initiated payment, cargo and
-- shipment RPCs. Automated webhook calls may correctly remain attributed
-- to the system when no staff actor exists.
create or replace function public.confirm_payment_with_audit_actor(
  p_reference text,p_amount bigint,p_actor uuid
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is not null and not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to confirm bank transfers'; end if;
  perform set_config('app.audit_actor_id',coalesce(p_actor::text,''),true);
  return public.confirm_payment(p_reference,p_amount,p_actor);
end;
$$;

create or replace function public.reject_bank_transfer_with_audit_actor(
  p_payment uuid,p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to reject bank transfers'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.reject_bank_transfer(p_payment,p_actor);
end;
$$;

create or replace function public.update_shipment_status_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_status public.rfq_status,
  p_flight_number text default null,p_recipient_name text default null,p_pod_path text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to update shipments'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.update_shipment_status(
    p_rfq,p_actor,p_status,p_flight_number,p_recipient_name,p_pod_path
  );
end;
$$;

create or replace function public.record_cargo_weight_verification_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_verified_items jsonb,p_actual_kg numeric,
  p_volumetric_kg numeric,p_chargeable_kg numeric,p_final_breakdown jsonb,p_final_total_kobo bigint
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to verify cargo'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  return public.record_cargo_weight_verification(
    p_rfq,p_actor,p_verified_items,p_actual_kg,p_volumetric_kg,
    p_chargeable_kg,p_final_breakdown,p_final_total_kobo
  );
end;
$$;

revoke execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) from public, anon, authenticated;
revoke execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) from public, anon, authenticated;
revoke execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) to service_role;
grant execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) to service_role;
grant execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) to service_role;
grant execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) to service_role;

-- Enable Supabase Realtime for the tables used by the overview. Avoid failing
-- if a project has already added one of the tables to the publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shipments'
    ) then
      alter publication supabase_realtime add table public.shipments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
    ) then
      alter publication supabase_realtime add table public.payments;
    end if;
  end if;
end;
$$;

comment on table public.flight_manifests is
  'Flight-level dispatch manifest with carrier, route, handler and payload capacity.';
comment on table public.manifest_items is
  'Verified Sáré-gbé shipments assigned to a flight manifest.';
comment on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer) is
  'Server-side air-freight quote calculation using the configured zones, carrier, active rate card, weight bracket, surcharges and VAT.';

         or coalesce(cargo.value ->> 'h','') !~ '^[0-9]+([.][0-9]+)?
  v_chargeable := round(v_chargeable, 3);

  select * into v_bracket
  from public.air_freight_weight_brackets
  where rate_card_id = v_card.id
    and active = true
    and minimum_kg <= v_chargeable
    and (maximum_kg is null or maximum_kg >= v_chargeable)
  order by minimum_kg desc
  limit 1;

  if not found then
    raise exception 'No active weight bracket covers the calculated chargeable weight of % kg.', v_chargeable;
  end if;

  if v_bracket.pricing_model = 'fixed' then
    v_freight := v_bracket.fixed_fee_ngn;
  elsif v_bracket.pricing_model = 'base_plus_per_kg' then
    v_freight := v_bracket.base_fee_ngn + (v_bracket.rate_per_kg_ngn * v_chargeable);
  elsif v_bracket.pricing_model = 'per_kg' then
    v_freight := v_bracket.rate_per_kg_ngn * v_chargeable;
  else
    raise exception 'The selected weight bracket has an unsupported pricing method.';
  end if;

  if v_freight is null or v_freight <= 0 then
    raise exception 'The configured air-freight tariff does not produce a payable amount.';
  end if;

  v_freight := round(v_freight, 2);
  v_lines := v_lines || jsonb_build_array(jsonb_build_object(
    'code','air_freight','label','Air freight','amount_ngn',v_freight,'vat_applicable',true
  ));
  v_breakdown := v_breakdown || jsonb_build_object('Air freight',v_freight);
  v_taxable := v_taxable + v_freight;

  if coalesce(cardinality(p_selected_surcharges),0) > 0 and exists (
    select 1
    from unnest(p_selected_surcharges) selected(code)
    where not exists (
      select 1 from public.air_freight_surcharges charge
      where charge.rate_card_id = v_card.id
        and charge.code = selected.code
        and charge.active = true
        and charge.optional = true
    )
  ) then
    raise exception 'One or more selected optional services are not available on this route.';
  end if;

  for v_surcharge in
    select * from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and (optional = false or code = any(coalesce(p_selected_surcharges, array[]::text[])))
    order by optional, label
  loop
    if v_surcharge.calculation_method = 'fixed' then
      v_line_amount := v_surcharge.amount;
    elsif v_surcharge.calculation_method = 'per_kg' then
      v_line_amount := v_surcharge.amount * v_chargeable;
    elsif v_surcharge.calculation_method = 'percentage' then
      if v_surcharge.code = 'insurance' then
        if coalesce(p_declared_value_ngn,0) <= 0 then
          raise exception 'Enter the declared value of the goods to calculate insurance.';
        end if;
        v_line_amount := p_declared_value_ngn * v_surcharge.amount / 100;
      else
        v_line_amount := v_freight * v_surcharge.amount / 100;
      end if;
    else
      raise exception 'The % surcharge has an unsupported calculation method.', v_surcharge.label;
    end if;

    v_line_amount := round(v_line_amount, 2);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code',v_surcharge.code,
      'label',v_surcharge.label,
      'amount_ngn',v_line_amount,
      'vat_applicable',v_surcharge.vat_applicable
    ));
    v_breakdown := v_breakdown || jsonb_build_object(v_surcharge.label,v_line_amount);
    if v_surcharge.vat_applicable then
      v_taxable := v_taxable + v_line_amount;
    end if;
  end loop;

  v_vat := round(v_taxable * v_card.vat_rate_percent / 100, 2);
  if v_vat > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code','vat',
      'label',format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),
      'amount_ngn',v_vat,
      'vat_applicable',false
    ));
    v_breakdown := v_breakdown || jsonb_build_object(
      format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),v_vat
    );
  end if;

  select coalesce(sum((line ->> 'amount_ngn')::numeric),0)
    into v_total
  from jsonb_array_elements(v_lines) line;

  if v_total <= 0 or round(v_total * 100) > 9000000000000000 then
    raise exception 'The calculated quotation is invalid.';
  end if;

  return jsonb_build_object(
    'rate_card_id',v_card.id,
    'carrier_id',v_carrier.id,
    'carrier_name',v_carrier.name,
    'origin_iata',upper(trim(p_origin_iata)),
    'destination_iata',upper(trim(p_destination_iata)),
    'origin_zone',v_origin_zone,
    'destination_zone',v_destination_zone,
    'actual_weight_kg',round(p_actual_weight_kg,3),
    'volumetric_weight_kg',v_volumetric,
    'chargeable_weight_kg',v_chargeable,
    'weight_bracket',jsonb_build_object(
      'id',v_bracket.id,
      'name',v_bracket.name,
      'minimum_kg',v_bracket.minimum_kg,
      'maximum_kg',v_bracket.maximum_kg,
      'pricing_model',v_bracket.pricing_model
    ),
    'vat_rate_percent',v_card.vat_rate_percent,
    'taxable_amount_ngn',round(v_taxable,2),
    'vat_ngn',v_vat,
    'total_ngn',round(v_total,2),
    'total_kobo',round(v_total * 100)::bigint,
    'breakdown',v_breakdown,
    'lines',v_lines
  );
end;
$$;

revoke execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  from public, anon, authenticated;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Flight manifests and shipment assignment
-- ---------------------------------------------------------------------------

create table if not exists public.flight_manifests (
  id uuid primary key default gen_random_uuid(),
  flight_number text not null check (length(trim(flight_number)) between 2 and 40),
  carrier_id uuid not null references public.air_freight_carriers(id),
  origin_iata text not null references public.air_freight_hubs(hub_code),
  destination_iata text not null references public.air_freight_hubs(hub_code),
  departure_at timestamptz not null,
  ground_handler text not null check (length(trim(ground_handler)) between 2 and 100),
  payload_capacity_kg numeric(12,3) not null check (payload_capacity_kg > 0),
  status text not null default 'planned'
    check (status in ('planned','boarding','dispatched','cancelled')),
  created_by uuid references public.profiles(id),
  dispatched_by uuid references public.profiles(id),
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_iata <> destination_iata)
);

create table if not exists public.manifest_items (
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  rfq_id uuid not null unique references public.rfqs(id),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (manifest_id, rfq_id)
);

alter table public.shipments
  add column if not exists manifest_id uuid references public.flight_manifests(id);
create index if not exists shipments_manifest_id_idx on public.shipments(manifest_id);

create index if not exists flight_manifests_departure_idx
  on public.flight_manifests(status, departure_at);
create index if not exists manifest_items_rfq_idx
  on public.manifest_items(rfq_id);

alter table public.flight_manifests enable row level security;
alter table public.manifest_items enable row level security;
revoke all on public.flight_manifests, public.manifest_items from anon, authenticated;
grant select on public.flight_manifests, public.manifest_items to authenticated;
grant all on public.flight_manifests, public.manifest_items to service_role;

drop policy if exists operations_read_flight_manifests on public.flight_manifests;
create policy operations_read_flight_manifests on public.flight_manifests
  for select to authenticated using (public.has_role('ops_agent','admin'));

drop policy if exists operations_read_manifest_items on public.manifest_items;
create policy operations_read_manifest_items on public.manifest_items
  for select to authenticated using (public.has_role('ops_agent','admin'));

create or replace function public.create_flight_manifest(
  p_actor uuid,
  p_flight_number text,
  p_carrier_id uuid,
  p_origin_iata text,
  p_destination_iata text,
  p_departure_at timestamptz,
  p_ground_handler text,
  p_payload_capacity_kg numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to create flight manifests';
  end if;
  if p_departure_at is null or p_departure_at <= now()
     or p_payload_capacity_kg is null or p_payload_capacity_kg <= 0
     or nullif(trim(p_flight_number),'') is null
     or nullif(trim(p_ground_handler),'') is null then
    raise exception 'Enter valid flight details, departure time, handler and payload capacity.';
  end if;
  if not exists (select 1 from public.air_freight_carriers where id = p_carrier_id and active) then
    raise exception 'Select an active carrier.';
  end if;
  if p_origin_iata = p_destination_iata
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_origin_iata)
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_destination_iata) then
    raise exception 'Choose valid origin and destination airport hubs.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.flight_manifests (
    flight_number,carrier_id,origin_iata,destination_iata,departure_at,
    ground_handler,payload_capacity_kg,created_by
  ) values (
    upper(trim(p_flight_number)),p_carrier_id,upper(trim(p_origin_iata)),
    upper(trim(p_destination_iata)),p_departure_at,trim(p_ground_handler),
    p_payload_capacity_kg,p_actor
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.assign_shipment_to_manifest(p_actor uuid,p_rfq uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_manifest public.flight_manifests;
  v_awb text;
  v_verified_weight numeric;
  v_loaded numeric;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to assign shipments to manifests';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight is not accepting cargo.';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq for update;
  if not found or v_rfq.status <> 'RECEIVED_TERMINAL'
     or v_rfq.requires_weight_verification is not true
     or v_rfq.cargo_verification_status <> 'completed' then
    raise exception 'Only cargo that has completed terminal verification can be assigned.';
  end if;

  if v_rfq.origin <> v_manifest.origin_iata or v_rfq.destination <> v_manifest.destination_iata then
    raise exception 'This shipment route does not match the selected flight.';
  end if;

  select awb into v_awb from public.shipments where rfq_id = p_rfq;
  if v_awb is null then
    raise exception 'The shipment does not have an airway bill yet.';
  end if;

  select verified_actual_kg into v_verified_weight
  from public.weight_adjustments where rfq_id = p_rfq and status = 'settled';
  if v_verified_weight is null then
    raise exception 'The cargo verification and payment adjustment must be settled first.';
  end if;

  select coalesce(sum(adjustment.verified_actual_kg),0)
    into v_loaded
  from public.manifest_items item
  join public.weight_adjustments adjustment on adjustment.rfq_id = item.rfq_id
  where item.manifest_id = p_manifest and adjustment.status = 'settled';

  if v_loaded + v_verified_weight > v_manifest.payload_capacity_kg then
    raise exception 'Assigning this shipment would exceed the flight payload capacity.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.manifest_items(manifest_id,rfq_id,assigned_by)
  values (p_manifest,p_rfq,p_actor);

  update public.shipments set manifest_id = p_manifest where rfq_id = p_rfq;

  update public.rfqs set status = 'SCREENED_MANIFESTED' where id = p_rfq;
  insert into public.shipment_milestones(rfq_id,status)
  values (p_rfq,'SCREENED_MANIFESTED');

  if v_loaded + v_verified_weight >= v_manifest.payload_capacity_kg then
    update public.flight_manifests set status = 'boarding', updated_at = now()
    where id = p_manifest;
  end if;
end;
$$;

create or replace function public.dispatch_flight_manifest(p_actor uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manifest public.flight_manifests;
  v_item record;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to dispatch flights';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight cannot be dispatched.';
  end if;
  if not exists (select 1 from public.manifest_items where manifest_id = p_manifest) then
    raise exception 'Add at least one verified shipment to this manifest before dispatch.';
  end if;
  if exists (
    select 1 from public.manifest_items item
    join public.rfqs request on request.id = item.rfq_id
    where item.manifest_id = p_manifest and request.status <> 'SCREENED_MANIFESTED'
  ) then
    raise exception 'Every shipment on this flight must be ready for dispatch.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  for v_item in
    select item.rfq_id from public.manifest_items item
    where item.manifest_id = p_manifest
  loop
    update public.shipments set flight_number = v_manifest.flight_number
    where rfq_id = v_item.rfq_id;

    update public.rfqs set status = 'DEPARTED_ORIGIN'
    where id = v_item.rfq_id;

    insert into public.shipment_milestones(rfq_id,status)
    values (v_item.rfq_id,'DEPARTED_ORIGIN');
  end loop;

  update public.flight_manifests
  set status = 'dispatched', dispatched_by = p_actor,
      dispatched_at = now(), updated_at = now()
  where id = p_manifest;
end;
$$;

revoke execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) from public, anon, authenticated;
revoke execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) from public, anon, authenticated;
revoke execute on function public.dispatch_flight_manifest(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) to service_role;
grant execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) to service_role;
grant execute on function public.dispatch_flight_manifest(uuid,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Operations KPI and route summary views
-- ---------------------------------------------------------------------------

create or replace view public.dashboard_kpis_today
with (security_invoker = false)
as
select
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and status in (
        'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
        'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY'
      )
  ) as active_shipments,
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and requires_weight_verification = true
      and cargo_verification_status = 'awaiting_intake'
  ) as pending_cargo_verification,
  (
    select count(*)::bigint
    from public.payments
    where method = 'bank_transfer' and status = 'pending'
  ) as unreconciled_transfers,
  (
    select coalesce(sum(amount_kobo),0)::numeric / 100
    from public.payments
    where status = 'confirmed'
      and payment_purpose in ('initial','weight_adjustment')
      and created_at >= ((date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos')
      and created_at < (((date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day')) at time zone 'Africa/Lagos')
  ) as air_freight_revenue_ngn;

grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_daily
with (security_invoker = false)
as
select
  date_trunc('day', request.created_at at time zone 'Africa/Lagos')::date as service_day,
  request.origin as origin_iata,
  request.destination as destination_iata,
  count(distinct request.id)::bigint as shipment_count,
  coalesce(sum(case when payment.status = 'confirmed' then payment.amount_kobo else 0 end),0)::numeric / 100 as revenue_ngn
from public.rfqs request
left join public.payments payment
  on payment.rfq_id = request.id
 and payment.payment_purpose = 'initial'
where request.archived_at is null
  and request.status in (
    'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
    'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
  )
  and public.has_role('pricing_desk','ops_agent','finance','admin')
group by 1,2,3;

grant select on public.dashboard_route_daily to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Immutable row-level audit trail with old/new JSONB snapshots
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  add column if not exists entity_table text,
  add column if not exists operation text,
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists terminal_ip text,
  add column if not exists terminal_tag text;

create or replace function public.audit_workspace_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_headers jsonb := '{}'::jsonb;
  v_actor uuid;
  v_entity_id uuid;
  v_ip text;
  v_terminal text;
begin
  if tg_op in ('UPDATE','DELETE') then
    v_old := to_jsonb(old);
    if tg_table_name = 'payments' then
      v_old := v_old - 'authorization_url';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_new := to_jsonb(new);
    if tg_table_name = 'payments' then
      v_new := v_new - 'authorization_url';
    end if;
  end if;

  v_row := coalesce(v_new,v_old);
  v_entity_id := coalesce(nullif(v_row ->> 'id','')::uuid, nullif(v_row ->> 'rfq_id','')::uuid);
  v_actor := coalesce(auth.uid(), nullif(current_setting('app.audit_actor_id',true),'')::uuid);

  begin
    v_headers := coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_ip := nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for',v_headers ->> 'x-real-ip',''),',',1),'');
  v_terminal := nullif(coalesce(v_headers ->> 'x-terminal-tag',v_headers ->> 'x-client-info'),'');
  if v_entity_id is null then
    raise exception 'Cannot audit a row change without an entity identifier on table %.',tg_table_name;
  end if;

  insert into public.audit_logs (
    actor_id,action,entity_id,metadata,entity_table,operation,
    old_data,new_data,terminal_ip,terminal_tag
  ) values (
    v_actor,
    lower(tg_table_name) || '.' || lower(tg_op),
    v_entity_id,
    jsonb_build_object('source','database_trigger','table',tg_table_name,'operation',tg_op),
    tg_table_name,
    tg_op,
    v_old,
    v_new,
    v_ip,
    v_terminal
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists audit_air_freight_rate_cards on public.air_freight_rate_cards;
create trigger audit_air_freight_rate_cards
  after insert or update or delete on public.air_freight_rate_cards
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_air_freight_weight_brackets on public.air_freight_weight_brackets;
create trigger audit_air_freight_weight_brackets
  after insert or update or delete on public.air_freight_weight_brackets
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_payments on public.payments;
create trigger audit_payments
  after insert or update or delete on public.payments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_shipments on public.shipments;
create trigger audit_shipments
  after insert or update or delete on public.shipments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests
  after insert or update or delete on public.flight_manifests
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_manifest_items on public.manifest_items;
create trigger audit_manifest_items
  after insert or update or delete on public.manifest_items
  for each row execute function public.audit_workspace_row_change();

-- Add actor context around the existing user-initiated payment, cargo and
-- shipment RPCs. Automated webhook calls may correctly remain attributed
-- to the system when no staff actor exists.
create or replace function public.confirm_payment_with_audit_actor(
  p_reference text,p_amount bigint,p_actor uuid
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is not null and not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to confirm bank transfers'; end if;
  perform set_config('app.audit_actor_id',coalesce(p_actor::text,''),true);
  return public.confirm_payment(p_reference,p_amount,p_actor);
end;
$$;

create or replace function public.reject_bank_transfer_with_audit_actor(
  p_payment uuid,p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to reject bank transfers'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.reject_bank_transfer(p_payment,p_actor);
end;
$$;

create or replace function public.update_shipment_status_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_status public.rfq_status,
  p_flight_number text default null,p_recipient_name text default null,p_pod_path text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to update shipments'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.update_shipment_status(
    p_rfq,p_actor,p_status,p_flight_number,p_recipient_name,p_pod_path
  );
end;
$$;

create or replace function public.record_cargo_weight_verification_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_verified_items jsonb,p_actual_kg numeric,
  p_volumetric_kg numeric,p_chargeable_kg numeric,p_final_breakdown jsonb,p_final_total_kobo bigint
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to verify cargo'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  return public.record_cargo_weight_verification(
    p_rfq,p_actor,p_verified_items,p_actual_kg,p_volumetric_kg,
    p_chargeable_kg,p_final_breakdown,p_final_total_kobo
  );
end;
$$;

revoke execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) from public, anon, authenticated;
revoke execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) from public, anon, authenticated;
revoke execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) to service_role;
grant execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) to service_role;
grant execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) to service_role;
grant execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) to service_role;

-- Enable Supabase Realtime for the tables used by the overview. Avoid failing
-- if a project has already added one of the tables to the publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shipments'
    ) then
      alter publication supabase_realtime add table public.shipments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
    ) then
      alter publication supabase_realtime add table public.payments;
    end if;
  end if;
end;
$$;

comment on table public.flight_manifests is
  'Flight-level dispatch manifest with carrier, route, handler and payload capacity.';
comment on table public.manifest_items is
  'Verified Sáré-gbé shipments assigned to a flight manifest.';
comment on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer) is
  'Server-side air-freight quote calculation using the configured zones, carrier, active rate card, weight bracket, surcharges and VAT.';

         or coalesce(cargo.value ->> 'kg','') !~ '^[0-9]+([.][0-9]+)?
  v_chargeable := round(v_chargeable, 3);

  select * into v_bracket
  from public.air_freight_weight_brackets
  where rate_card_id = v_card.id
    and active = true
    and minimum_kg <= v_chargeable
    and (maximum_kg is null or maximum_kg >= v_chargeable)
  order by minimum_kg desc
  limit 1;

  if not found then
    raise exception 'No active weight bracket covers the calculated chargeable weight of % kg.', v_chargeable;
  end if;

  if v_bracket.pricing_model = 'fixed' then
    v_freight := v_bracket.fixed_fee_ngn;
  elsif v_bracket.pricing_model = 'base_plus_per_kg' then
    v_freight := v_bracket.base_fee_ngn + (v_bracket.rate_per_kg_ngn * v_chargeable);
  elsif v_bracket.pricing_model = 'per_kg' then
    v_freight := v_bracket.rate_per_kg_ngn * v_chargeable;
  else
    raise exception 'The selected weight bracket has an unsupported pricing method.';
  end if;

  if v_freight is null or v_freight <= 0 then
    raise exception 'The configured air-freight tariff does not produce a payable amount.';
  end if;

  v_freight := round(v_freight, 2);
  v_lines := v_lines || jsonb_build_array(jsonb_build_object(
    'code','air_freight','label','Air freight','amount_ngn',v_freight,'vat_applicable',true
  ));
  v_breakdown := v_breakdown || jsonb_build_object('Air freight',v_freight);
  v_taxable := v_taxable + v_freight;

  if coalesce(cardinality(p_selected_surcharges),0) > 0 and exists (
    select 1
    from unnest(p_selected_surcharges) selected(code)
    where not exists (
      select 1 from public.air_freight_surcharges charge
      where charge.rate_card_id = v_card.id
        and charge.code = selected.code
        and charge.active = true
        and charge.optional = true
    )
  ) then
    raise exception 'One or more selected optional services are not available on this route.';
  end if;

  for v_surcharge in
    select * from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and (optional = false or code = any(coalesce(p_selected_surcharges, array[]::text[])))
    order by optional, label
  loop
    if v_surcharge.calculation_method = 'fixed' then
      v_line_amount := v_surcharge.amount;
    elsif v_surcharge.calculation_method = 'per_kg' then
      v_line_amount := v_surcharge.amount * v_chargeable;
    elsif v_surcharge.calculation_method = 'percentage' then
      if v_surcharge.code = 'insurance' then
        if coalesce(p_declared_value_ngn,0) <= 0 then
          raise exception 'Enter the declared value of the goods to calculate insurance.';
        end if;
        v_line_amount := p_declared_value_ngn * v_surcharge.amount / 100;
      else
        v_line_amount := v_freight * v_surcharge.amount / 100;
      end if;
    else
      raise exception 'The % surcharge has an unsupported calculation method.', v_surcharge.label;
    end if;

    v_line_amount := round(v_line_amount, 2);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code',v_surcharge.code,
      'label',v_surcharge.label,
      'amount_ngn',v_line_amount,
      'vat_applicable',v_surcharge.vat_applicable
    ));
    v_breakdown := v_breakdown || jsonb_build_object(v_surcharge.label,v_line_amount);
    if v_surcharge.vat_applicable then
      v_taxable := v_taxable + v_line_amount;
    end if;
  end loop;

  v_vat := round(v_taxable * v_card.vat_rate_percent / 100, 2);
  if v_vat > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code','vat',
      'label',format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),
      'amount_ngn',v_vat,
      'vat_applicable',false
    ));
    v_breakdown := v_breakdown || jsonb_build_object(
      format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),v_vat
    );
  end if;

  select coalesce(sum((line ->> 'amount_ngn')::numeric),0)
    into v_total
  from jsonb_array_elements(v_lines) line;

  if v_total <= 0 or round(v_total * 100) > 9000000000000000 then
    raise exception 'The calculated quotation is invalid.';
  end if;

  return jsonb_build_object(
    'rate_card_id',v_card.id,
    'carrier_id',v_carrier.id,
    'carrier_name',v_carrier.name,
    'origin_iata',upper(trim(p_origin_iata)),
    'destination_iata',upper(trim(p_destination_iata)),
    'origin_zone',v_origin_zone,
    'destination_zone',v_destination_zone,
    'actual_weight_kg',round(p_actual_weight_kg,3),
    'volumetric_weight_kg',v_volumetric,
    'chargeable_weight_kg',v_chargeable,
    'weight_bracket',jsonb_build_object(
      'id',v_bracket.id,
      'name',v_bracket.name,
      'minimum_kg',v_bracket.minimum_kg,
      'maximum_kg',v_bracket.maximum_kg,
      'pricing_model',v_bracket.pricing_model
    ),
    'vat_rate_percent',v_card.vat_rate_percent,
    'taxable_amount_ngn',round(v_taxable,2),
    'vat_ngn',v_vat,
    'total_ngn',round(v_total,2),
    'total_kobo',round(v_total * 100)::bigint,
    'breakdown',v_breakdown,
    'lines',v_lines
  );
end;
$$;

revoke execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  from public, anon, authenticated;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Flight manifests and shipment assignment
-- ---------------------------------------------------------------------------

create table if not exists public.flight_manifests (
  id uuid primary key default gen_random_uuid(),
  flight_number text not null check (length(trim(flight_number)) between 2 and 40),
  carrier_id uuid not null references public.air_freight_carriers(id),
  origin_iata text not null references public.air_freight_hubs(hub_code),
  destination_iata text not null references public.air_freight_hubs(hub_code),
  departure_at timestamptz not null,
  ground_handler text not null check (length(trim(ground_handler)) between 2 and 100),
  payload_capacity_kg numeric(12,3) not null check (payload_capacity_kg > 0),
  status text not null default 'planned'
    check (status in ('planned','boarding','dispatched','cancelled')),
  created_by uuid references public.profiles(id),
  dispatched_by uuid references public.profiles(id),
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_iata <> destination_iata)
);

create table if not exists public.manifest_items (
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  rfq_id uuid not null unique references public.rfqs(id),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (manifest_id, rfq_id)
);

alter table public.shipments
  add column if not exists manifest_id uuid references public.flight_manifests(id);
create index if not exists shipments_manifest_id_idx on public.shipments(manifest_id);

create index if not exists flight_manifests_departure_idx
  on public.flight_manifests(status, departure_at);
create index if not exists manifest_items_rfq_idx
  on public.manifest_items(rfq_id);

alter table public.flight_manifests enable row level security;
alter table public.manifest_items enable row level security;
revoke all on public.flight_manifests, public.manifest_items from anon, authenticated;
grant select on public.flight_manifests, public.manifest_items to authenticated;
grant all on public.flight_manifests, public.manifest_items to service_role;

drop policy if exists operations_read_flight_manifests on public.flight_manifests;
create policy operations_read_flight_manifests on public.flight_manifests
  for select to authenticated using (public.has_role('ops_agent','admin'));

drop policy if exists operations_read_manifest_items on public.manifest_items;
create policy operations_read_manifest_items on public.manifest_items
  for select to authenticated using (public.has_role('ops_agent','admin'));

create or replace function public.create_flight_manifest(
  p_actor uuid,
  p_flight_number text,
  p_carrier_id uuid,
  p_origin_iata text,
  p_destination_iata text,
  p_departure_at timestamptz,
  p_ground_handler text,
  p_payload_capacity_kg numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to create flight manifests';
  end if;
  if p_departure_at is null or p_departure_at <= now()
     or p_payload_capacity_kg is null or p_payload_capacity_kg <= 0
     or nullif(trim(p_flight_number),'') is null
     or nullif(trim(p_ground_handler),'') is null then
    raise exception 'Enter valid flight details, departure time, handler and payload capacity.';
  end if;
  if not exists (select 1 from public.air_freight_carriers where id = p_carrier_id and active) then
    raise exception 'Select an active carrier.';
  end if;
  if p_origin_iata = p_destination_iata
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_origin_iata)
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_destination_iata) then
    raise exception 'Choose valid origin and destination airport hubs.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.flight_manifests (
    flight_number,carrier_id,origin_iata,destination_iata,departure_at,
    ground_handler,payload_capacity_kg,created_by
  ) values (
    upper(trim(p_flight_number)),p_carrier_id,upper(trim(p_origin_iata)),
    upper(trim(p_destination_iata)),p_departure_at,trim(p_ground_handler),
    p_payload_capacity_kg,p_actor
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.assign_shipment_to_manifest(p_actor uuid,p_rfq uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_manifest public.flight_manifests;
  v_awb text;
  v_verified_weight numeric;
  v_loaded numeric;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to assign shipments to manifests';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight is not accepting cargo.';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq for update;
  if not found or v_rfq.status <> 'RECEIVED_TERMINAL'
     or v_rfq.requires_weight_verification is not true
     or v_rfq.cargo_verification_status <> 'completed' then
    raise exception 'Only cargo that has completed terminal verification can be assigned.';
  end if;

  if v_rfq.origin <> v_manifest.origin_iata or v_rfq.destination <> v_manifest.destination_iata then
    raise exception 'This shipment route does not match the selected flight.';
  end if;

  select awb into v_awb from public.shipments where rfq_id = p_rfq;
  if v_awb is null then
    raise exception 'The shipment does not have an airway bill yet.';
  end if;

  select verified_actual_kg into v_verified_weight
  from public.weight_adjustments where rfq_id = p_rfq and status = 'settled';
  if v_verified_weight is null then
    raise exception 'The cargo verification and payment adjustment must be settled first.';
  end if;

  select coalesce(sum(adjustment.verified_actual_kg),0)
    into v_loaded
  from public.manifest_items item
  join public.weight_adjustments adjustment on adjustment.rfq_id = item.rfq_id
  where item.manifest_id = p_manifest and adjustment.status = 'settled';

  if v_loaded + v_verified_weight > v_manifest.payload_capacity_kg then
    raise exception 'Assigning this shipment would exceed the flight payload capacity.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.manifest_items(manifest_id,rfq_id,assigned_by)
  values (p_manifest,p_rfq,p_actor);

  update public.shipments set manifest_id = p_manifest where rfq_id = p_rfq;

  update public.rfqs set status = 'SCREENED_MANIFESTED' where id = p_rfq;
  insert into public.shipment_milestones(rfq_id,status)
  values (p_rfq,'SCREENED_MANIFESTED');

  if v_loaded + v_verified_weight >= v_manifest.payload_capacity_kg then
    update public.flight_manifests set status = 'boarding', updated_at = now()
    where id = p_manifest;
  end if;
end;
$$;

create or replace function public.dispatch_flight_manifest(p_actor uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manifest public.flight_manifests;
  v_item record;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to dispatch flights';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight cannot be dispatched.';
  end if;
  if not exists (select 1 from public.manifest_items where manifest_id = p_manifest) then
    raise exception 'Add at least one verified shipment to this manifest before dispatch.';
  end if;
  if exists (
    select 1 from public.manifest_items item
    join public.rfqs request on request.id = item.rfq_id
    where item.manifest_id = p_manifest and request.status <> 'SCREENED_MANIFESTED'
  ) then
    raise exception 'Every shipment on this flight must be ready for dispatch.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  for v_item in
    select item.rfq_id from public.manifest_items item
    where item.manifest_id = p_manifest
  loop
    update public.shipments set flight_number = v_manifest.flight_number
    where rfq_id = v_item.rfq_id;

    update public.rfqs set status = 'DEPARTED_ORIGIN'
    where id = v_item.rfq_id;

    insert into public.shipment_milestones(rfq_id,status)
    values (v_item.rfq_id,'DEPARTED_ORIGIN');
  end loop;

  update public.flight_manifests
  set status = 'dispatched', dispatched_by = p_actor,
      dispatched_at = now(), updated_at = now()
  where id = p_manifest;
end;
$$;

revoke execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) from public, anon, authenticated;
revoke execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) from public, anon, authenticated;
revoke execute on function public.dispatch_flight_manifest(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) to service_role;
grant execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) to service_role;
grant execute on function public.dispatch_flight_manifest(uuid,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Operations KPI and route summary views
-- ---------------------------------------------------------------------------

create or replace view public.dashboard_kpis_today
with (security_invoker = false)
as
select
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and status in (
        'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
        'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY'
      )
  ) as active_shipments,
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and requires_weight_verification = true
      and cargo_verification_status = 'awaiting_intake'
  ) as pending_cargo_verification,
  (
    select count(*)::bigint
    from public.payments
    where method = 'bank_transfer' and status = 'pending'
  ) as unreconciled_transfers,
  (
    select coalesce(sum(amount_kobo),0)::numeric / 100
    from public.payments
    where status = 'confirmed'
      and payment_purpose in ('initial','weight_adjustment')
      and created_at >= ((date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos')
      and created_at < (((date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day')) at time zone 'Africa/Lagos')
  ) as air_freight_revenue_ngn;

grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_daily
with (security_invoker = false)
as
select
  date_trunc('day', request.created_at at time zone 'Africa/Lagos')::date as service_day,
  request.origin as origin_iata,
  request.destination as destination_iata,
  count(distinct request.id)::bigint as shipment_count,
  coalesce(sum(case when payment.status = 'confirmed' then payment.amount_kobo else 0 end),0)::numeric / 100 as revenue_ngn
from public.rfqs request
left join public.payments payment
  on payment.rfq_id = request.id
 and payment.payment_purpose = 'initial'
where request.archived_at is null
  and request.status in (
    'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
    'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
  )
  and public.has_role('pricing_desk','ops_agent','finance','admin')
group by 1,2,3;

grant select on public.dashboard_route_daily to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Immutable row-level audit trail with old/new JSONB snapshots
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  add column if not exists entity_table text,
  add column if not exists operation text,
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists terminal_ip text,
  add column if not exists terminal_tag text;

create or replace function public.audit_workspace_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_headers jsonb := '{}'::jsonb;
  v_actor uuid;
  v_entity_id uuid;
  v_ip text;
  v_terminal text;
begin
  if tg_op in ('UPDATE','DELETE') then
    v_old := to_jsonb(old);
    if tg_table_name = 'payments' then
      v_old := v_old - 'authorization_url';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_new := to_jsonb(new);
    if tg_table_name = 'payments' then
      v_new := v_new - 'authorization_url';
    end if;
  end if;

  v_row := coalesce(v_new,v_old);
  v_entity_id := coalesce(nullif(v_row ->> 'id','')::uuid, nullif(v_row ->> 'rfq_id','')::uuid);
  v_actor := coalesce(auth.uid(), nullif(current_setting('app.audit_actor_id',true),'')::uuid);

  begin
    v_headers := coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_ip := nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for',v_headers ->> 'x-real-ip',''),',',1),'');
  v_terminal := nullif(coalesce(v_headers ->> 'x-terminal-tag',v_headers ->> 'x-client-info'),'');
  if v_entity_id is null then
    raise exception 'Cannot audit a row change without an entity identifier on table %.',tg_table_name;
  end if;

  insert into public.audit_logs (
    actor_id,action,entity_id,metadata,entity_table,operation,
    old_data,new_data,terminal_ip,terminal_tag
  ) values (
    v_actor,
    lower(tg_table_name) || '.' || lower(tg_op),
    v_entity_id,
    jsonb_build_object('source','database_trigger','table',tg_table_name,'operation',tg_op),
    tg_table_name,
    tg_op,
    v_old,
    v_new,
    v_ip,
    v_terminal
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists audit_air_freight_rate_cards on public.air_freight_rate_cards;
create trigger audit_air_freight_rate_cards
  after insert or update or delete on public.air_freight_rate_cards
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_air_freight_weight_brackets on public.air_freight_weight_brackets;
create trigger audit_air_freight_weight_brackets
  after insert or update or delete on public.air_freight_weight_brackets
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_payments on public.payments;
create trigger audit_payments
  after insert or update or delete on public.payments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_shipments on public.shipments;
create trigger audit_shipments
  after insert or update or delete on public.shipments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests
  after insert or update or delete on public.flight_manifests
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_manifest_items on public.manifest_items;
create trigger audit_manifest_items
  after insert or update or delete on public.manifest_items
  for each row execute function public.audit_workspace_row_change();

-- Add actor context around the existing user-initiated payment, cargo and
-- shipment RPCs. Automated webhook calls may correctly remain attributed
-- to the system when no staff actor exists.
create or replace function public.confirm_payment_with_audit_actor(
  p_reference text,p_amount bigint,p_actor uuid
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is not null and not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to confirm bank transfers'; end if;
  perform set_config('app.audit_actor_id',coalesce(p_actor::text,''),true);
  return public.confirm_payment(p_reference,p_amount,p_actor);
end;
$$;

create or replace function public.reject_bank_transfer_with_audit_actor(
  p_payment uuid,p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to reject bank transfers'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.reject_bank_transfer(p_payment,p_actor);
end;
$$;

create or replace function public.update_shipment_status_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_status public.rfq_status,
  p_flight_number text default null,p_recipient_name text default null,p_pod_path text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to update shipments'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.update_shipment_status(
    p_rfq,p_actor,p_status,p_flight_number,p_recipient_name,p_pod_path
  );
end;
$$;

create or replace function public.record_cargo_weight_verification_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_verified_items jsonb,p_actual_kg numeric,
  p_volumetric_kg numeric,p_chargeable_kg numeric,p_final_breakdown jsonb,p_final_total_kobo bigint
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to verify cargo'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  return public.record_cargo_weight_verification(
    p_rfq,p_actor,p_verified_items,p_actual_kg,p_volumetric_kg,
    p_chargeable_kg,p_final_breakdown,p_final_total_kobo
  );
end;
$$;

revoke execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) from public, anon, authenticated;
revoke execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) from public, anon, authenticated;
revoke execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) to service_role;
grant execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) to service_role;
grant execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) to service_role;
grant execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) to service_role;

-- Enable Supabase Realtime for the tables used by the overview. Avoid failing
-- if a project has already added one of the tables to the publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shipments'
    ) then
      alter publication supabase_realtime add table public.shipments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
    ) then
      alter publication supabase_realtime add table public.payments;
    end if;
  end if;
end;
$$;

comment on table public.flight_manifests is
  'Flight-level dispatch manifest with carrier, route, handler and payload capacity.';
comment on table public.manifest_items is
  'Verified Sáré-gbé shipments assigned to a flight manifest.';
comment on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer) is
  'Server-side air-freight quote calculation using the configured zones, carrier, active rate card, weight bracket, surcharges and VAT.';

         or (cargo.value ->> 'pcs')::numeric < 1
         or (cargo.value ->> 'pcs')::numeric > 1000
         or (cargo.value ->> 'l')::numeric <= 0
         or (cargo.value ->> 'w')::numeric <= 0
         or (cargo.value ->> 'h')::numeric <= 0
         or (cargo.value ->> 'kg')::numeric <= 0
    ) then
      raise exception 'One or more cargo entries have invalid pieces, dimensions or actual weight.';
    end if;

    select
      round(sum((cargo.value ->> 'kg')::numeric),3),
      round(sum(
        (cargo.value ->> 'pcs')::numeric
        * (cargo.value ->> 'l')::numeric
        * (cargo.value ->> 'w')::numeric
        * (cargo.value ->> 'h')::numeric
      ) / v_carrier.volumetric_divisor,3)
    into v_item_actual, v_item_volumetric
    from jsonb_array_elements(p_items) as cargo(value);

    if abs(v_item_actual - p_actual_weight_kg) > 0.001 then
      raise exception 'The actual weight does not match the total of the cargo entries.';
    end if;

    v_actual := v_item_actual;
    v_volumetric := v_item_volumetric;
  else
    v_actual := round(p_actual_weight_kg,3);
    v_volumetric := round(
      (p_length_cm * p_width_cm * p_height_cm * p_pieces) / v_carrier.volumetric_divisor,
      3
    );
  end if;

  v_chargeable := ceil(
    (greatest(v_actual, v_volumetric, v_carrier.minimum_billable_kg)
      - 0.0000000001) / v_carrier.rounding_increment_kg
  ) * v_carrier.rounding_increment_kg;
  v_chargeable := round(v_chargeable, 3);

  select * into v_bracket
  from public.air_freight_weight_brackets
  where rate_card_id = v_card.id
    and active = true
    and minimum_kg <= v_chargeable
    and (maximum_kg is null or maximum_kg >= v_chargeable)
  order by minimum_kg desc
  limit 1;

  if not found then
    raise exception 'No active weight bracket covers the calculated chargeable weight of % kg.', v_chargeable;
  end if;

  if v_bracket.pricing_model = 'fixed' then
    v_freight := v_bracket.fixed_fee_ngn;
  elsif v_bracket.pricing_model = 'base_plus_per_kg' then
    v_freight := v_bracket.base_fee_ngn + (v_bracket.rate_per_kg_ngn * v_chargeable);
  elsif v_bracket.pricing_model = 'per_kg' then
    v_freight := v_bracket.rate_per_kg_ngn * v_chargeable;
  else
    raise exception 'The selected weight bracket has an unsupported pricing method.';
  end if;

  if v_freight is null or v_freight <= 0 then
    raise exception 'The configured air-freight tariff does not produce a payable amount.';
  end if;

  v_freight := round(v_freight, 2);
  v_lines := v_lines || jsonb_build_array(jsonb_build_object(
    'code','air_freight','label','Air freight','amount_ngn',v_freight,'vat_applicable',true
  ));
  v_breakdown := v_breakdown || jsonb_build_object('Air freight',v_freight);
  v_taxable := v_taxable + v_freight;

  if coalesce(cardinality(p_selected_surcharges),0) > 0 and exists (
    select 1
    from unnest(p_selected_surcharges) selected(code)
    where not exists (
      select 1 from public.air_freight_surcharges charge
      where charge.rate_card_id = v_card.id
        and charge.code = selected.code
        and charge.active = true
        and charge.optional = true
    )
  ) then
    raise exception 'One or more selected optional services are not available on this route.';
  end if;

  for v_surcharge in
    select * from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and (optional = false or code = any(coalesce(p_selected_surcharges, array[]::text[])))
    order by optional, label
  loop
    if v_surcharge.calculation_method = 'fixed' then
      v_line_amount := v_surcharge.amount;
    elsif v_surcharge.calculation_method = 'per_kg' then
      v_line_amount := v_surcharge.amount * v_chargeable;
    elsif v_surcharge.calculation_method = 'percentage' then
      if v_surcharge.code = 'insurance' then
        if coalesce(p_declared_value_ngn,0) <= 0 then
          raise exception 'Enter the declared value of the goods to calculate insurance.';
        end if;
        v_line_amount := p_declared_value_ngn * v_surcharge.amount / 100;
      else
        v_line_amount := v_freight * v_surcharge.amount / 100;
      end if;
    else
      raise exception 'The % surcharge has an unsupported calculation method.', v_surcharge.label;
    end if;

    v_line_amount := round(v_line_amount, 2);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code',v_surcharge.code,
      'label',v_surcharge.label,
      'amount_ngn',v_line_amount,
      'vat_applicable',v_surcharge.vat_applicable
    ));
    v_breakdown := v_breakdown || jsonb_build_object(v_surcharge.label,v_line_amount);
    if v_surcharge.vat_applicable then
      v_taxable := v_taxable + v_line_amount;
    end if;
  end loop;

  v_vat := round(v_taxable * v_card.vat_rate_percent / 100, 2);
  if v_vat > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'code','vat',
      'label',format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),
      'amount_ngn',v_vat,
      'vat_applicable',false
    ));
    v_breakdown := v_breakdown || jsonb_build_object(
      format('VAT (%s%% on applicable charges)',v_card.vat_rate_percent),v_vat
    );
  end if;

  select coalesce(sum((line ->> 'amount_ngn')::numeric),0)
    into v_total
  from jsonb_array_elements(v_lines) line;

  if v_total <= 0 or round(v_total * 100) > 9000000000000000 then
    raise exception 'The calculated quotation is invalid.';
  end if;

  return jsonb_build_object(
    'rate_card_id',v_card.id,
    'carrier_id',v_carrier.id,
    'carrier_name',v_carrier.name,
    'origin_iata',upper(trim(p_origin_iata)),
    'destination_iata',upper(trim(p_destination_iata)),
    'origin_zone',v_origin_zone,
    'destination_zone',v_destination_zone,
    'actual_weight_kg',round(p_actual_weight_kg,3),
    'volumetric_weight_kg',v_volumetric,
    'chargeable_weight_kg',v_chargeable,
    'weight_bracket',jsonb_build_object(
      'id',v_bracket.id,
      'name',v_bracket.name,
      'minimum_kg',v_bracket.minimum_kg,
      'maximum_kg',v_bracket.maximum_kg,
      'pricing_model',v_bracket.pricing_model
    ),
    'vat_rate_percent',v_card.vat_rate_percent,
    'taxable_amount_ngn',round(v_taxable,2),
    'vat_ngn',v_vat,
    'total_ngn',round(v_total,2),
    'total_kobo',round(v_total * 100)::bigint,
    'breakdown',v_breakdown,
    'lines',v_lines
  );
end;
$$;

revoke execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  from public, anon, authenticated;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Flight manifests and shipment assignment
-- ---------------------------------------------------------------------------

create table if not exists public.flight_manifests (
  id uuid primary key default gen_random_uuid(),
  flight_number text not null check (length(trim(flight_number)) between 2 and 40),
  carrier_id uuid not null references public.air_freight_carriers(id),
  origin_iata text not null references public.air_freight_hubs(hub_code),
  destination_iata text not null references public.air_freight_hubs(hub_code),
  departure_at timestamptz not null,
  ground_handler text not null check (length(trim(ground_handler)) between 2 and 100),
  payload_capacity_kg numeric(12,3) not null check (payload_capacity_kg > 0),
  status text not null default 'planned'
    check (status in ('planned','boarding','dispatched','cancelled')),
  created_by uuid references public.profiles(id),
  dispatched_by uuid references public.profiles(id),
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_iata <> destination_iata)
);

create table if not exists public.manifest_items (
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  rfq_id uuid not null unique references public.rfqs(id),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (manifest_id, rfq_id)
);

alter table public.shipments
  add column if not exists manifest_id uuid references public.flight_manifests(id);
create index if not exists shipments_manifest_id_idx on public.shipments(manifest_id);

create index if not exists flight_manifests_departure_idx
  on public.flight_manifests(status, departure_at);
create index if not exists manifest_items_rfq_idx
  on public.manifest_items(rfq_id);

alter table public.flight_manifests enable row level security;
alter table public.manifest_items enable row level security;
revoke all on public.flight_manifests, public.manifest_items from anon, authenticated;
grant select on public.flight_manifests, public.manifest_items to authenticated;
grant all on public.flight_manifests, public.manifest_items to service_role;

drop policy if exists operations_read_flight_manifests on public.flight_manifests;
create policy operations_read_flight_manifests on public.flight_manifests
  for select to authenticated using (public.has_role('ops_agent','admin'));

drop policy if exists operations_read_manifest_items on public.manifest_items;
create policy operations_read_manifest_items on public.manifest_items
  for select to authenticated using (public.has_role('ops_agent','admin'));

create or replace function public.create_flight_manifest(
  p_actor uuid,
  p_flight_number text,
  p_carrier_id uuid,
  p_origin_iata text,
  p_destination_iata text,
  p_departure_at timestamptz,
  p_ground_handler text,
  p_payload_capacity_kg numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to create flight manifests';
  end if;
  if p_departure_at is null or p_departure_at <= now()
     or p_payload_capacity_kg is null or p_payload_capacity_kg <= 0
     or nullif(trim(p_flight_number),'') is null
     or nullif(trim(p_ground_handler),'') is null then
    raise exception 'Enter valid flight details, departure time, handler and payload capacity.';
  end if;
  if not exists (select 1 from public.air_freight_carriers where id = p_carrier_id and active) then
    raise exception 'Select an active carrier.';
  end if;
  if p_origin_iata = p_destination_iata
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_origin_iata)
     or not exists (select 1 from public.air_freight_hubs where hub_code = p_destination_iata) then
    raise exception 'Choose valid origin and destination airport hubs.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.flight_manifests (
    flight_number,carrier_id,origin_iata,destination_iata,departure_at,
    ground_handler,payload_capacity_kg,created_by
  ) values (
    upper(trim(p_flight_number)),p_carrier_id,upper(trim(p_origin_iata)),
    upper(trim(p_destination_iata)),p_departure_at,trim(p_ground_handler),
    p_payload_capacity_kg,p_actor
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.assign_shipment_to_manifest(p_actor uuid,p_rfq uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_manifest public.flight_manifests;
  v_awb text;
  v_verified_weight numeric;
  v_loaded numeric;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to assign shipments to manifests';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight is not accepting cargo.';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq for update;
  if not found or v_rfq.status <> 'RECEIVED_TERMINAL'
     or v_rfq.requires_weight_verification is not true
     or v_rfq.cargo_verification_status <> 'completed' then
    raise exception 'Only cargo that has completed terminal verification can be assigned.';
  end if;

  if v_rfq.origin <> v_manifest.origin_iata or v_rfq.destination <> v_manifest.destination_iata then
    raise exception 'This shipment route does not match the selected flight.';
  end if;

  select awb into v_awb from public.shipments where rfq_id = p_rfq;
  if v_awb is null then
    raise exception 'The shipment does not have an airway bill yet.';
  end if;

  select verified_actual_kg into v_verified_weight
  from public.weight_adjustments where rfq_id = p_rfq and status = 'settled';
  if v_verified_weight is null then
    raise exception 'The cargo verification and payment adjustment must be settled first.';
  end if;

  select coalesce(sum(adjustment.verified_actual_kg),0)
    into v_loaded
  from public.manifest_items item
  join public.weight_adjustments adjustment on adjustment.rfq_id = item.rfq_id
  where item.manifest_id = p_manifest and adjustment.status = 'settled';

  if v_loaded + v_verified_weight > v_manifest.payload_capacity_kg then
    raise exception 'Assigning this shipment would exceed the flight payload capacity.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  insert into public.manifest_items(manifest_id,rfq_id,assigned_by)
  values (p_manifest,p_rfq,p_actor);

  update public.shipments set manifest_id = p_manifest where rfq_id = p_rfq;

  update public.rfqs set status = 'SCREENED_MANIFESTED' where id = p_rfq;
  insert into public.shipment_milestones(rfq_id,status)
  values (p_rfq,'SCREENED_MANIFESTED');

  if v_loaded + v_verified_weight >= v_manifest.payload_capacity_kg then
    update public.flight_manifests set status = 'boarding', updated_at = now()
    where id = p_manifest;
  end if;
end;
$$;

create or replace function public.dispatch_flight_manifest(p_actor uuid,p_manifest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manifest public.flight_manifests;
  v_item record;
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then
    raise exception 'not authorised to dispatch flights';
  end if;

  select * into v_manifest from public.flight_manifests
  where id = p_manifest for update;
  if not found or v_manifest.status not in ('planned','boarding') then
    raise exception 'This flight cannot be dispatched.';
  end if;
  if not exists (select 1 from public.manifest_items where manifest_id = p_manifest) then
    raise exception 'Add at least one verified shipment to this manifest before dispatch.';
  end if;
  if exists (
    select 1 from public.manifest_items item
    join public.rfqs request on request.id = item.rfq_id
    where item.manifest_id = p_manifest and request.status <> 'SCREENED_MANIFESTED'
  ) then
    raise exception 'Every shipment on this flight must be ready for dispatch.';
  end if;

  perform set_config('app.audit_actor_id', p_actor::text, true);
  for v_item in
    select item.rfq_id from public.manifest_items item
    where item.manifest_id = p_manifest
  loop
    update public.shipments set flight_number = v_manifest.flight_number
    where rfq_id = v_item.rfq_id;

    update public.rfqs set status = 'DEPARTED_ORIGIN'
    where id = v_item.rfq_id;

    insert into public.shipment_milestones(rfq_id,status)
    values (v_item.rfq_id,'DEPARTED_ORIGIN');
  end loop;

  update public.flight_manifests
  set status = 'dispatched', dispatched_by = p_actor,
      dispatched_at = now(), updated_at = now()
  where id = p_manifest;
end;
$$;

revoke execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) from public, anon, authenticated;
revoke execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) from public, anon, authenticated;
revoke execute on function public.dispatch_flight_manifest(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_flight_manifest(uuid,text,uuid,text,text,timestamptz,text,numeric) to service_role;
grant execute on function public.assign_shipment_to_manifest(uuid,uuid,uuid) to service_role;
grant execute on function public.dispatch_flight_manifest(uuid,uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Operations KPI and route summary views
-- ---------------------------------------------------------------------------

create or replace view public.dashboard_kpis_today
with (security_invoker = false)
as
select
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and status in (
        'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
        'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY'
      )
  ) as active_shipments,
  (
    select count(*)::bigint
    from public.rfqs
    where archived_at is null
      and requires_weight_verification = true
      and cargo_verification_status = 'awaiting_intake'
  ) as pending_cargo_verification,
  (
    select count(*)::bigint
    from public.payments
    where method = 'bank_transfer' and status = 'pending'
  ) as unreconciled_transfers,
  (
    select coalesce(sum(amount_kobo),0)::numeric / 100
    from public.payments
    where status = 'confirmed'
      and payment_purpose in ('initial','weight_adjustment')
      and created_at >= ((date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos')
      and created_at < (((date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day')) at time zone 'Africa/Lagos')
  ) as air_freight_revenue_ngn;

grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_daily
with (security_invoker = false)
as
select
  date_trunc('day', request.created_at at time zone 'Africa/Lagos')::date as service_day,
  request.origin as origin_iata,
  request.destination as destination_iata,
  count(distinct request.id)::bigint as shipment_count,
  coalesce(sum(case when payment.status = 'confirmed' then payment.amount_kobo else 0 end),0)::numeric / 100 as revenue_ngn
from public.rfqs request
left join public.payments payment
  on payment.rfq_id = request.id
 and payment.payment_purpose = 'initial'
where request.archived_at is null
  and request.status in (
    'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
    'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
  )
  and public.has_role('pricing_desk','ops_agent','finance','admin')
group by 1,2,3;

grant select on public.dashboard_route_daily to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Immutable row-level audit trail with old/new JSONB snapshots
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  add column if not exists entity_table text,
  add column if not exists operation text,
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists terminal_ip text,
  add column if not exists terminal_tag text;

create or replace function public.audit_workspace_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_headers jsonb := '{}'::jsonb;
  v_actor uuid;
  v_entity_id uuid;
  v_ip text;
  v_terminal text;
begin
  if tg_op in ('UPDATE','DELETE') then
    v_old := to_jsonb(old);
    if tg_table_name = 'payments' then
      v_old := v_old - 'authorization_url';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    v_new := to_jsonb(new);
    if tg_table_name = 'payments' then
      v_new := v_new - 'authorization_url';
    end if;
  end if;

  v_row := coalesce(v_new,v_old);
  v_entity_id := coalesce(nullif(v_row ->> 'id','')::uuid, nullif(v_row ->> 'rfq_id','')::uuid);
  v_actor := coalesce(auth.uid(), nullif(current_setting('app.audit_actor_id',true),'')::uuid);

  begin
    v_headers := coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_ip := nullif(split_part(coalesce(v_headers ->> 'x-forwarded-for',v_headers ->> 'x-real-ip',''),',',1),'');
  v_terminal := nullif(coalesce(v_headers ->> 'x-terminal-tag',v_headers ->> 'x-client-info'),'');
  if v_entity_id is null then
    raise exception 'Cannot audit a row change without an entity identifier on table %.',tg_table_name;
  end if;

  insert into public.audit_logs (
    actor_id,action,entity_id,metadata,entity_table,operation,
    old_data,new_data,terminal_ip,terminal_tag
  ) values (
    v_actor,
    lower(tg_table_name) || '.' || lower(tg_op),
    v_entity_id,
    jsonb_build_object('source','database_trigger','table',tg_table_name,'operation',tg_op),
    tg_table_name,
    tg_op,
    v_old,
    v_new,
    v_ip,
    v_terminal
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists audit_air_freight_rate_cards on public.air_freight_rate_cards;
create trigger audit_air_freight_rate_cards
  after insert or update or delete on public.air_freight_rate_cards
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_air_freight_weight_brackets on public.air_freight_weight_brackets;
create trigger audit_air_freight_weight_brackets
  after insert or update or delete on public.air_freight_weight_brackets
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_payments on public.payments;
create trigger audit_payments
  after insert or update or delete on public.payments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_shipments on public.shipments;
create trigger audit_shipments
  after insert or update or delete on public.shipments
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests
  after insert or update or delete on public.flight_manifests
  for each row execute function public.audit_workspace_row_change();

drop trigger if exists audit_manifest_items on public.manifest_items;
create trigger audit_manifest_items
  after insert or update or delete on public.manifest_items
  for each row execute function public.audit_workspace_row_change();

-- Add actor context around the existing user-initiated payment, cargo and
-- shipment RPCs. Automated webhook calls may correctly remain attributed
-- to the system when no staff actor exists.
create or replace function public.confirm_payment_with_audit_actor(
  p_reference text,p_amount bigint,p_actor uuid
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is not null and not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to confirm bank transfers'; end if;
  perform set_config('app.audit_actor_id',coalesce(p_actor::text,''),true);
  return public.confirm_payment(p_reference,p_amount,p_actor);
end;
$$;

create or replace function public.reject_bank_transfer_with_audit_actor(
  p_payment uuid,p_actor uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('finance','admin')
  ) then raise exception 'not authorised to reject bank transfers'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.reject_bank_transfer(p_payment,p_actor);
end;
$$;

create or replace function public.update_shipment_status_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_status public.rfq_status,
  p_flight_number text default null,p_recipient_name text default null,p_pod_path text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to update shipments'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  perform public.update_shipment_status(
    p_rfq,p_actor,p_status,p_flight_number,p_recipient_name,p_pod_path
  );
end;
$$;

create or replace function public.record_cargo_weight_verification_with_audit_actor(
  p_rfq uuid,p_actor uuid,p_verified_items jsonb,p_actual_kg numeric,
  p_volumetric_kg numeric,p_chargeable_kg numeric,p_final_breakdown jsonb,p_final_total_kobo bigint
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role in ('ops_agent','admin')
  ) then raise exception 'not authorised to verify cargo'; end if;
  perform set_config('app.audit_actor_id',p_actor::text,true);
  return public.record_cargo_weight_verification(
    p_rfq,p_actor,p_verified_items,p_actual_kg,p_volumetric_kg,
    p_chargeable_kg,p_final_breakdown,p_final_total_kobo
  );
end;
$$;

revoke execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) from public, anon, authenticated;
revoke execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) from public, anon, authenticated;
revoke execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.confirm_payment_with_audit_actor(text,bigint,uuid) to service_role;
grant execute on function public.reject_bank_transfer_with_audit_actor(uuid,uuid) to service_role;
grant execute on function public.update_shipment_status_with_audit_actor(uuid,uuid,public.rfq_status,text,text,text) to service_role;
grant execute on function public.record_cargo_weight_verification_with_audit_actor(uuid,uuid,jsonb,numeric,numeric,numeric,jsonb,bigint) to service_role;

-- Enable Supabase Realtime for the tables used by the overview. Avoid failing
-- if a project has already added one of the tables to the publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shipments'
    ) then
      alter publication supabase_realtime add table public.shipments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
    ) then
      alter publication supabase_realtime add table public.payments;
    end if;
  end if;
end;
$$;

comment on table public.flight_manifests is
  'Flight-level dispatch manifest with carrier, route, handler and payload capacity.';
comment on table public.manifest_items is
  'Verified Sáré-gbé shipments assigned to a flight manifest.';
comment on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,text[],numeric,integer) is
  'Server-side air-freight quote calculation using the configured zones, carrier, active rate card, weight bracket, surcharges and VAT.';
