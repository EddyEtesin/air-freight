-- 004_staff_workspace.sql
-- Additive operations workspace. Extends the existing shipment model rather than
-- creating a parallel shipment table, and preserves the original RFQ/customer flow.
begin;

create extension if not exists pgcrypto;

do $$ begin
  create type public.transfer_status as enum ('pending_review','matched','flagged','rejected');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.rate_method as enum ('flat_fee','base_plus_per_kg','straight_per_kg');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.cargo_status as enum ('awaiting_verification','verified','held','manifested','in_transit','arrived','delivered');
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
  volumetric_divisor numeric(10,2) not null,
  rounding_increment_kg numeric(10,3) not null default 1 check (rounding_increment_kg > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_carrier_pricing_defaults()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.volumetric_divisor is null or new.volumetric_divisor <= 0 then
    new.volumetric_divisor := case when new.carrier_type = 'courier' then 5000 else 6000 end;
  end if;
  return new;
end $$;
drop trigger if exists set_carrier_pricing_defaults on public.carriers;
create trigger set_carrier_pricing_defaults before insert or update of carrier_type,volumetric_divisor
on public.carriers for each row execute function public.set_carrier_pricing_defaults();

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

-- Extend the existing one-row-per-RFQ shipment into the operational shipment record.
-- The id becomes the stable primary key. rfq_id remains nullable and unique for
-- customer RFQ shipments, while manual/legacy cargo can now receive an AWB too.
alter table public.shipments add column if not exists id uuid default gen_random_uuid();
update public.shipments set id = gen_random_uuid() where id is null;
alter table public.shipments alter column id set default gen_random_uuid();
alter table public.shipments alter column id set not null;
-- Make the shipment primary-key upgrade safe to rerun. Earlier partial
-- executions may already have created tables whose foreign keys depend on the
-- new shipments(id) primary key, so do not drop it when it is already correct.
do $staff_pk$
declare
  v_primary_key_name text;
  v_primary_key_columns text[];
begin
  select c.conname,
         array_agg(a.attname::text order by key_col.ordinality)
    into v_primary_key_name, v_primary_key_columns
  from pg_constraint c
  cross join lateral unnest(c.conkey) with ordinality as key_col(attnum, ordinality)
  join pg_attribute a
    on a.attrelid = c.conrelid
   and a.attnum = key_col.attnum
  where c.conrelid = 'public.shipments'::regclass
    and c.contype = 'p'
  group by c.conname;

  if v_primary_key_columns is distinct from array['id']::text[] then
    if v_primary_key_name is not null then
      execute format('alter table public.shipments drop constraint %I', v_primary_key_name);
    end if;
    alter table public.shipments add constraint shipments_pkey primary key (id);
  end if;
end
$staff_pk$;

alter table public.shipments alter column rfq_id drop not null;
do $staff_rfq$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.shipments'::regclass
      and conname = 'shipments_rfq_id_unique'
  ) then
    alter table public.shipments
      add constraint shipments_rfq_id_unique unique (rfq_id);
  end if;
end
$staff_rfq$;

alter table public.shipments
  add column if not exists origin_iata text references public.airport_hubs(iata_code),
  add column if not exists destination_iata text references public.airport_hubs(iata_code),
  add column if not exists carrier_id uuid references public.carriers(id),
  add column if not exists quoted_amount_ngn numeric(14,2) check (quoted_amount_ngn is null or quoted_amount_ngn >= 0),
  add column if not exists declared_weight_kg numeric(12,3),
  add column if not exists declared_length_cm numeric(12,2),
  add column if not exists declared_width_cm numeric(12,2),
  add column if not exists declared_height_cm numeric(12,2),
  add column if not exists declared_chargeable_weight_kg numeric(12,3),
  add column if not exists verified_weight_kg numeric(12,3),
  add column if not exists verified_length_cm numeric(12,2),
  add column if not exists verified_width_cm numeric(12,2),
  add column if not exists verified_height_cm numeric(12,2),
  add column if not exists verified_chargeable_weight_kg numeric(12,3),
  add column if not exists cargo_status public.cargo_status not null default 'awaiting_verification',
  add column if not exists payment_status text not null default 'unpaid' check (payment_status in ('unpaid','pending','paid','refunded')),
  add column if not exists adjustment_amount_ngn numeric(14,2) not null default 0,
  add column if not exists manifest_id uuid,
  add column if not exists created_by uuid references auth.users(id),
  add column if not exists verified_by uuid references auth.users(id),
  add column if not exists verified_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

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

alter table public.shipments
  drop constraint if exists shipments_manifest_id_fkey;
alter table public.shipments
  add constraint shipments_manifest_id_fkey foreign key (manifest_id) references public.flight_manifests(id);

create table if not exists public.manifest_items (
  id uuid primary key default gen_random_uuid(),
  manifest_id uuid not null references public.flight_manifests(id) on delete cascade,
  shipment_id uuid not null unique references public.shipments(id),
  assigned_by uuid references auth.users(id),
  assigned_at timestamptz not null default now()
);

create table if not exists public.bank_transfers (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid references public.shipments(id),
  rfq_id uuid references public.rfqs(id),
  transfer_ref text not null unique,
  waybill_id text,
  amount_ngn numeric(14,2) not null check (amount_ngn > 0),
  receipt_path text not null,
  status public.transfer_status not null default 'pending_review',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (shipment_id is not null or rfq_id is not null)
);

create table if not exists public.shipment_adjustment_invoices (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id),
  invoice_number text not null unique,
  declared_quote_ngn numeric(14,2) not null,
  verified_quote_ngn numeric(14,2) not null,
  amount_ngn numeric(14,2) not null check (amount_ngn >= 0),
  status text not null default 'pending' check (status in ('pending','paid','void')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  settled_by uuid references auth.users(id)
);
create unique index if not exists one_pending_adjustment_per_shipment
  on public.shipment_adjustment_invoices(shipment_id) where status = 'pending';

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
  converted_shipment_id uuid references public.shipments(id),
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

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['pricing_zones','airport_hubs','carriers','rate_cards','surcharges','shipments','bank_transfers','flight_manifests','legacy_requests'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I',t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()',t);
  end loop;
end $$;

create or replace function public.capture_row_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_record text;
  v_entity uuid;
  v_headers jsonb;
  v_forwarded text;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_record := coalesce(v_new->>'id',v_new->>'awb',v_new->>'manifest_number');
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_record := coalesce(v_new->>'id',v_new->>'awb',v_old->>'id',v_old->>'awb');
  else
    v_old := to_jsonb(old);
    v_record := coalesce(v_old->>'id',v_old->>'awb',v_old->>'manifest_number');
  end if;

  begin v_entity := nullif(v_record,'')::uuid;
  exception when invalid_text_representation then v_entity := null; end;
  if v_entity is null then v_entity := gen_random_uuid(); end if;
  begin v_headers := current_setting('request.headers',true)::jsonb;
  exception when others then v_headers := '{}'::jsonb; end;
  v_forwarded := split_part(coalesce(v_headers->>'x-forwarded-for',''),',',1);

  insert into public.audit_logs(
    actor_id,action,entity_id,metadata,table_name,record_id,
    old_data,new_data,actor_email,terminal_tag,terminal_ip,created_at
  ) values (
    auth.uid(),lower(tg_op),v_entity,
    jsonb_build_object('table',tg_table_name,'operation',tg_op),
    tg_table_name,v_record,v_old,v_new,auth.jwt()->>'email',
    v_headers->>'x-terminal-tag',
    case when v_forwarded ~ '^[0-9a-fA-F:.]+$' then v_forwarded::inet else null end,
    now()
  );
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

drop trigger if exists audit_rate_cards on public.rate_cards;
create trigger audit_rate_cards after insert or update or delete on public.rate_cards for each row execute function public.capture_row_audit();
drop trigger if exists audit_weight_brackets on public.weight_brackets;
create trigger audit_weight_brackets after insert or update or delete on public.weight_brackets for each row execute function public.capture_row_audit();
drop trigger if exists audit_bank_transfers on public.bank_transfers;
create trigger audit_bank_transfers after insert or update or delete on public.bank_transfers for each row execute function public.capture_row_audit();
drop trigger if exists audit_shipments on public.shipments;
create trigger audit_shipments after insert or update or delete on public.shipments for each row execute function public.capture_row_audit();
drop trigger if exists audit_flight_manifests on public.flight_manifests;
create trigger audit_flight_manifests after insert or update or delete on public.flight_manifests for each row execute function public.capture_row_audit();

create or replace function public.create_rate_card(
  p_name text,p_origin_zone_id uuid,p_destination_zone_id uuid,p_carrier_id uuid,
  p_brackets jsonb,p_surcharge_ids uuid[] default '{}'::uuid[]
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_count integer; v_bad boolean;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  if p_origin_zone_id = p_destination_zone_id then raise exception 'Origin and destination zones must differ'; end if;
  if not exists(select 1 from public.pricing_zones where id=p_origin_zone_id and is_active)
     or not exists(select 1 from public.pricing_zones where id=p_destination_zone_id and is_active)
     or not exists(select 1 from public.carriers where id=p_carrier_id and is_active) then
    raise exception 'Select active origin and destination zones and an active carrier';
  end if;
  if jsonb_typeof(p_brackets) <> 'array' or jsonb_array_length(p_brackets) = 0 then raise exception 'At least one weight bracket is required'; end if;

  with parsed as (
    select * from jsonb_to_recordset(p_brackets) as x(
      min_weight_kg numeric,max_weight_kg numeric,pricing_method text,
      flat_fee numeric,base_fee numeric,per_kg_fee numeric
    )
  ), ordered as (
    select *,row_number() over(order by min_weight_kg) rn,
      count(*) over() total,
      lag(max_weight_kg) over(order by min_weight_kg) prior_max
    from parsed
  )
  select exists(
    select 1 from ordered
    where (rn=1 and min_weight_kg<>0)
       or (rn>1 and (prior_max is null or min_weight_kg<>prior_max))
       or (rn<total and max_weight_kg is null)
       or (rn=total and max_weight_kg is not null)
       or (pricing_method not in ('flat_fee','base_plus_per_kg','straight_per_kg'))
       or (max_weight_kg is not null and max_weight_kg<=min_weight_kg)
  ) into v_bad;
  if v_bad then raise exception 'Weight brackets must start at zero, be contiguous, and finish with an open-ended final bracket'; end if;

  insert into public.rate_cards(name,origin_zone_id,destination_zone_id,carrier_id,created_by)
  values (trim(p_name),p_origin_zone_id,p_destination_zone_id,p_carrier_id,auth.uid())
  returning id into v_id;

  insert into public.weight_brackets(rate_card_id,min_weight_kg,max_weight_kg,pricing_method,flat_fee,base_fee,per_kg_fee)
  select v_id,x.min_weight_kg,x.max_weight_kg,x.pricing_method::public.rate_method,
         coalesce(x.flat_fee,0),coalesce(x.base_fee,0),coalesce(x.per_kg_fee,0)
  from jsonb_to_recordset(p_brackets) as x(
    min_weight_kg numeric,max_weight_kg numeric,pricing_method text,
    flat_fee numeric,base_fee numeric,per_kg_fee numeric
  );

  insert into public.rate_card_surcharges(rate_card_id,surcharge_id)
  select v_id,s.id from public.surcharges s
  where (s.id=any(coalesce(p_surcharge_ids,'{}'::uuid[])) or s.is_required) and s.is_active
  on conflict do nothing;
  return v_id;
end $$;
revoke all on function public.create_rate_card(text,uuid,uuid,uuid,jsonb,uuid[]) from public,anon;
grant execute on function public.create_rate_card(text,uuid,uuid,uuid,jsonb,uuid[]) to authenticated,service_role;

create or replace function public.calculate_air_quote(
  origin_iata text,destination_iata text,actual_weight_kg numeric,
  length_cm numeric,width_cm numeric,height_cm numeric,carrier_id uuid,
  selected_surcharges uuid[] default '{}'::uuid[]
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_origin_zone uuid; v_destination_zone uuid; v_divisor numeric; v_increment numeric;
  v_volumetric numeric; v_chargeable numeric; v_rate public.rate_cards;
  v_bracket public.weight_brackets; v_base numeric; v_surcharge_lines jsonb := '[]'::jsonb;
  v_surcharge_total numeric := 0; v_subtotal numeric; v_vat numeric; v_total numeric;
  v_selected uuid[];
begin
  if actual_weight_kg is null or actual_weight_kg<=0
     or coalesce(length_cm,0)<0 or coalesce(width_cm,0)<0 or coalesce(height_cm,0)<0 then
    raise exception 'Weight must be positive and dimensions cannot be negative';
  end if;
  select zone_id into v_origin_zone from public.airport_hubs where iata_code=upper(origin_iata) and is_active;
  if v_origin_zone is null then raise exception 'Unknown or inactive origin airport %',origin_iata; end if;
  select zone_id into v_destination_zone from public.airport_hubs where iata_code=upper(destination_iata) and is_active;
  if v_destination_zone is null then raise exception 'Unknown or inactive destination airport %',destination_iata; end if;
  if v_origin_zone=v_destination_zone then raise exception 'Origin and destination resolve to the same pricing zone'; end if;

  select c.volumetric_divisor,c.rounding_increment_kg into v_divisor,v_increment
  from public.carriers c where c.id=calculate_air_quote.carrier_id and c.is_active;
  if v_divisor is null then raise exception 'Unknown or inactive carrier'; end if;

  v_volumetric := (coalesce(length_cm,0)*coalesce(width_cm,0)*coalesce(height_cm,0))/v_divisor;
  v_chargeable := ceil(greatest(actual_weight_kg,v_volumetric)/v_increment)*v_increment;

  select * into v_rate from public.rate_cards r
  where r.origin_zone_id=v_origin_zone and r.destination_zone_id=v_destination_zone
    and r.carrier_id=calculate_air_quote.carrier_id and r.is_active
    and r.effective_from<=now() and (r.effective_to is null or r.effective_to>now())
  order by r.effective_from desc limit 1;
  if v_rate.id is null then raise exception 'No active rate card for this route and carrier'; end if;

  select * into v_bracket from public.weight_brackets b
  where b.rate_card_id=v_rate.id and v_chargeable>=b.min_weight_kg
    and (b.max_weight_kg is null or v_chargeable<b.max_weight_kg)
  order by b.min_weight_kg desc limit 1;
  if v_bracket.id is null then raise exception 'No weight bracket covers chargeable weight % kg',v_chargeable; end if;

  v_base := case v_bracket.pricing_method
    when 'flat_fee' then v_bracket.flat_fee
    when 'base_plus_per_kg' then v_bracket.base_fee+(v_chargeable*v_bracket.per_kg_fee)
    when 'straight_per_kg' then v_chargeable*v_bracket.per_kg_fee
  end;

  select coalesce(array_agg(id),'{}'::uuid[]) into v_selected
  from (
    select s.id from public.surcharges s
    where s.is_required and s.is_active
      and exists(select 1 from public.rate_card_surcharges rcs where rcs.rate_card_id=v_rate.id and rcs.surcharge_id=s.id)
    union
    select s.id from public.surcharges s
    where s.id=any(coalesce(selected_surcharges,'{}'::uuid[])) and s.is_active
      and exists(select 1 from public.rate_card_surcharges rcs where rcs.rate_card_id=v_rate.id and rcs.surcharge_id=s.id)
  ) picked;

  select coalesce(sum(case when s.is_percentage then v_base*s.percentage/100 else s.amount_ngn end),0),
    coalesce(jsonb_agg(jsonb_build_object(
      'id',s.id,'code',s.code,'name',s.name,
      'amount_ngn',round(case when s.is_percentage then v_base*s.percentage/100 else s.amount_ngn end,2),
      'required',s.is_required
    )),'[]'::jsonb)
  into v_surcharge_total,v_surcharge_lines
  from public.surcharges s where s.id=any(v_selected) and s.is_active;

  v_subtotal:=v_base+v_surcharge_total;
  v_vat:=round(v_subtotal*v_rate.vat_rate,2);
  v_total:=v_subtotal+v_vat;

  return jsonb_build_object(
    'rate_card_id',v_rate.id,'carrier_id',calculate_air_quote.carrier_id,
    'origin_iata',upper(origin_iata),'destination_iata',upper(destination_iata),
    'actual_weight_kg',actual_weight_kg,'volumetric_weight_kg',round(v_volumetric,3),
    'chargeable_weight_kg',v_chargeable,'pricing_method',v_bracket.pricing_method,
    'base_freight_ngn',round(v_base,2),'surcharges',v_surcharge_lines,
    'surcharge_total_ngn',round(v_surcharge_total,2),'subtotal_ngn',round(v_subtotal,2),
    'vat_rate',v_rate.vat_rate,'vat_ngn',v_vat,'total_ngn',round(v_total,2),'currency','NGN'
  );
end $$;
revoke all on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,uuid[]) from public,anon;
grant execute on function public.calculate_air_quote(text,text,numeric,numeric,numeric,numeric,uuid,uuid[]) to authenticated,service_role;

create or replace function public.create_legacy_request(
  p_request_ref text,p_customer_name text,p_contact_email text,p_contact_phone text,
  p_origin_iata text,p_destination_iata text,p_cargo_description text,p_weight_kg numeric,p_dimensions jsonb default '{}'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  if p_origin_iata=p_destination_iata or p_weight_kg<=0 then raise exception 'Invalid route or weight'; end if;
  insert into public.legacy_requests(request_ref,customer_name,contact_email,contact_phone,origin_iata,destination_iata,cargo_description,weight_kg,dimensions,created_by)
  values(p_request_ref,p_customer_name,p_contact_email,p_contact_phone,upper(p_origin_iata),upper(p_destination_iata),p_cargo_description,p_weight_kg,coalesce(p_dimensions,'{}'::jsonb),auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.create_legacy_request(text,text,text,text,text,text,text,numeric,jsonb) from public,anon;
grant execute on function public.create_legacy_request(text,text,text,text,text,text,text,numeric,jsonb) to authenticated,service_role;

create or replace function public.quote_legacy_request(p_request_id uuid,p_quoted_amount_ngn numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  if p_quoted_amount_ngn<=0 then raise exception 'Quote amount must be greater than zero'; end if;
  update public.legacy_requests set quoted_amount_ngn=p_quoted_amount_ngn,status='quoted',updated_at=now()
  where id=p_request_id and status='needs_quote';
  if not found then raise exception 'Request not found or already quoted'; end if;
end $$;
revoke all on function public.quote_legacy_request(uuid,numeric) from public,anon;
grant execute on function public.quote_legacy_request(uuid,numeric) to authenticated,service_role;

create or replace function public.convert_legacy_request_to_awb(p_request_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.legacy_requests; v_awb text; v_carrier uuid; v_zone_o uuid; v_zone_d uuid; v_shipment uuid;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  select * into r from public.legacy_requests where id=p_request_id for update;
  if not found or r.status<>'quoted' then raise exception 'Only quoted requests can be converted'; end if;

  select h.zone_id into v_zone_o from public.airport_hubs h where h.iata_code=r.origin_iata and h.is_active;
  select h.zone_id into v_zone_d from public.airport_hubs h where h.iata_code=r.destination_iata and h.is_active;
  select rc.carrier_id into v_carrier from public.rate_cards rc
    where rc.origin_zone_id=v_zone_o and rc.destination_zone_id=v_zone_d and rc.is_active
      and rc.effective_from<=now() and (rc.effective_to is null or rc.effective_to>now())
    order by rc.effective_from desc limit 1;
  -- A legacy request can become an AWB before a route tariff is configured.
  -- Operations assigns a carrier with an active route rate before verification.

  loop
    v_awb:='AWB-'||r.origin_iata||'-'||lpad((floor(random()*10000))::int::text,4,'0');
    exit when not exists(select 1 from public.shipments s where s.awb=v_awb);
  end loop;

  insert into public.shipments(
    rfq_id,awb,origin_iata,destination_iata,carrier_id,
    declared_weight_kg,declared_length_cm,declared_width_cm,declared_height_cm,
    declared_chargeable_weight_kg,quoted_amount_ngn,cargo_status,payment_status,created_by
  ) values (
    null,v_awb,r.origin_iata,r.destination_iata,v_carrier,
    r.weight_kg,nullif(r.dimensions->>'length_cm','')::numeric,
    nullif(r.dimensions->>'width_cm','')::numeric,nullif(r.dimensions->>'height_cm','')::numeric,
    r.weight_kg,r.quoted_amount_ngn,'awaiting_verification','unpaid',auth.uid()
  ) returning id into v_shipment;

  update public.legacy_requests set status='converted',converted_shipment_id=v_shipment,updated_at=now() where id=r.id;
  return v_awb;
end $$;
revoke all on function public.convert_legacy_request_to_awb(uuid) from public,anon;
grant execute on function public.convert_legacy_request_to_awb(uuid) to authenticated,service_role;

create or replace function public.verify_shipment_cargo(
  p_shipment_id uuid,p_verified_weight_kg numeric,p_length_cm numeric,p_width_cm numeric,p_height_cm numeric
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.shipments; v_declared_quote jsonb; v_verified_quote jsonb;
  v_declared_total numeric; v_verified_total numeric; v_adjustment numeric; v_discrepancy boolean;
  v_invoice_id uuid; v_invoice_number text;
begin
  if not public.has_role('ops_agent','admin') then raise exception 'Not authorised'; end if;
  select * into s from public.shipments where id=p_shipment_id for update;
  if not found then raise exception 'Shipment not found'; end if;
  if s.cargo_status not in ('awaiting_verification','held') then raise exception 'Shipment cannot be re-verified in its current state'; end if;
  if s.carrier_id is null or s.origin_iata is null or s.destination_iata is null then raise exception 'Shipment is missing an active route or carrier'; end if;
  if p_verified_weight_kg<=0 or p_length_cm<0 or p_width_cm<0 or p_height_cm<0 then raise exception 'Invalid verified weight or dimensions'; end if;

  v_declared_quote:=public.calculate_air_quote(
     s.origin_iata,s.destination_iata,coalesce(s.declared_chargeable_weight_kg,s.declared_weight_kg),
    0,0,0,s.carrier_id,'{}'::uuid[]
  );
  v_verified_quote:=public.calculate_air_quote(
    s.origin_iata,s.destination_iata,p_verified_weight_kg,p_length_cm,p_width_cm,p_height_cm,s.carrier_id,'{}'::uuid[]
  );
  v_declared_total:=(v_declared_quote->>'total_ngn')::numeric;
  v_verified_total:=(v_verified_quote->>'total_ngn')::numeric;
  v_adjustment:=greatest(0,round(v_verified_total-v_declared_total,2));
  v_discrepancy:=(v_verified_quote->>'chargeable_weight_kg')::numeric > coalesce(s.declared_chargeable_weight_kg,s.declared_weight_kg);

  update public.shipments set
    verified_weight_kg=p_verified_weight_kg,verified_length_cm=p_length_cm,
    verified_width_cm=p_width_cm,verified_height_cm=p_height_cm,
    verified_chargeable_weight_kg=(v_verified_quote->>'chargeable_weight_kg')::numeric,
    adjustment_amount_ngn=v_adjustment,verified_by=auth.uid(),verified_at=now(),
    cargo_status=case when v_discrepancy then 'held'::public.cargo_status else 'verified'::public.cargo_status end,
    updated_at=now()
  where id=s.id;

  if v_discrepancy then
    v_invoice_number:='ADJ-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
    insert into public.shipment_adjustment_invoices(shipment_id,invoice_number,declared_quote_ngn,verified_quote_ngn,amount_ngn)
    values(s.id,v_invoice_number,v_declared_total,v_verified_total,v_adjustment)
    on conflict (shipment_id) where status='pending'
    do update set declared_quote_ngn=excluded.declared_quote_ngn,
      verified_quote_ngn=excluded.verified_quote_ngn,amount_ngn=excluded.amount_ngn
    returning id,invoice_number into v_invoice_id,v_invoice_number;
  else
    update public.shipment_adjustment_invoices set status='void'
    where shipment_id=s.id and status='pending';
    if s.rfq_id is not null then
      update public.rfqs set status='RECEIVED_TERMINAL'
      where id=s.rfq_id and status='PAID_AND_BOOKED';
      if found then
        insert into public.shipment_milestones(rfq_id,status)
        values(s.rfq_id,'RECEIVED_TERMINAL');
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'shipment_id',s.id,'declared_chargeable_weight_kg',s.declared_chargeable_weight_kg,
    'verified_chargeable_weight_kg',(v_verified_quote->>'chargeable_weight_kg')::numeric,
    'declared_quote_ngn',v_declared_total,'verified_quote_ngn',v_verified_total,
    'adjustment_amount_ngn',v_adjustment,'invoice_id',v_invoice_id,
    'invoice_number',v_invoice_number,'chargeable_discrepancy',v_discrepancy,'status',case when v_discrepancy then 'held' else 'verified' end
  );
end $$;
revoke all on function public.verify_shipment_cargo(uuid,numeric,numeric,numeric,numeric) from public,anon;
grant execute on function public.verify_shipment_cargo(uuid,numeric,numeric,numeric,numeric) to authenticated,service_role;

create or replace function public.settle_adjustment_invoice(p_invoice_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.shipment_adjustment_invoices;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into i from public.shipment_adjustment_invoices where id=p_invoice_id for update;
  if not found or i.status<>'pending' then raise exception 'Adjustment invoice not found or already settled'; end if;
  update public.shipment_adjustment_invoices set status='paid',paid_at=now(),settled_by=auth.uid() where id=i.id;
  update public.shipments set cargo_status='verified',updated_at=now() where id=i.shipment_id and cargo_status='held'
    and not exists(select 1 from public.shipment_adjustment_invoices x where x.shipment_id=i.shipment_id and x.status='pending');
  update public.rfqs r set status='RECEIVED_TERMINAL'
    from public.shipments s
    where s.id=i.shipment_id and s.rfq_id=r.id and s.cargo_status='verified'
      and r.status='PAID_AND_BOOKED';
  if found then
    insert into public.shipment_milestones(rfq_id,status)
    select s.rfq_id,'RECEIVED_TERMINAL' from public.shipments s
    where s.id=i.shipment_id and s.rfq_id is not null;
  end if;
end $$;
revoke all on function public.settle_adjustment_invoice(uuid) from public,anon;
grant execute on function public.settle_adjustment_invoice(uuid) to authenticated,service_role;

create or replace function public.create_flight_manifest(
  p_flight_number text,p_carrier_id uuid,p_origin_iata text,p_destination_iata text,
  p_departure_at timestamptz,p_ground_handler text,p_payload_capacity_kg numeric
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_number text;
begin
  if not public.has_role('ops_agent','admin') then raise exception 'Not authorised'; end if;
  if p_origin_iata=p_destination_iata or p_payload_capacity_kg<=0 then raise exception 'Invalid flight route or capacity'; end if;
  loop
    v_number:='MNF-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
    exit when not exists(select 1 from public.flight_manifests where manifest_number=v_number);
  end loop;
  insert into public.flight_manifests(manifest_number,carrier_id,flight_number,origin_iata,destination_iata,departure_at,ground_handler,payload_capacity_kg,created_by)
  values(v_number,p_carrier_id,upper(p_flight_number),upper(p_origin_iata),upper(p_destination_iata),p_departure_at,p_ground_handler,p_payload_capacity_kg,auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.create_flight_manifest(text,uuid,text,text,timestamptz,text,numeric) from public,anon;
grant execute on function public.create_flight_manifest(text,uuid,text,text,timestamptz,text,numeric) to authenticated,service_role;

create or replace function public.assign_shipment_to_manifest(p_manifest_id uuid,p_shipment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.flight_manifests; s public.shipments; v_loaded numeric;
begin
  if not public.has_role('ops_agent','admin') then raise exception 'Not authorised'; end if;
  select * into m from public.flight_manifests where id=p_manifest_id for update;
  select * into s from public.shipments where id=p_shipment_id for update;
  if m.id is null or s.id is null then raise exception 'Manifest or shipment not found'; end if;
  if m.status not in ('scheduled','boarding') then raise exception 'Flight is no longer accepting cargo'; end if;
  if s.cargo_status<>'verified' then raise exception 'Shipment must be verified before manifest assignment'; end if;
  if s.payment_status<>'paid' then raise exception 'Shipment payment must be cleared before dispatch'; end if;
  if s.origin_iata<>m.origin_iata or s.destination_iata<>m.destination_iata then raise exception 'Shipment route does not match this flight'; end if;
  if exists(select 1 from public.shipment_adjustment_invoices i where i.shipment_id=s.id and i.status='pending') then raise exception 'Outstanding adjustment invoice must be settled'; end if;
  select coalesce(sum(coalesce(sh.verified_chargeable_weight_kg,sh.declared_chargeable_weight_kg)),0)
    into v_loaded from public.shipments sh where sh.manifest_id=m.id;
  if v_loaded+coalesce(s.verified_chargeable_weight_kg,s.declared_chargeable_weight_kg)>m.payload_capacity_kg then raise exception 'Flight payload capacity would be exceeded'; end if;

  insert into public.manifest_items(manifest_id,shipment_id,assigned_by) values(m.id,s.id,auth.uid());
  update public.shipments set manifest_id=m.id,cargo_status='manifested',updated_at=now() where id=s.id;
  if s.rfq_id is not null then
    update public.rfqs set status='SCREENED_MANIFESTED'
    where id=s.rfq_id and status='RECEIVED_TERMINAL';
    if found then
      insert into public.shipment_milestones(rfq_id,status) values(s.rfq_id,'SCREENED_MANIFESTED');
    end if;
  end if;
end $$;
revoke all on function public.assign_shipment_to_manifest(uuid,uuid) from public,anon;
grant execute on function public.assign_shipment_to_manifest(uuid,uuid) to authenticated,service_role;

create or replace function public.dispatch_flight(p_manifest_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare m public.flight_manifests; v_count integer;
begin
  if not public.has_role('ops_agent','admin') then raise exception 'Not authorised'; end if;
  select * into m from public.flight_manifests where id=p_manifest_id for update;
  if not found or m.status not in ('scheduled','boarding') then raise exception 'Flight cannot be dispatched'; end if;
  if not exists(select 1 from public.manifest_items where manifest_id=m.id) then raise exception 'Manifest has no assigned shipments'; end if;
  if exists(
    select 1 from public.shipments s
    where s.manifest_id=m.id and (
      s.cargo_status<>'manifested' or s.payment_status<>'paid'
      or exists(select 1 from public.shipment_adjustment_invoices i where i.shipment_id=s.id and i.status='pending')
    )
  ) then raise exception 'All cargo must be verified, paid and free of outstanding adjustments'; end if;

  update public.flight_manifests set status='dispatched',dispatched_at=now(),updated_at=now() where id=m.id;
  update public.shipments set cargo_status='in_transit',flight_number=m.flight_number,updated_at=now() where manifest_id=m.id;
  update public.rfqs r set status='DEPARTED_ORIGIN'
    from public.shipments s where s.manifest_id=m.id and s.rfq_id=r.id and r.status='SCREENED_MANIFESTED';
  insert into public.shipment_milestones(rfq_id,status)
  select s.rfq_id,'DEPARTED_ORIGIN'
  from public.shipments s
  join public.rfqs r on r.id=s.rfq_id
  where s.manifest_id=m.id and r.status='DEPARTED_ORIGIN';
  return (select count(*)::integer from public.manifest_items where manifest_id=m.id);
end $$;
revoke all on function public.dispatch_flight(uuid) from public,anon;
grant execute on function public.dispatch_flight(uuid) to authenticated,service_role;

create or replace function public.approve_bank_transfer(p_transfer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.bank_transfers; p public.payments;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into t from public.bank_transfers where id=p_transfer_id for update;
  if not found or t.status<>'pending_review' then raise exception 'Transfer not found or no longer pending review'; end if;

  if t.rfq_id is not null then
    select * into p from public.payments where rfq_id=t.rfq_id and status='pending' order by created_at desc limit 1 for update;
    if p.id is not null then
      perform public.confirm_payment(p.gateway_reference,p.amount_kobo,auth.uid());
    end if;
  end if;
  if t.shipment_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where id=t.shipment_id;
  elsif t.rfq_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where rfq_id=t.rfq_id;
  end if;

  update public.bank_transfers set status='matched',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=t.id;
end $$;
revoke all on function public.approve_bank_transfer(uuid) from public,anon;
grant execute on function public.approve_bank_transfer(uuid) to authenticated,service_role;

create or replace function public.reject_bank_transfer(p_transfer_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  update public.bank_transfers set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),review_note=p_note,updated_at=now()
  where id=p_transfer_id and status='pending_review';
  if not found then raise exception 'Transfer not found or already reviewed'; end if;
end $$;
revoke all on function public.reject_bank_transfer(uuid,text) from public,anon;
grant execute on function public.reject_bank_transfer(uuid,text) to authenticated,service_role;

create or replace view public.dashboard_kpis_today as
select
  (select count(*) from public.shipments s where s.cargo_status not in ('delivered')) as active_shipments,
  (select count(*) from public.shipments s where s.cargo_status in ('awaiting_verification','held')) as pending_cargo_verification,
  (select count(*) from public.bank_transfers t where t.status in ('pending_review','flagged')) as unreconciled_transfers,
  (select coalesce(sum(p.amount_kobo)/100.0,0) from public.payments p where p.status='confirmed' and p.created_at>=date_trunc('day',now())) as todays_air_freight_revenue_ngn;
grant select on public.dashboard_kpis_today to authenticated;

-- RLS: reads are role-scoped. Mutations are performed by the SECURITY DEFINER RPCs above.
do $$ declare t text; begin
  foreach t in array array[
    'pricing_zones','airport_hubs','carriers','rate_cards','weight_brackets','surcharges',
    'rate_card_surcharges','bank_transfers','flight_manifests','manifest_items',
    'legacy_requests','shipment_adjustment_invoices'
  ] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;

do $$ begin create policy staff_read on public.pricing_zones for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.airport_hubs for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.carriers for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.rate_cards for select to authenticated using (public.has_role('pricing_desk','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.weight_brackets for select to authenticated using (public.has_role('pricing_desk','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.surcharges for select to authenticated using (public.has_role('pricing_desk','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.rate_card_surcharges for select to authenticated using (public.has_role('pricing_desk','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.bank_transfers for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.flight_manifests for select to authenticated using (public.has_role('ops_agent','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.manifest_items for select to authenticated using (public.has_role('ops_agent','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.legacy_requests for select to authenticated using (public.has_role('pricing_desk','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_read on public.shipment_adjustment_invoices for select to authenticated using (public.has_role('ops_agent','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy ops_shipment_read on public.shipments for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy staff_payments_read on public.payments for select to authenticated using (public.has_role('pricing_desk','ops_agent','finance','admin')); exception when duplicate_object then null; end $$;

insert into storage.buckets(id,name,public)
values('payment-receipts','payment-receipts',false)
on conflict(id) do nothing;

do $$ begin
  create policy "finance staff read payment receipts" on storage.objects for select to authenticated
  using(bucket_id='payment-receipts' and public.has_role('finance','admin'));
exception when duplicate_object then null; end $$;

-- Supabase Realtime publication is required for live dashboard refreshes.
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    begin alter publication supabase_realtime add table public.shipments; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.bank_transfers; exception when duplicate_object then null; end;
  end if;
end $$;

commit;
