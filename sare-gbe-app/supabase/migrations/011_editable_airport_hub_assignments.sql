-- Make airport hub-to-zone assignments easy to move or remove.
-- When a zone loses its last assigned hub, deactivate its route cards so
-- the customer quotation flow cannot keep using a route without an airport.

create or replace function public.assign_air_freight_hub_to_zone(
  p_hub_code text,
  p_zone_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous_zone text;
begin
  if p_hub_code is null or p_hub_code not in ('LOS','ABV','PHC','KAN','ENU','QUO','QOW','KAD') then
    raise exception 'Choose a valid airport hub.';
  end if;

  if p_zone_code is null or not exists (
    select 1 from public.air_freight_zones
    where code = p_zone_code and active = true
  ) then
    raise exception 'Choose an active pricing zone.';
  end if;

  select zone_code
    into v_previous_zone
  from public.air_freight_hubs
  where hub_code = p_hub_code;

  insert into public.air_freight_hubs (hub_code, zone_code)
  values (p_hub_code, p_zone_code)
  on conflict (hub_code)
  do update set zone_code = excluded.zone_code;

  if v_previous_zone is not null
     and v_previous_zone <> p_zone_code
     and not exists (
       select 1 from public.air_freight_hubs
       where zone_code = v_previous_zone
     ) then
    update public.air_freight_rate_cards
    set active = false
    where origin_zone_code = v_previous_zone
       or destination_zone_code = v_previous_zone;
  end if;
end;
$$;

create or replace function public.unassign_air_freight_hub(
  p_hub_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_zone_code text;
begin
  if p_hub_code is null or p_hub_code not in ('LOS','ABV','PHC','KAN','ENU','QUO','QOW','KAD') then
    raise exception 'Choose a valid airport hub.';
  end if;

  select zone_code
    into v_zone_code
  from public.air_freight_hubs
  where hub_code = p_hub_code;

  if not found then
    raise exception 'This airport hub is already unassigned.';
  end if;

  delete from public.air_freight_hubs
  where hub_code = p_hub_code;

  if not exists (
    select 1 from public.air_freight_hubs
    where zone_code = v_zone_code
  ) then
    update public.air_freight_rate_cards
    set active = false
    where origin_zone_code = v_zone_code
       or destination_zone_code = v_zone_code;
  end if;
end;
$$;

revoke execute on function public.assign_air_freight_hub_to_zone(text,text)
  from public, anon, authenticated;
grant execute on function public.assign_air_freight_hub_to_zone(text,text)
  to service_role;

revoke execute on function public.unassign_air_freight_hub(text)
  from public, anon, authenticated;
grant execute on function public.unassign_air_freight_hub(text)
  to service_role;
