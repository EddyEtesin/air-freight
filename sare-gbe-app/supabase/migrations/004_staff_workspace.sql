-- 004_staff_workspace.sql
-- Additive operations workspace schema. Keeps the original RFQ/customer flow intact.
begin;

create extension if not exists pgcrypto;

do $$ begin
  create type public.transfer_status as enum ('pending_review','matched','flagged','rejected');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.rate_method as enum ('flat_fee','base_plus_per_kg','straight_per_kg');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.shipment_ops_status as enum ('awaiting_verification','verified','manifested','in_transit','arrived','delivered','held');
exception when duplicate_object then null; end $$;

create table if not exists public.pricing_zones (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.airport_hubs (
  id uuid primary key default gen_random_uuid(),
  iata_code text not null unique check (iata_code ~ '^[A-Z]{3}$'),
  name text not null,
  city text not null,
  state text,
  zone_id uuid not null references public.pricing_zones(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.carriers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  carrier_type text not null default 'airline' check (carrier_type in ('airline','courier')),
  volumetric_divisor numeric(10,2) not null default 6000 check (volumetric_divisor > 0),
  rounding_increment_kg numeric(10,3) not null default 1 check (rounding_increment_kg > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rate_cards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin_zone_id uuid not null references public.pricing_zones(id),
  destination_zone_id uuid not null references public.pricing_zones(id),
  carrier_id uuid not null references public.carriers(id),
  currency text not null default 'NGN' check (currency = 'NGN'),
  vat_rate numeric(6,5) not null default 0.075 check (vat_rate >= 0 and vat_rate <= 1),
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_zone_id <> destination_zone_id),
  check (effective_to is null or effective_to > effective_from)
);

create table if not exists public.weight_brackets (
  id uuid primary key default gen_random_uuid(),
  rate_card_id uuid not null references public.rate_cards(id) on delete cascade,
  min_weight_kg numeric(10,3) not null default 0 check (min_weight_kg >= 0),
  max_weight_kg numeric(10,3),
  pricing_method public.rate_method not null,
  flat_fee numeric(14,2) not null default 0 check (flat_fee >= 0),
  base_fee numeric(14,2) not null default 0 check (base_fee >= 0),
  per_kg_fee numeric(14,2) not null default 0 check (per_kg_fee >= 0),
  created_at timestamptz not null default now(),
  check (max_weight_kg is null or max_weight_kg > min_weight_kg)
);
create index if not exists weight_brackets_lookup on public.weight_brackets(rate_card_id,min_weight_kg,max_weight_kg);

create table if not exists public.surcharges (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  amount_ngn numeric(14,2) not null default 0 check (amount_ngn >= 0),
  is_percentage boolean not null default false,
  percentage numeric(7,4) not null default 0 check (percentage >= 0),
  is_required boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((is_percentage and amount_ngn = 0) or (not is_percentage and percentage = 0))
);

create table if not exists public.rate_card_surcharges (
  rate_card_id uuid not null references public.rate_cards(id) on delete cascade,
  surcharge_id uuid not null references public.surcharges(id),
  primary key (rate_card_id,surcharge_id)
);

-- Operational shipments are distinct from the original one-row-per-RFQ AWB record.
-- rfq_id is optional to allow staff-created/manual cargo records.
create table if not exists public.shipment_operations (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid unique references public.rfqs(id),
  awb text not null unique,
  origin_iata text not null references public.airport_hubs(iata_code),
  destination_iata text not null references public.airport_hubs(iata_code),
  carrier_id uuid references public.carriers(id),
  declared_weight_kg numeric(12,3) not null check (declared_weight_kg > 0),
  declared_length_cm numeric(12,2),
  declared_width_cm numeric(12,2),
  declared_height_cm numeric(12,2),
  declared_chargeable_weight_kg numeric(12,3) not null check (declared_chargeable_weight_kg > 0),
  verified_weight_kg numeric(12,3),
  verified_length_cm numeric(12,2),
  verified_width_cm numeric(12,2),
  verified_height_cm numeric(12,2),
  verified_chargeable_weight_kg numeric(12,3),
  cargo_status public.shipment_ops_status not null default 'awaiting_verification',
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','pending','paid','refunded')),
  adjustment_amount_ngn numeric(14,2) not null default 0,
  manifest_id uuid,
  created_by uuid references auth.users(id),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bank_transfers (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid references public.shipment_operations(id),
  rfq_id uuid references public.rfqs(id),
  transfer_ref text not null unique,
  waybill_id text,
  amount_ngn numeric(14,2) not null check (amount_ngn > 0),
  receipt_path text not null,
  status public.transfer_status not null default 'pending_review',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (shipment_id is not null or rfq_id is not null)
);

create table if not exists public.flight_manifests (
  id uuid primary key default gen_random_uuid(),
  manifest_number text not null unique,
  carrier_id uuid not null references public.carriers(id),
  flight_number text not null,
  origin_iata text not null references public.airport_hubs(iata_code),
  destination_iata text not null references public.airport_hubs(iata_code),
  departure_at timestamptz not null,
  ground_handler text,
  payload_capacity_kg numeric(12,3) not null check (payload_capacity_kg > 0),
  status text not null default 'scheduled' check (status in ('scheduled','boarding','dispatched','arrived','cancelled')),
  dispatched_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.shipment_operations
  drop constraint if exists shipment_operations_manifest_id_fkey;
alter table public.shipment_operations
  add constraint shipment_operations_manifest_id_fkey
  foreign key (manifest_id) references public.flight_manifests(id);

create table if not exists public.manifest_items (
  id uuid primary key default gen_random_uuid(),
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  shipment_id uuid not null unique references public.shipment_operations(id),
  assigned_by uuid references auth.users(id),
  assigned_at timestamptz not null default now()
);

create table if not exists public.legacy_requests (
  id uuid primary key default gen_random_uuid(),
  request_ref text not null unique,
  customer_name text not null,
  contact_email text,
  contact_phone text,
  origin_iata text not null references public.airport_hubs(iata_code),
  destination_iata text not null references public.airport_hubs(iata_code),
  cargo_description text,
  weight_kg numeric(12,3) not null check (weight_kg > 0),
  dimensions jsonb not null default '{}',
  quoted_amount_ngn numeric(14,2),
  status text not null default 'needs_quote' check (status in ('needs_quote','quoted','converted')),
  converted_shipment_id uuid references public.shipment_operations(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.audit_logs
  add column if not exists table_name text,
  add column if not exists record_id text,
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists actor_email text,
  add column if not exists terminal_tag text,
  add column if not exists terminal_ip inet;

-- Keep audit rows append-only. The trigger is SECURITY DEFINER so it can write
-- to the immutable log even when the acting staff role has no direct insert grant.
create or replace function public.capture_row_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_id text;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_id := coalesce(v_new->>'id', v_new->>'awb', v_new->>'manifest_number');
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_id := coalesce(v_new->>'id', v_new->>'awb', v_old->>'id');
  else
    v_old := to_jsonb(old);
    v_id := coalesce(v_old->>'id', v_old->>'awb', v_old->>'manifest_number');
  end if;

  insert into public.audit_logs(
    actor_id, action, entity_id, metadata, table_name, record_id,
    old_data, new_data, actor_email, terminal_tag, terminal_ip, created_at
  )
  values (
    auth.uid(),
    lower(tg_op),
    coalesce(nullif(v_id,'' )::uuid, gen_random_uuid()),
    jsonb_build_object('table',tg_table_name,'operation',tg_op),
    tg_table_name,
    v_id,
    v_old,
    v_new,
    auth.jwt()->>'email',
    current_setting('request.headers', true)::jsonb->>'x-terminal-tag',
    nullif(current_setting('request.headers', true)::jsonb->>'x-forwarded-for','')::inet,
    now()
  );
  return coalesce(new,old);
end $$;

drop trigger if exists audit_rate_cards on public.rate_cards;
create trigger audit_rate_cards after insert or update or delete on public.rate_cards for each row execute function public.capture_row_audit();
drop trigger if exists audit_weight_brackets on public.weight_brackets;
create trigger audit_weight_brackets after insert or update or delete on public.weight_brackets for each row execute function public.capture_row_audit();
drop trigger if exists audit_bank_transfers on public.bank_transfers;
create trigger audit_bank_transfers after insert or update or delete on public.bank_transfers for each row execute function public.capture_row_audit();
drop trigger if exists audit_shipment_operations on public.shipment_operations;
create trigger audit_shipment_operations after insert or update or delete on public.shipment_operations for each row execute function public.capture_row_audit();
drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests after insert or update or delete on public.flight_manifests for each row execute function public.capture_row_audit();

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
  if actual_weight_kg <= 0 or length_cm < 0 or width_cm < 0 or height_cm < 0 then
    raise exception 'Weight and dimensions must be non-negative, with weight above zero';
  end if;

  select zone_id into v_origin_zone from public.airport_hubs where iata_code = upper(origin_iata) and is_active;
  if v_origin_zone is null then raise exception 'Unknown or inactive origin airport %', origin_iata; end if;
  select zone_id into v_destination_zone from public.airport_hubs where iata_code = upper(destination_iata) and is_active;
  if v_destination_zone is null then raise exception 'Unknown or inactive destination airport %', destination_iata; end if;

  select c.volumetric_divisor, c.rounding_increment_kg
    into v_divisor, v_increment
  from public.carriers c where c.id = calculate_air_quote.carrier_id and c.is_active;
  if v_divisor is null then raise exception 'Unknown or inactive carrier'; end if;

  v_volumetric := (coalesce(length_cm,0) * coalesce(width_cm,0) * coalesce(height_cm,0)) / v_divisor;
  v_chargeable := ceil(greatest(actual_weight_kg,v_volumetric) / v_increment) * v_increment;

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
  if v_rate.id is null then raise exception 'No active rate card for this route and carrier'; end if;

  select * into v_bracket
  from public.weight_brackets b
  where b.rate_card_id = v_rate.id
    and v_chargeable >= b.min_weight_kg
    and (b.max_weight_kg is null or v_chargeable <= b.max_weight_kg)
  order by b.min_weight_kg desc
  limit 1;
  if v_bracket.id is null then raise exception 'No weight bracket for chargeable weight % kg', v_chargeable; end if;

  v_base := case v_bracket.pricing_method
    when 'flat_fee' then v_bracket.flat_fee
    when 'base_plus_per_kg' then v_bracket.base_fee + (v_chargeable * v_bracket.per_kg_fee)
    when 'straight_per_kg' then v_chargeable * v_bracket.per_kg_fee
  end;

  select coalesce(array_agg(distinct surcharge_id), '{}'::uuid[])
    into v_selected
  from (
    select unnest(coalesce(selected_surcharges,'{}'::uuid[])) as surcharge_id
    union
    select rcs.surcharge_id
    from public.rate_card_surcharges rcs
    join public.surcharges s on s.id = rcs.surcharge_id
    where rcs.rate_card_id = v_rate.id and s.is_required and s.is_active
  ) selected;

  select coalesce(sum(
    case when s.is_percentage then v_base * s.percentage / 100 else s.amount_ngn end
  ),0),
  coalesce(jsonb_agg(jsonb_build_object(
    'id',s.id,'code',s.code,'name',s.name,
    'amount_ngn',round(case when s.is_percentage then v_base*s.percentage/100 else s.amount_ngn end,2),
    'required',s.is_required
  )), '[]'::jsonb)
  into v_surcharge_total,v_surcharge_lines
  from public.surcharges s
  where s.id = any(v_selected) and s.is_active
    and (s.is_required or exists (
      select 1 from public.rate_card_surcharges rcs
      where rcs.rate_card_id = v_rate.id and rcs.surcharge_id = s.id
    ));

  v_subtotal := v_base + v_surcharge_total;
  v_vat := round(v_subtotal * v_rate.vat_rate,2);
  v_total := v_subtotal + v_vat;

  return jsonb_build_object(
    'rate_card_id',v_rate.id,
    'carrier_id',calculate_air_quote.carrier_id,
    'origin_iata',upper(origin_iata),
    'destination_iata',upper(destination_iata),
    'actual_weight_kg',actual_weight_kg,
    'volumetric_weight_kg',round(v_volumetric,3),
    'chargeable_weight_kg',v_chargeable,
    'pricing_method',v_bracket.pricing_method,
    'base_freight_ngn',round(v_base,2),
    'surcharges',v_surcharge_lines,
    'surcharge_total_ngn',round(v_surcharge_total,2),
    'subtotal_ngn',round(v_subtotal,2),
    'vat_rate',v_rate.vat_rate,
    'vat_ngn',v_vat,
    'total_ngn',round(v_total,2),
    'currency','NGN'
  );
end $$;

revoke all on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,uuid[]) from public, anon;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,uuid[]) to authenticated, service_role;

create or replace function public.approve_bank_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare t public.bank_transfers;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into t from public.bank_transfers where id = p_transfer_id for update;
  if not found then raise exception 'Transfer not found'; end if;
  if t.status <> 'pending_review' then raise exception 'Transfer is no longer pending review'; end if;

  update public.bank_transfers
    set status = 'matched', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    where id = t.id;

  if t.shipment_id is not null then
    update public.shipment_operations set payment_status = 'paid', updated_at = now()
    where id = t.shipment_id;
  end if;
  if t.rfq_id is not null then
    update public.payments set status = 'confirmed' where rfq_id = t.rfq_id and status = 'pending';
  end if;
end $$;
revoke all on function public.approve_bank_transfer(uuid) from public, anon;
grant execute on function public.approve_bank_transfer(uuid) to authenticated, service_role;

create or replace function public.reject_bank_transfer(p_transfer_id uuid,p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  update public.bank_transfers
    set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
        review_note = p_note, updated_at = now()
  where id = p_transfer_id and status = 'pending_review';
  if not found then raise exception 'Transfer not found or already reviewed'; end if;
end $$;
revoke all on function public.reject_bank_transfer(uuid,text) from public, anon;
grant execute on function public.reject_bank_transfer(uuid,text) to authenticated, service_role;

create or replace view public.dashboard_kpis_today as
select
  (select count(*) from public.shipment_operations s where s.cargo_status not in ('delivered','held')) as active_shipments,
  (select count(*) from public.shipment_operations s where s.cargo_status = 'awaiting_verification') as pending_cargo_verification,
  (select count(*) from public.bank_transfers t where t.status = 'pending_review') as unreconciled_transfers,
  (select coalesce(sum(p.amount_kobo) / 100.0,0) from public.payments p where p.status = 'confirmed' and p.created_at >= date_trunc('day',now())) as todays_air_freight_revenue_ngn;

-- Enable RLS and keep writes behind authenticated staff workflows/RPC.
do $$ declare t text; begin
  foreach t in array array[
    'pricing_zones','airport_hubs','carriers','rate_cards','weight_brackets',
    'surcharges','rate_card_surcharges','shipment_operations','bank_transfers',
    'flight_manifests','manifest_items','legacy_requests'
  ] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;

do $$ begin
  create policy staff_read on public.pricing_zones for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.airport_hubs for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.carriers for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.rate_cards for select to authenticated using (public.has_role('pricing_desk','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.weight_brackets for select to authenticated using (public.has_role('pricing_desk','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.surcharges for select to authenticated using (public.has_role('pricing_desk','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.rate_card_surcharges for select to authenticated using (public.has_role('pricing_desk','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.shipment_operations for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.bank_transfers for select to authenticated using (public.has_role('finance','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.flight_manifests for select to authenticated using (public.has_role('ops_agent','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.manifest_items for select to authenticated using (public.has_role('ops_agent','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy staff_read on public.legacy_requests for select to authenticated using (public.has_role('pricing_desk','admin'));
exception when duplicate_object then null; end $$;

insert into storage.buckets (id,name,public)
values ('payment-receipts','payment-receipts',false)
on conflict (id) do nothing;

create policy "finance staff read payment receipts" on storage.objects
for select to authenticated
using (bucket_id = 'payment-receipts' and public.has_role('finance','admin'));

commit;
