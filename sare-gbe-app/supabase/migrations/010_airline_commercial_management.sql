-- 010_airline_commercial_management.sql
-- Adds airline commercial records without changing the customer-facing rate_cards.
-- All airline buy rates remain separate from Sáré-gbé selling prices.

begin;

alter table public.carriers
  add column if not exists legal_name text,
  add column if not exists iata_airline_code text,
  add column if not exists icao_code text,
  add column if not exists country_code text not null default 'NG',
  add column if not exists website_url text,
  add column if not exists cargo_account_reference text,
  add column if not exists contract_reference text,
  add column if not exists settlement_terms text,
  add column if not exists commercial_notes text;

create table if not exists public.carrier_contacts (
  id uuid primary key default gen_random_uuid(),
  carrier_id uuid not null references public.carriers(id) on delete cascade,
  contact_type text not null check (contact_type in (
    'sales','cargo_operations','station_operations','accounts','claims','other'
  )),
  contact_name text not null,
  job_title text,
  email text,
  phone text,
  station_iata text references public.airport_hubs(iata_code),
  notes text,
  is_primary boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists carrier_contacts_carrier_idx
  on public.carrier_contacts(carrier_id, contact_type, is_active);

create table if not exists public.carrier_tariffs (
  id uuid primary key default gen_random_uuid(),
  carrier_id uuid not null references public.carriers(id),
  tariff_name text not null,
  rate_reference text,
  origin_iata text not null references public.airport_hubs(iata_code),
  destination_iata text not null references public.airport_hubs(iata_code),
  commodity text not null default 'general'
    check (commodity in ('general','perishable','valuable','dangerous_goods','other')),
  service_level text not null default 'standard'
    check (service_level in ('standard','priority','express','charter','other')),
  rate_type text not null default 'contract'
    check (rate_type in ('contract','spot','promotional','one_off')),
  currency text not null default 'NGN'
    check (currency in ('NGN','USD','EUR','GBP')),
  minimum_charge numeric(14,2) not null default 0 check (minimum_charge >= 0),
  vat_included boolean,
  effective_from date not null,
  effective_to date,
  status text not null default 'draft'
    check (status in ('draft','pending_approval','approved','rejected','expired','superseded')),
  source_reference text,
  approval_note text,
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (origin_iata <> destination_iata),
  check (effective_to is null or effective_to >= effective_from)
);

create index if not exists carrier_tariffs_lookup_idx
  on public.carrier_tariffs(carrier_id, origin_iata, destination_iata, status, effective_from desc);

create table if not exists public.carrier_tariff_brackets (
  id uuid primary key default gen_random_uuid(),
  tariff_id uuid not null references public.carrier_tariffs(id) on delete cascade,
  rate_class text not null default 'N',
  min_weight_kg numeric(12,3) not null default 0 check (min_weight_kg >= 0),
  max_weight_kg numeric(12,3),
  pricing_method text not null
    check (pricing_method in ('flat_fee','base_plus_per_kg','straight_per_kg')),
  flat_fee numeric(14,2) not null default 0 check (flat_fee >= 0),
  base_fee numeric(14,2) not null default 0 check (base_fee >= 0),
  per_kg_fee numeric(14,2) not null default 0 check (per_kg_fee >= 0),
  minimum_charge numeric(14,2) not null default 0 check (minimum_charge >= 0),
  notes text,
  created_at timestamptz not null default now(),
  check (max_weight_kg is null or max_weight_kg > min_weight_kg),
  unique (tariff_id, rate_class, min_weight_kg)
);

create index if not exists carrier_tariff_brackets_lookup_idx
  on public.carrier_tariff_brackets(tariff_id, rate_class, min_weight_kg);

create table if not exists public.carrier_surcharges (
  id uuid primary key default gen_random_uuid(),
  tariff_id uuid not null references public.carrier_tariffs(id) on delete cascade,
  code text not null,
  name text not null,
  calculation_basis text not null
    check (calculation_basis in (
      'fixed_per_shipment','per_chargeable_kg','per_piece',
      'percentage_of_freight','percentage_of_declared_value'
    )),
  amount numeric(14,4) not null default 0 check (amount >= 0),
  currency text not null default 'NGN'
    check (currency in ('NGN','USD','EUR','GBP')),
  minimum_amount numeric(14,2),
  maximum_amount numeric(14,2),
  is_mandatory boolean not null default false,
  conditions text,
  effective_from date,
  effective_to date,
  created_at timestamptz not null default now(),
  check (minimum_amount is null or minimum_amount >= 0),
  check (maximum_amount is null or maximum_amount >= 0),
  check (minimum_amount is null or maximum_amount is null or maximum_amount >= minimum_amount),
  check (effective_to is null or effective_from is null or effective_to >= effective_from)
);

create index if not exists carrier_surcharges_tariff_idx
  on public.carrier_surcharges(tariff_id, code);

create table if not exists public.carrier_documents (
  id uuid primary key default gen_random_uuid(),
  carrier_id uuid not null references public.carriers(id),
  tariff_id uuid references public.carrier_tariffs(id) on delete set null,
  document_type text not null
    check (document_type in (
      'tariff_sheet','contract','cargo_acceptance_guide','flight_schedule',
      'surcharge_sheet','conditions_of_carriage','claims_policy','invoice',
      'sample_air_waybill','other'
    )),
  document_name text not null,
  original_file_name text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  storage_path text not null unique,
  source_reference text,
  received_on date not null default current_date,
  effective_from date,
  effective_to date,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected')),
  verification_note text,
  notes text,
  uploaded_by uuid references auth.users(id),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_from is null or effective_to >= effective_from)
);

create index if not exists carrier_documents_carrier_idx
  on public.carrier_documents(carrier_id, created_at desc);

create index if not exists carrier_documents_tariff_idx
  on public.carrier_documents(tariff_id);

-- Private storage bucket. Files are uploaded by a server action after checking
-- the signed-in staff role. Authenticated read access is limited to commercial staff.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values (
  'carrier-documents',
  'carrier-documents',
  false,
  20971520,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='commercial staff read carrier documents'
  ) then
    create policy "commercial staff read carrier documents"
      on storage.objects for select to authenticated
      using (
        bucket_id='carrier-documents'
        and public.has_role('pricing_desk','finance','admin')
      );
  end if;
end
$$;

-- RLS is read-only for clients. Mutations go through role-checked RPCs and
-- the upload server action, which uses the service role after checking the user.
alter table public.carrier_contacts enable row level security;
alter table public.carrier_tariffs enable row level security;
alter table public.carrier_tariff_brackets enable row level security;
alter table public.carrier_surcharges enable row level security;
alter table public.carrier_documents enable row level security;

revoke all on public.carrier_contacts, public.carrier_tariffs,
  public.carrier_tariff_brackets, public.carrier_surcharges,
  public.carrier_documents from anon, authenticated;
grant select on public.carrier_contacts, public.carrier_tariffs,
  public.carrier_tariff_brackets, public.carrier_surcharges,
  public.carrier_documents to authenticated;
grant all on public.carrier_contacts, public.carrier_tariffs,
  public.carrier_tariff_brackets, public.carrier_surcharges,
  public.carrier_documents to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='carrier_contacts' and policyname='commercial staff read carrier contacts') then
    create policy "commercial staff read carrier contacts"
      on public.carrier_contacts for select to authenticated
      using (public.has_role('pricing_desk','finance','admin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='carrier_tariffs' and policyname='commercial staff read carrier tariffs') then
    create policy "commercial staff read carrier tariffs"
      on public.carrier_tariffs for select to authenticated
      using (public.has_role('pricing_desk','finance','admin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='carrier_tariff_brackets' and policyname='commercial staff read tariff brackets') then
    create policy "commercial staff read tariff brackets"
      on public.carrier_tariff_brackets for select to authenticated
      using (public.has_role('pricing_desk','finance','admin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='carrier_surcharges' and policyname='commercial staff read carrier surcharges') then
    create policy "commercial staff read carrier surcharges"
      on public.carrier_surcharges for select to authenticated
      using (public.has_role('pricing_desk','finance','admin'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='carrier_documents' and policyname='commercial staff read carrier documents') then
    create policy "commercial staff read carrier documents"
      on public.carrier_documents for select to authenticated
      using (public.has_role('pricing_desk','finance','admin'));
  end if;
end
$$;

create or replace function public.save_carrier_profile(
  p_carrier_id uuid,
  p_legal_name text,
  p_iata_airline_code text,
  p_icao_code text,
  p_country_code text,
  p_website_url text,
  p_cargo_account_reference text,
  p_contract_reference text,
  p_settlement_terms text,
  p_commercial_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('pricing_desk','admin') then
    raise exception 'Not authorised to manage airline profiles';
  end if;
  if p_country_code is null or length(trim(p_country_code)) <> 2 then
    raise exception 'Country code must contain two letters';
  end if;
  if p_iata_airline_code is not null and length(trim(p_iata_airline_code)) > 3 then
    raise exception 'IATA airline code must contain no more than three characters';
  end if;
  if p_icao_code is not null and length(trim(p_icao_code)) <> 4 then
    raise exception 'ICAO code must contain four characters';
  end if;

  update public.carriers
  set legal_name = nullif(trim(p_legal_name),''),
      iata_airline_code = nullif(upper(trim(p_iata_airline_code)),''),
      icao_code = nullif(upper(trim(p_icao_code)),''),
      country_code = upper(trim(p_country_code)),
      website_url = nullif(trim(p_website_url),''),
      cargo_account_reference = nullif(trim(p_cargo_account_reference),''),
      contract_reference = nullif(trim(p_contract_reference),''),
      settlement_terms = nullif(trim(p_settlement_terms),''),
      commercial_notes = nullif(trim(p_commercial_notes),''),
      updated_at = now()
  where id = p_carrier_id
    and carrier_type = 'airline';

  if not found then
    raise exception 'Airline carrier not found';
  end if;
  return p_carrier_id;
end
$$;
revoke all on function public.save_carrier_profile(uuid,text,text,text,text,text,text,text,text,text)
  from public, anon;
grant execute on function public.save_carrier_profile(uuid,text,text,text,text,text,text,text,text,text)
  to authenticated, service_role;

create or replace function public.save_carrier_contact(
  p_contact_id uuid,
  p_carrier_id uuid,
  p_contact_type text,
  p_contact_name text,
  p_job_title text,
  p_email text,
  p_phone text,
  p_station_iata text,
  p_notes text,
  p_is_primary boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.has_role('pricing_desk','admin') then
    raise exception 'Not authorised to manage airline contacts';
  end if;
  if not exists (select 1 from public.carriers where id=p_carrier_id and carrier_type='airline') then
    raise exception 'Airline not found';
  end if;
  if p_contact_type not in ('sales','cargo_operations','station_operations','accounts','claims','other') then
    raise exception 'Invalid contact type';
  end if;
  if nullif(trim(p_contact_name),'') is null then
    raise exception 'Contact name is required';
  end if;

  if coalesce(p_is_primary,false) then
    update public.carrier_contacts
    set is_primary=false, updated_at=now()
    where carrier_id=p_carrier_id and contact_type=p_contact_type
      and (p_contact_id is null or id<>p_contact_id);
  end if;

  if p_contact_id is null then
    insert into public.carrier_contacts(
      carrier_id,contact_type,contact_name,job_title,email,phone,station_iata,notes,is_primary,created_by
    ) values (
      p_carrier_id,p_contact_type,trim(p_contact_name),nullif(trim(p_job_title),''),
      nullif(trim(p_email),''),nullif(trim(p_phone),''),nullif(upper(trim(p_station_iata)),''),
      nullif(trim(p_notes),''),coalesce(p_is_primary,false),auth.uid()
    )
    returning id into v_id;
  else
    update public.carrier_contacts
    set contact_type=p_contact_type,
        contact_name=trim(p_contact_name),
        job_title=nullif(trim(p_job_title),''),
        email=nullif(trim(p_email),''),
        phone=nullif(trim(p_phone),''),
        station_iata=nullif(upper(trim(p_station_iata)),''),
        notes=nullif(trim(p_notes),''),
        is_primary=coalesce(p_is_primary,false),
        updated_at=now()
    where id=p_contact_id and carrier_id=p_carrier_id
    returning id into v_id;
    if v_id is null then raise exception 'Airline contact not found'; end if;
  end if;
  return v_id;
end
$$;
revoke all on function public.save_carrier_contact(uuid,uuid,text,text,text,text,text,text,text,boolean)
  from public, anon;
grant execute on function public.save_carrier_contact(uuid,uuid,text,text,text,text,text,text,text,boolean)
  to authenticated, service_role;

create or replace function public.create_carrier_tariff(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tariff_id uuid;
  v_bracket jsonb;
  v_surcharge jsonb;
  v_carrier_id uuid;
  v_origin text;
  v_destination text;
  v_currency text;
begin
  if not public.has_role('pricing_desk','admin') then
    raise exception 'Not authorised to create airline tariffs';
  end if;
  v_carrier_id := (p_payload->>'carrier_id')::uuid;
  v_origin := upper(trim(p_payload->>'origin_iata'));
  v_destination := upper(trim(p_payload->>'destination_iata'));
  v_currency := upper(coalesce(p_payload->>'currency','NGN'));

  if not exists (select 1 from public.carriers where id=v_carrier_id and carrier_type='airline') then
    raise exception 'Select a registered airline';
  end if;
  if v_origin is null or v_destination is null or v_origin=v_destination then
    raise exception 'Choose different origin and destination airports';
  end if;
  if not exists(select 1 from public.airport_hubs where iata_code=v_origin and is_active)
     or not exists(select 1 from public.airport_hubs where iata_code=v_destination and is_active) then
    raise exception 'The selected airports must be active airport hubs';
  end if;
  if v_currency not in ('NGN','USD','EUR','GBP') then
    raise exception 'Unsupported tariff currency';
  end if;
  if coalesce(jsonb_array_length(p_payload->'brackets'),0)=0 then
    raise exception 'Add at least one airline weight bracket';
  end if;
  if (p_payload->>'effective_to') is not null
     and (p_payload->>'effective_to')::date < (p_payload->>'effective_from')::date then
    raise exception 'Tariff end date cannot precede its start date';
  end if;

  insert into public.carrier_tariffs(
    carrier_id,tariff_name,rate_reference,origin_iata,destination_iata,
    commodity,service_level,rate_type,currency,minimum_charge,vat_included,
    effective_from,effective_to,source_reference,created_by
  ) values (
    v_carrier_id,
    trim(p_payload->>'tariff_name'),
    nullif(trim(p_payload->>'rate_reference'),''),
    v_origin,v_destination,
    coalesce(p_payload->>'commodity','general'),
    coalesce(p_payload->>'service_level','standard'),
    coalesce(p_payload->>'rate_type','contract'),
    v_currency,
    coalesce(nullif(p_payload->>'minimum_charge','')::numeric,0),
    nullif(p_payload->>'vat_included','')::boolean,
    (p_payload->>'effective_from')::date,
    nullif(p_payload->>'effective_to','')::date,
    nullif(trim(p_payload->>'source_reference'),''),
    auth.uid()
  )
  returning id into v_tariff_id;

  for v_bracket in
    select value from jsonb_array_elements(coalesce(p_payload->'brackets','[]'::jsonb))
  loop
    insert into public.carrier_tariff_brackets(
      tariff_id,rate_class,min_weight_kg,max_weight_kg,pricing_method,
      flat_fee,base_fee,per_kg_fee,minimum_charge,notes
    ) values (
      v_tariff_id,
      upper(coalesce(nullif(trim(v_bracket->>'rate_class'),''),'N')),
      coalesce(nullif(v_bracket->>'min_weight_kg','')::numeric,0),
      nullif(v_bracket->>'max_weight_kg','')::numeric,
      v_bracket->>'pricing_method',
      coalesce(nullif(v_bracket->>'flat_fee','')::numeric,0),
      coalesce(nullif(v_bracket->>'base_fee','')::numeric,0),
      coalesce(nullif(v_bracket->>'per_kg_fee','')::numeric,0),
      coalesce(nullif(v_bracket->>'minimum_charge','')::numeric,0),
      nullif(trim(v_bracket->>'notes'),'')
    );
  end loop;

  for v_surcharge in
    select value from jsonb_array_elements(coalesce(p_payload->'surcharges','[]'::jsonb))
  loop
    insert into public.carrier_surcharges(
      tariff_id,code,name,calculation_basis,amount,currency,
      minimum_amount,maximum_amount,is_mandatory,conditions,effective_from,effective_to
    ) values (
      v_tariff_id,
      upper(trim(v_surcharge->>'code')),
      trim(v_surcharge->>'name'),
      v_surcharge->>'calculation_basis',
      coalesce(nullif(v_surcharge->>'amount','')::numeric,0),
      v_currency,
      nullif(v_surcharge->>'minimum_amount','')::numeric,
      nullif(v_surcharge->>'maximum_amount','')::numeric,
      coalesce(nullif(v_surcharge->>'is_mandatory','')::boolean,false),
      nullif(trim(v_surcharge->>'conditions'),''),
      nullif(v_surcharge->>'effective_from','')::date,
      nullif(v_surcharge->>'effective_to','')::date
    );
  end loop;

  insert into public.audit_logs(actor_id,action,entity_id,metadata)
  values (
    auth.uid(),'carrier_tariff_created',v_tariff_id,
    jsonb_build_object('carrier_id',v_carrier_id,'route',v_origin||'-'||v_destination,'currency',v_currency)
  );
  return v_tariff_id;
end
$$;
revoke all on function public.create_carrier_tariff(jsonb) from public, anon;
grant execute on function public.create_carrier_tariff(jsonb) to authenticated, service_role;

create or replace function public.set_carrier_tariff_status(
  p_tariff_id uuid,
  p_status text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tariff public.carrier_tariffs;
begin
  if p_status not in ('pending_approval','approved','rejected') then
    raise exception 'Unsupported tariff status transition';
  end if;

  if p_status='pending_approval' then
    if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  else
    if not public.has_role('admin') then raise exception 'Only an administrator can approve or reject airline tariffs'; end if;
  end if;

  select * into v_tariff
  from public.carrier_tariffs
  where id=p_tariff_id
  for update;

  if not found then raise exception 'Airline tariff not found'; end if;

  if p_status='pending_approval' then
    if v_tariff.status not in ('draft','rejected') then
      raise exception 'Only draft or rejected tariffs can be submitted for approval';
    end if;
    if not exists (
      select 1 from public.carrier_documents d
      where d.carrier_id=v_tariff.carrier_id
        and (d.tariff_id=v_tariff.id or d.tariff_id is null)
        and d.document_type in ('tariff_sheet','contract','surcharge_sheet')
    ) then
      raise exception 'Upload the airline tariff sheet, contract or surcharge sheet before submitting this tariff for approval';
    end if;
  elsif p_status='approved' then
    if v_tariff.status<>'pending_approval' then raise exception 'Only submitted tariffs can be approved'; end if;
    if not exists (
      select 1 from public.carrier_documents d
      where d.carrier_id=v_tariff.carrier_id
        and (d.tariff_id=v_tariff.id or d.tariff_id is null)
        and d.document_type in ('tariff_sheet','contract','surcharge_sheet')
        and d.verification_status='verified'
    ) then
      raise exception 'At least one source document must be verified before this tariff can be approved';
    end if;
  elsif p_status='rejected' then
    if v_tariff.status<>'pending_approval' then raise exception 'Only submitted tariffs can be rejected'; end if;
    if nullif(trim(p_note),'') is null then raise exception 'Provide a reason for rejecting this tariff'; end if;
  end if;

  update public.carrier_tariffs
  set status=p_status,
      approval_note=nullif(trim(p_note),''),
      approved_by=case when p_status='approved' then auth.uid() else approved_by end,
      approved_at=case when p_status='approved' then now() else approved_at end,
      updated_at=now()
  where id=p_tariff_id;

  insert into public.audit_logs(actor_id,action,entity_id,metadata)
  values (
    auth.uid(),'carrier_tariff_status_changed',p_tariff_id,
    jsonb_build_object('from',v_tariff.status,'to',p_status,'note',p_note)
  );
end
$$;
revoke all on function public.set_carrier_tariff_status(uuid,text,text) from public, anon;
grant execute on function public.set_carrier_tariff_status(uuid,text,text) to authenticated, service_role;

create or replace function public.set_carrier_document_status(
  p_document_id uuid,
  p_status text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'Only an administrator can verify airline source documents';
  end if;
  if p_status not in ('verified','rejected') then
    raise exception 'Unsupported document verification status';
  end if;
  update public.carrier_documents
  set verification_status=p_status,
      verification_note=nullif(trim(p_note),''),
      verified_by=auth.uid(),
      verified_at=now()
  where id=p_document_id and verification_status='pending';
  if not found then raise exception 'Pending airline document not found'; end if;

  insert into public.audit_logs(actor_id,action,entity_id,metadata)
  values (auth.uid(),'carrier_document_'||p_status,p_document_id,jsonb_build_object('note',p_note));
end
$$;
revoke all on function public.set_carrier_document_status(uuid,text,text) from public, anon;
grant execute on function public.set_carrier_document_status(uuid,text,text) to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['carrier_contacts','carrier_tariffs'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I',t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()',t);
  end loop;
end
$$;

notify pgrst, 'reload schema';

commit;
