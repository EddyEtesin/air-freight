-- Configurable air-freight tariffs and server-generated instant quotations.
-- Apply after 007_archive_role_guard.sql.

create table public.air_freight_zones (
  code text primary key check (code ~ '^[A-Z0-9_-]{2,20}$'),
  name text not null check (length(trim(name)) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.air_freight_hubs (
  hub_code text primary key check (hub_code in ('LOS','ABV','PHC','KAN','ENU','QUO','QOW','KAD')),
  zone_code text not null references public.air_freight_zones(code),
  created_at timestamptz not null default now()
);

create table public.air_freight_carriers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{2,20}$'),
  name text not null check (length(trim(name)) between 2 and 100),
  volumetric_divisor integer not null check (volumetric_divisor in (5000, 6000)),
  minimum_billable_kg numeric(10,3) not null default 0.5 check (minimum_billable_kg > 0),
  rounding_increment_kg numeric(10,3) not null default 0.5 check (rounding_increment_kg > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.air_freight_rate_cards (
  id uuid primary key default gen_random_uuid(),
  origin_zone_code text not null references public.air_freight_zones(code),
  destination_zone_code text not null references public.air_freight_zones(code),
  carrier_id uuid not null references public.air_freight_carriers(id),
  currency text not null default 'NGN' check (currency = 'NGN'),
  vat_rate_percent numeric(6,3) not null default 7.5 check (vat_rate_percent between 0 and 100),
  quote_valid_hours integer not null default 24 check (quote_valid_hours between 1 and 168),
  is_default boolean not null default true,
  active boolean not null default false,
  effective_from date not null default current_date,
  effective_to date,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  unique (origin_zone_code, destination_zone_code, carrier_id, effective_from)
);

create unique index air_freight_one_default_rate_card
  on public.air_freight_rate_cards(origin_zone_code, destination_zone_code)
  where active and is_default;

create table public.air_freight_weight_brackets (
  id uuid primary key default gen_random_uuid(),
  rate_card_id uuid not null references public.air_freight_rate_cards(id) on delete cascade,
  minimum_kg numeric(10,3) not null check (minimum_kg >= 0),
  maximum_kg numeric(10,3),
  pricing_model text not null check (pricing_model in ('fixed','base_plus_per_kg','per_kg')),
  fixed_fee_ngn numeric(14,2),
  base_fee_ngn numeric(14,2),
  rate_per_kg_ngn numeric(14,2),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (maximum_kg is null or maximum_kg >= minimum_kg),
  check (
    (pricing_model = 'fixed' and fixed_fee_ngn is not null and fixed_fee_ngn >= 0)
    or
    (pricing_model = 'base_plus_per_kg' and base_fee_ngn is not null and base_fee_ngn >= 0 and rate_per_kg_ngn is not null and rate_per_kg_ngn >= 0)
    or
    (pricing_model = 'per_kg' and rate_per_kg_ngn is not null and rate_per_kg_ngn >= 0)
  )
);

create index air_freight_weight_brackets_lookup_idx
  on public.air_freight_weight_brackets(rate_card_id, minimum_kg)
  where active;

create table public.air_freight_surcharges (
  id uuid primary key default gen_random_uuid(),
  rate_card_id uuid not null references public.air_freight_rate_cards(id) on delete cascade,
  code text not null check (code in ('documentation','handling','pickup','delivery','insurance','fragile','perishable','lithium_battery','other')),
  label text not null check (length(trim(label)) between 2 and 100),
  calculation_method text not null check (calculation_method in ('fixed','per_kg','percentage')),
  amount numeric(14,4) not null check (amount >= 0),
  optional boolean not null default false,
  vat_applicable boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(rate_card_id, code)
);

alter table public.rfqs
  add column if not exists pricing_rate_card_id uuid references public.air_freight_rate_cards(id),
  add column if not exists pricing_snapshot jsonb,
  add column if not exists estimated_actual_kg numeric(10,3),
  add column if not exists estimated_volumetric_kg numeric(10,3),
  add column if not exists weight_adjustment_policy_accepted_at timestamptz,
  add column if not exists weight_adjustment_policy_version text;

alter table public.air_freight_zones enable row level security;
alter table public.air_freight_hubs enable row level security;
alter table public.air_freight_carriers enable row level security;
alter table public.air_freight_rate_cards enable row level security;
alter table public.air_freight_weight_brackets enable row level security;
alter table public.air_freight_surcharges enable row level security;

revoke all on public.air_freight_zones, public.air_freight_hubs,
  public.air_freight_carriers, public.air_freight_rate_cards,
  public.air_freight_weight_brackets, public.air_freight_surcharges
  from anon, authenticated;
grant select on public.air_freight_zones, public.air_freight_hubs,
  public.air_freight_carriers, public.air_freight_rate_cards,
  public.air_freight_weight_brackets, public.air_freight_surcharges
  to authenticated;
grant all on public.air_freight_zones, public.air_freight_hubs,
  public.air_freight_carriers, public.air_freight_rate_cards,
  public.air_freight_weight_brackets, public.air_freight_surcharges
  to service_role;

create policy tariff_admin_read_zones on public.air_freight_zones
  for select to authenticated
  using (public.has_role('pricing_desk','admin'));
create policy tariff_admin_read_hubs on public.air_freight_hubs
  for select to authenticated
  using (public.has_role('pricing_desk','admin'));
create policy tariff_admin_read_carriers on public.air_freight_carriers
  for select to authenticated
  using (public.has_role('pricing_desk','admin'));
create policy tariff_admin_read_rate_cards on public.air_freight_rate_cards
  for select to authenticated
  using (public.has_role('pricing_desk','admin'));
create policy tariff_admin_read_brackets on public.air_freight_weight_brackets
  for select to authenticated
  using (public.has_role('pricing_desk','admin'));
create policy tariff_admin_read_surcharges on public.air_freight_surcharges
  for select to authenticated
  using (public.has_role('pricing_desk','admin'));

create function public.create_instant_air_freight_quote(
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
  if p_chargeable_kg <= 0 or p_actual_kg < 0 or p_volumetric_kg < 0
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
    weight_adjustment_policy_accepted_at, weight_adjustment_policy_version
  ) values (
    p_shipper, p_email, p_phone, p_origin, p_destination, p_details,
    p_chargeable_kg, p_rate_card_id, p_pricing_snapshot,
    p_actual_kg, p_volumetric_kg, now(), p_policy_version
  ) returning id into v_rfq;

  insert into public.quotes (rfq_id, breakdown, total_kobo, valid_until)
  values (
    v_rfq,
    p_pricing_snapshot -> 'breakdown',
    p_total_kobo,
    now() + make_interval(hours => p_valid_hours)
  ) returning id into v_quote;

  update public.rfqs set status = 'QUOTED' where id = v_rfq;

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

comment on table public.air_freight_rate_cards is
  'Configurable NGN air-freight tariffs by origin and destination zone pair.';
comment on table public.air_freight_weight_brackets is
  'Tiered chargeable-weight pricing rules for each air-freight rate card.';
comment on table public.air_freight_surcharges is
  'Configurable per-rate-card surcharges, services and tax flags.';
comment on column public.air_freight_carriers.volumetric_divisor is
  'Carrier-specific volumetric divisor, normally 5000 or 6000.';
