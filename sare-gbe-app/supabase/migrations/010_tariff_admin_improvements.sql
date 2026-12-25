-- Improve tariff administration: named weight brackets, safe zone removal,
-- and atomic rate-card activation with default-rate replacement.

alter table public.air_freight_weight_brackets
  add column if not exists name text not null default 'Weight tier'
  check (length(trim(name)) between 2 and 80);

comment on column public.air_freight_weight_brackets.name is
  'Staff-defined weight tier name such as Mini, Standard, Medium or Bulk Cargo.';

create or replace function public.activate_air_freight_rate_card(p_rate_card uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card public.air_freight_rate_cards;
  v_origin_zone_code text;
  v_destination_zone_code text;
begin
  select origin_zone_code, destination_zone_code
    into v_origin_zone_code, v_destination_zone_code
  from public.air_freight_rate_cards
  where id = p_rate_card;

  if not found then
    raise exception 'Rate card not found.';
  end if;

  -- Acquire the route lock before locking the individual card row. This
  -- avoids deadlocks when two different cards for the same route are activated.
  perform pg_advisory_xact_lock(
    hashtextextended(v_origin_zone_code || ':' || v_destination_zone_code, 0)
  );

  select * into v_card
  from public.air_freight_rate_cards
  where id = p_rate_card
  for update;

  if not found then
    raise exception 'Rate card not found.';
  end if;

  if v_card.effective_from > current_date
     or (v_card.effective_to is not null and v_card.effective_to < current_date) then
    raise exception 'This rate card is outside its effective dates.';
  end if;

  if not exists (
    select 1 from public.air_freight_zones
    where code = v_card.origin_zone_code and active = true
  ) or not exists (
    select 1 from public.air_freight_zones
    where code = v_card.destination_zone_code and active = true
  ) then
    raise exception 'Activate both the origin and destination zones first.';
  end if;

  if not exists (
    select 1 from public.air_freight_carriers
    where id = v_card.carrier_id and active = true
  ) then
    raise exception 'Activate the carrier before activating this rate card.';
  end if;

  if not exists (
    select 1 from public.air_freight_hubs
    where zone_code = v_card.origin_zone_code
  ) then
    raise exception 'Assign at least one airport hub to the origin zone.';
  end if;

  if not exists (
    select 1 from public.air_freight_hubs
    where zone_code = v_card.destination_zone_code
  ) then
    raise exception 'Assign at least one airport hub to the destination zone.';
  end if;

  if not exists (
    select 1 from public.air_freight_weight_brackets
    where rate_card_id = v_card.id and active = true
  ) then
    raise exception 'Add at least one active weight bracket before activating this rate card.';
  end if;

  if exists (
    select 1
    from public.air_freight_weight_brackets a
    join public.air_freight_weight_brackets b
      on a.rate_card_id = b.rate_card_id and a.id < b.id
    where a.rate_card_id = v_card.id
      and a.active = true
      and b.active = true
      and a.minimum_kg <= coalesce(b.maximum_kg, 999999999)
      and b.minimum_kg <= coalesce(a.maximum_kg, 999999999)
  ) then
    raise exception 'Two active weight brackets overlap. Adjust their weight limits before activation.';
  end if;

  if not exists (
    select 1 from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and optional = false
      and code = 'documentation'
  ) then
    raise exception 'Add an active required Documentation charge before activation.';
  end if;

  if not exists (
    select 1 from public.air_freight_surcharges
    where rate_card_id = v_card.id
      and active = true
      and optional = false
      and code = 'handling'
  ) then
    raise exception 'Add an active required Airport handling charge before activation.';
  end if;

  -- There can be only one active default card for a route. Activating a
  -- replacement automatically retires the previous default card.
  if v_card.is_default then
    update public.air_freight_rate_cards
    set active = false
    where origin_zone_code = v_card.origin_zone_code
      and destination_zone_code = v_card.destination_zone_code
      and active = true
      and is_default = true
      and id <> v_card.id;
  end if;

  update public.air_freight_rate_cards
  set active = true
  where id = v_card.id;
end;
$$;

revoke execute on function public.activate_air_freight_rate_card(uuid)
  from public, anon, authenticated;
grant execute on function public.activate_air_freight_rate_card(uuid)
  to service_role;

create or replace function public.set_air_freight_zone_active(
  p_zone_code text,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_active is null then
    raise exception 'Choose whether to activate or deactivate the zone.';
  end if;

  if not exists (
    select 1 from public.air_freight_zones
    where code = p_zone_code
  ) then
    raise exception 'Pricing zone not found.';
  end if;

  if p_active = false then
    -- Disable affected route cards at the same time so no new quote can use
    -- an inactive zone. Existing quote snapshots remain unchanged.
    update public.air_freight_rate_cards
    set active = false
    where origin_zone_code = p_zone_code
       or destination_zone_code = p_zone_code;
  end if;

  update public.air_freight_zones
  set active = p_active
  where code = p_zone_code;
end;
$$;

revoke execute on function public.set_air_freight_zone_active(text,boolean)
  from public, anon, authenticated;
grant execute on function public.set_air_freight_zone_active(text,boolean)
  to service_role;

create or replace function public.delete_air_freight_zone(p_zone_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.air_freight_zones
    where code = p_zone_code
  ) then
    raise exception 'Pricing zone not found.';
  end if;

  if exists (
    select 1 from public.air_freight_hubs
    where zone_code = p_zone_code
  ) then
    raise exception 'This zone still has airport hubs assigned. Move or remove those assignments before deleting it.';
  end if;

  if exists (
    select 1
    from public.air_freight_rate_cards card
    join public.rfqs rfq on rfq.pricing_rate_card_id = card.id
    where card.origin_zone_code = p_zone_code
       or card.destination_zone_code = p_zone_code
  ) then
    raise exception 'This zone is linked to quotations that must be retained. Deactivate it instead of deleting it.';
  end if;

  -- Unused route cards and their brackets/surcharges can be removed safely.
  -- Cards referenced by customer quotations are retained by the check above.
  delete from public.air_freight_rate_cards
  where origin_zone_code = p_zone_code
     or destination_zone_code = p_zone_code;

  delete from public.air_freight_zones
  where code = p_zone_code;
end;
$$;

revoke execute on function public.delete_air_freight_zone(text)
  from public, anon, authenticated;
grant execute on function public.delete_air_freight_zone(text)
  to service_role;
