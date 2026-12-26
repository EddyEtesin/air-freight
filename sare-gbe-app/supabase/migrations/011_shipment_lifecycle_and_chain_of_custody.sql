-- 011_shipment_lifecycle_and_chain_of_custody.sql
-- Adds one append-only event ledger for each shipment. Existing RFQ, shipment,
-- manifest, payment and audit records are retained and extended in place.

begin;

create table if not exists public.shipment_events (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id) on delete restrict,
  event_type text not null check (event_type in (
    'booking_created',
    'origin_received',
    'cargo_verified',
    'cargo_held',
    'manifest_assigned',
    'airline_handover',
    'flight_departed',
    'flight_arrived',
    'destination_received',
    'ready_for_collection',
    'out_for_delivery',
    'delivered',
    'exception_reported',
    'exception_resolved',
    'shipment_note'
  )),
  description text not null,
  public_description text,
  location_iata text references public.airport_hubs(iata_code),
  location_name text,
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now(),
  actor_id uuid references auth.users(id),
  actor_name text,
  actor_role text,
  from_party_name text,
  from_party_type text check (from_party_type is null or from_party_type in (
    'shipper','sare_gbe','airline','ground_handler','delivery_partner','recipient','other'
  )),
  to_party_name text,
  to_party_type text check (to_party_type is null or to_party_type in (
    'shipper','sare_gbe','airline','ground_handler','delivery_partner','recipient','other'
  )),
  cargo_condition text check (cargo_condition is null or cargo_condition in (
    'good','damaged','wet','tampered','incomplete','other','not_checked'
  )),
  package_count integer check (package_count is null or package_count > 0),
  evidence_path text,
  public_visibility boolean not null default false,
  event_source text not null default 'staff'
    check (event_source in ('staff','system','integration')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists shipment_events_timeline_idx
  on public.shipment_events(shipment_id, occurred_at, recorded_at);

create index if not exists shipment_events_public_timeline_idx
  on public.shipment_events(shipment_id, occurred_at)
  where public_visibility = true;

alter table public.flight_manifests
  add column if not exists arrived_at timestamptz,
  add column if not exists arrival_notes text;

-- Evidence is private. The app issues short-lived signed URLs to authorised staff.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values (
  'shipment-evidence',
  'shipment-evidence',
  false,
  10485760,
  array['application/pdf','image/jpeg','image/png']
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
      and policyname='operations staff read shipment evidence'
  ) then
    create policy "operations staff read shipment evidence"
      on storage.objects for select to authenticated
      using (
        bucket_id='shipment-evidence'
        and public.has_role('ops_agent','admin')
      );
  end if;
end
$$;

alter table public.shipment_events enable row level security;
revoke all on public.shipment_events from anon, authenticated;
grant select on public.shipment_events to authenticated;
grant all on public.shipment_events to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='shipment_events'
      and policyname='operations staff read shipment events'
  ) then
    create policy "operations staff read shipment events"
      on public.shipment_events for select to authenticated
      using (public.has_role('ops_agent','finance','admin'));
  end if;
end
$$;

create or replace function public.block_shipment_event_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Shipment events are permanent. Record a new event to correct or supplement history.';
end
$$;

drop trigger if exists shipment_events_immutable on public.shipment_events;
create trigger shipment_events_immutable
before update or delete on public.shipment_events
for each row execute function public.block_shipment_event_change();

drop trigger if exists audit_shipment_events on public.shipment_events;
create trigger audit_shipment_events
after insert on public.shipment_events
for each row execute function public.capture_row_audit();

create or replace function public.append_shipment_state_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_type text;
  v_description text;
  v_public_description text;
  v_location text;
  v_location_name text;
  v_flight_number text;
  v_manifest_number text;
  v_occurred_at timestamptz := now();
  v_actor_id uuid;
  v_actor_name text;
  v_actor_role text;
begin
  if tg_op = 'INSERT' then
    v_actor_id := coalesce(auth.uid(), new.created_by);
    v_event_type := 'booking_created';
    if new.rfq_id is not null then
      v_description := 'Payment was confirmed and the air waybill was issued.';
      v_public_description := 'Your shipment has been booked and an air waybill has been issued.';
    else
      v_description := 'A shipment record and air waybill were created by staff.';
      v_public_description := 'Your shipment has been registered.';
    end if;
    v_location := new.origin_iata;
  elsif new.cargo_status is distinct from old.cargo_status then
    v_actor_id := coalesce(auth.uid(), new.verified_by, new.created_by);
    case new.cargo_status::text
      when 'verified' then
        v_event_type := 'cargo_verified';
        v_description := 'Cargo inspection and weight verification were completed.';
        v_public_description := 'Cargo has been checked and accepted at the origin terminal.';
        v_location := new.origin_iata;
      when 'held' then
        v_event_type := 'cargo_held';
        v_description := 'Cargo was placed on hold pending review or adjustment.';
        v_public_description := 'Your shipment requires an additional operational review.';
        v_location := new.origin_iata;
      when 'manifested' then
        v_event_type := 'manifest_assigned';
        v_description := 'Cargo was assigned to a flight manifest.';
        v_public_description := 'Your shipment has been prepared for its scheduled flight.';
        v_location := new.origin_iata;
      when 'in_transit' then
        v_event_type := 'flight_departed';
        v_description := 'The flight carrying this shipment was dispatched.';
        v_public_description := 'Your shipment has departed the origin airport.';
        v_location := new.origin_iata;
      when 'arrived' then
        v_event_type := 'flight_arrived';
        v_description := 'The shipment flight was recorded as arrived at destination.';
        v_public_description := 'Your shipment flight has arrived at the destination airport.';
        v_location := new.destination_iata;
      when 'delivered' then
        v_event_type := 'delivered';
        v_description := 'Shipment delivery or collection was completed.';
        v_public_description := 'Your shipment has been delivered or collected successfully.';
        v_location := new.destination_iata;
      else
        return new;
    end case;

    if new.manifest_id is not null then
      select m.flight_number, m.manifest_number,
             case when new.cargo_status = 'arrived' then coalesce(m.arrived_at, now())
                  when new.cargo_status = 'in_transit' then coalesce(m.dispatched_at, now())
                  else now() end
        into v_flight_number, v_manifest_number, v_occurred_at
      from public.flight_manifests m
      where m.id = new.manifest_id;
    end if;
  else
    return new;
  end if;

  select p.full_name, p.role::text
    into v_actor_name, v_actor_role
  from public.profiles p
  where p.id = v_actor_id;

  if v_location is not null then
    select h.name || ', ' || h.city
      into v_location_name
    from public.airport_hubs h
    where h.iata_code = v_location;
  end if;

  insert into public.shipment_events(
    shipment_id,event_type,description,public_description,
    location_iata,location_name,occurred_at,
    actor_id,actor_name,actor_role,event_source,public_visibility,metadata,
    from_party_name,from_party_type,to_party_name,to_party_type,
    evidence_path
  ) values (
    new.id,v_event_type,v_description,v_public_description,
    v_location,v_location_name,v_occurred_at,
    v_actor_id,coalesce(v_actor_name,'System'),v_actor_role,
    case when v_actor_id is null then 'system' else 'staff' end,
    true,
    jsonb_strip_nulls(jsonb_build_object(
      'cargo_status',new.cargo_status::text,
      'flight_number',v_flight_number,
      'manifest_number',v_manifest_number,
      'recipient_name',case when v_event_type='delivered' then new.recipient_name end,
      'delivery_evidence_path',case when v_event_type='delivered' then new.pod_path end
    )),
    case when v_event_type='flight_departed' then 'Origin cargo operations' end,
    case when v_event_type='flight_departed' then 'sare_gbe' end,
    case when v_event_type='delivered' then new.recipient_name end,
    case when v_event_type='delivered' then 'recipient' end,
    case when v_event_type='delivered' then new.pod_path end
  );

  return new;
end
$$;

drop trigger if exists shipment_events_on_insert on public.shipments;
create trigger shipment_events_on_insert
after insert on public.shipments
for each row execute function public.append_shipment_state_event();

drop trigger if exists shipment_events_on_status_change on public.shipments;
create trigger shipment_events_on_status_change
after update of cargo_status on public.shipments
for each row execute function public.append_shipment_state_event();

-- A shipment cannot move into verification until its physical receipt is recorded.
create or replace function public.require_origin_receipt_before_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.cargo_status = 'awaiting_verification'
     and new.cargo_status in ('verified','held')
     and not exists (
       select 1 from public.shipment_events e
       where e.shipment_id = new.id
         and e.event_type = 'origin_received'
     ) then
    raise exception 'Record the origin cargo receipt and receiving party before verifying this shipment.';
  end if;
  return new;
end
$$;

drop trigger if exists require_origin_receipt_before_verification on public.shipments;
create trigger require_origin_receipt_before_verification
before update of cargo_status on public.shipments
for each row execute function public.require_origin_receipt_before_verification();

create or replace function public.record_shipment_handover(
  p_shipment_id uuid,
  p_event_type text,
  p_location_iata text,
  p_from_party_name text,
  p_from_party_type text,
  p_to_party_name text,
  p_to_party_type text,
  p_cargo_condition text,
  p_package_count integer default null,
  p_notes text default null,
  p_evidence_path text default null,
  p_occurred_at timestamptz default now(),
  p_public_visibility boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shipments;
  v_event_id uuid;
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_actor_role text;
  v_location_name text;
  v_public_description text;
  v_description text;
begin
  if not public.has_role('ops_agent','admin') then
    raise exception 'Not authorised to record shipment handovers';
  end if;

  if p_event_type not in ('origin_received','airline_handover','destination_received') then
    raise exception 'Unsupported custody handover type';
  end if;
  if nullif(trim(p_from_party_name),'') is null
     or nullif(trim(p_to_party_name),'') is null
     or not coalesce(p_from_party_type = any(array['shipper','sare_gbe','airline','ground_handler','delivery_partner','recipient','other']),false)
     or not coalesce(p_to_party_type = any(array['shipper','sare_gbe','airline','ground_handler','delivery_partner','recipient','other']),false) then
    raise exception 'Provide the releasing and receiving parties and their roles';
  end if;
  if not coalesce(p_cargo_condition = any(array['good','damaged','wet','tampered','incomplete','other','not_checked']),false) then
    raise exception 'Select the cargo condition at handover';
  end if;
  if p_occurred_at is null or p_occurred_at > now() + interval '5 minutes' then
    raise exception 'The handover time cannot be in the future';
  end if;
  if p_package_count is not null and p_package_count <= 0 then
    raise exception 'Package count must be greater than zero';
  end if;
  if p_evidence_path is not null and split_part(p_evidence_path,'/',1) <> p_shipment_id::text then
    raise exception 'Invalid shipment evidence path';
  end if;

  select * into s
  from public.shipments
  where id = p_shipment_id
  for update;
  if not found then raise exception 'Shipment not found'; end if;

  if not exists(select 1 from public.airport_hubs h where h.iata_code=upper(p_location_iata) and h.is_active) then
    raise exception 'Select an active airport hub as the handover location';
  end if;

  if p_event_type='origin_received' and s.cargo_status not in ('awaiting_verification','held') then
    raise exception 'Origin receipt must be recorded before cargo verification';
  end if;
  if p_event_type='airline_handover' and s.cargo_status<>'manifested' then
    raise exception 'Cargo must be assigned to a flight manifest before airline handover';
  end if;
  if p_event_type='destination_received' and s.cargo_status<>'arrived' then
    raise exception 'The flight must arrive before destination receipt can be recorded';
  end if;

  select p.full_name,p.role::text
    into v_actor_name,v_actor_role
  from public.profiles p where p.id=v_actor_id;

  select h.name || ', ' || h.city
    into v_location_name
  from public.airport_hubs h where h.iata_code=upper(p_location_iata);

  v_public_description := case p_event_type
    when 'origin_received' then 'Your cargo was received at the origin terminal.'
    when 'airline_handover' then 'Your cargo was handed over to the airline for the booked flight.'
    when 'destination_received' then 'Your cargo was received at the destination terminal.'
  end;

  v_description := v_public_description;
  if nullif(trim(p_notes),'') is not null then
    v_description := v_description || ' Staff note: ' || trim(p_notes);
  end if;

  insert into public.shipment_events(
    shipment_id,event_type,description,public_description,location_iata,location_name,
    occurred_at,actor_id,actor_name,actor_role,
    from_party_name,from_party_type,to_party_name,to_party_type,
    cargo_condition,package_count,evidence_path,public_visibility,event_source,metadata
  ) values (
    s.id,p_event_type,v_description,v_public_description,upper(p_location_iata),v_location_name,
    p_occurred_at,v_actor_id,coalesce(v_actor_name,'Staff member'),v_actor_role,
    trim(p_from_party_name),p_from_party_type,trim(p_to_party_name),p_to_party_type,
    p_cargo_condition,p_package_count,p_evidence_path,p_public_visibility,'staff',
    jsonb_strip_nulls(jsonb_build_object('notes',nullif(trim(p_notes),''),'receiver_confirmed',true))
  )
  returning id into v_event_id;

  return v_event_id;
end
$$;

revoke all on function public.record_shipment_handover(uuid,text,text,text,text,text,text,text,integer,text,text,timestamptz,boolean)
  from public,anon;
grant execute on function public.record_shipment_handover(uuid,text,text,text,text,text,text,text,integer,text,text,timestamptz,boolean)
  to authenticated,service_role;

create or replace function public.record_shipment_operational_event(
  p_shipment_id uuid,
  p_event_type text,
  p_description text,
  p_location_iata text default null,
  p_severity text default null,
  p_evidence_path text default null,
  p_occurred_at timestamptz default now(),
  p_public_visibility boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shipments;
  v_event_id uuid;
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_actor_role text;
  v_location_name text;
begin
  if not public.has_role('ops_agent','admin') then
    raise exception 'Not authorised to record shipment events';
  end if;
  if p_event_type not in ('ready_for_collection','out_for_delivery','exception_reported','exception_resolved','shipment_note') then
    raise exception 'Unsupported operational event type';
  end if;
  if nullif(trim(p_description),'') is null then
    raise exception 'Provide a description for this shipment event';
  end if;
  if p_event_type in ('exception_reported','exception_resolved')
     and not coalesce(p_severity = any(array['low','medium','high','critical']),false) then
    raise exception 'Select an exception severity';
  end if;
  if p_occurred_at is null or p_occurred_at > now() + interval '5 minutes' then
    raise exception 'The event time cannot be in the future';
  end if;
  if p_evidence_path is not null and split_part(p_evidence_path,'/',1) <> p_shipment_id::text then
    raise exception 'Invalid shipment evidence path';
  end if;

  select * into s from public.shipments where id=p_shipment_id for update;
  if not found then raise exception 'Shipment not found'; end if;
  if s.cargo_status<>'arrived' and p_event_type in ('ready_for_collection','out_for_delivery') then
    raise exception 'Cargo must be recorded as arrived before collection or delivery can be arranged';
  end if;

  if p_event_type='out_for_delivery'
     and not exists(select 1 from public.shipment_events e where e.shipment_id=s.id and e.event_type='destination_received') then
    raise exception 'Record destination custody receipt before sending cargo out for delivery';
  end if;
  if p_event_type='ready_for_collection'
     and not exists(select 1 from public.shipment_events e where e.shipment_id=s.id and e.event_type='destination_received') then
    raise exception 'Record destination custody receipt before making cargo ready for collection';
  end if;
  if p_event_type='exception_resolved'
     and not exists(select 1 from public.shipment_events e where e.shipment_id=s.id and e.event_type='exception_reported') then
    raise exception 'There is no reported exception to resolve for this shipment';
  end if;

  if p_location_iata is not null then
    select h.name || ', ' || h.city into v_location_name
    from public.airport_hubs h where h.iata_code=upper(p_location_iata) and h.is_active;
    if v_location_name is null then raise exception 'Select an active airport hub'; end if;
  end if;

  if p_event_type='out_for_delivery' and s.rfq_id is not null then
    update public.rfqs set status='OUT_FOR_DELIVERY'
    where id=s.rfq_id and status='ARRIVED_DESTINATION';
    if not found and not exists(select 1 from public.rfqs where id=s.rfq_id and status='OUT_FOR_DELIVERY') then
      raise exception 'Shipment RFQ is not at the destination delivery stage';
    end if;
  end if;

  select p.full_name,p.role::text into v_actor_name,v_actor_role
  from public.profiles p where p.id=v_actor_id;

  insert into public.shipment_events(
    shipment_id,event_type,description,public_description,location_iata,location_name,
    occurred_at,actor_id,actor_name,actor_role,evidence_path,public_visibility,event_source,metadata
  ) values (
    s.id,p_event_type,trim(p_description),
    case when p_event_type='ready_for_collection' then 'Your shipment is ready for collection.'
         when p_event_type='out_for_delivery' then 'Your shipment is out for delivery.'
         when p_event_type='exception_reported' then 'There is an operational update affecting your shipment.'
         when p_event_type='exception_resolved' then 'The operational issue affecting your shipment has been resolved.'
         else null end,
    upper(p_location_iata),v_location_name,p_occurred_at,
    v_actor_id,coalesce(v_actor_name,'Staff member'),v_actor_role,
    p_evidence_path,p_public_visibility,'staff',
    jsonb_strip_nulls(jsonb_build_object('severity',p_severity))
  )
  returning id into v_event_id;

  if p_event_type='out_for_delivery' and s.rfq_id is not null then
    insert into public.shipment_milestones(rfq_id,status)
    values(s.rfq_id,'OUT_FOR_DELIVERY');
  end if;

  return v_event_id;
end
$$;

revoke all on function public.record_shipment_operational_event(uuid,text,text,text,text,text,timestamptz,boolean)
  from public,anon;
grant execute on function public.record_shipment_operational_event(uuid,text,text,text,text,text,timestamptz,boolean)
  to authenticated,service_role;

create or replace function public.complete_shipment_delivery(
  p_shipment_id uuid,
  p_recipient_name text,
  p_delivery_method text,
  p_location_iata text,
  p_evidence_path text,
  p_signature_path text default null,
  p_notes text default null,
  p_occurred_at timestamptz default now(),
  p_public_visibility boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shipments;
  v_location_name text;
  v_event_id uuid;
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_actor_role text;
begin
  if not public.has_role('ops_agent','admin') then
    raise exception 'Not authorised to complete shipment delivery';
  end if;
  if nullif(trim(p_recipient_name),'') is null then raise exception 'Recipient name is required'; end if;
  if p_delivery_method not in ('customer_collection','door_delivery') then raise exception 'Select collection or door delivery'; end if;
  if nullif(trim(p_evidence_path),'') is null
     or split_part(p_evidence_path,'/',1) <> p_shipment_id::text then
    raise exception 'Proof of delivery is required';
  end if;
  if p_signature_path is not null and split_part(p_signature_path,'/',1) <> p_shipment_id::text then
    raise exception 'Invalid signature evidence path';
  end if;
  if p_occurred_at is null or p_occurred_at > now() + interval '5 minutes' then raise exception 'Delivery time cannot be in the future'; end if;

  select * into s from public.shipments where id=p_shipment_id for update;
  if not found then raise exception 'Shipment not found'; end if;
  if s.cargo_status<>'arrived' then raise exception 'Only cargo received at destination can be delivered'; end if;
  if not exists(select 1 from public.shipment_events e where e.shipment_id=s.id and e.event_type='destination_received') then
    raise exception 'Record destination custody receipt before delivery';
  end if;

  if p_delivery_method='customer_collection'
     and not exists(select 1 from public.shipment_events e where e.shipment_id=s.id and e.event_type='ready_for_collection') then
    raise exception 'Record that the shipment is ready for collection before completing collection';
  end if;
  if p_delivery_method='door_delivery'
     and not exists(select 1 from public.shipment_events e where e.shipment_id=s.id and e.event_type='out_for_delivery') then
    raise exception 'Record the out-for-delivery event before completing delivery';
  end if;

  select h.name || ', ' || h.city into v_location_name
  from public.airport_hubs h where h.iata_code=upper(p_location_iata) and h.is_active;
  if v_location_name is null then raise exception 'Select an active delivery location'; end if;

  update public.shipments
  set recipient_name=trim(p_recipient_name),
      pod_path=p_evidence_path,
      signature_path=p_signature_path,
      cargo_status='delivered',
      updated_at=now()
  where id=s.id;

  if s.rfq_id is not null then
    update public.rfqs set status='OUT_FOR_DELIVERY'
    where id=s.rfq_id and status='ARRIVED_DESTINATION';

    update public.rfqs set status='DELIVERED'
    where id=s.rfq_id and status='OUT_FOR_DELIVERY';

    if not found then
      raise exception 'Shipment RFQ could not be moved to delivered status';
    end if;

    insert into public.shipment_milestones(rfq_id,status)
    values(s.rfq_id,'DELIVERED');
  end if;

  select p.full_name,p.role::text into v_actor_name,v_actor_role
  from public.profiles p where p.id=v_actor_id;

  insert into public.shipment_events(
    shipment_id,event_type,description,public_description,location_iata,location_name,
    occurred_at,actor_id,actor_name,actor_role,
    from_party_name,from_party_type,to_party_name,to_party_type,
    cargo_condition,evidence_path,public_visibility,event_source,metadata
  ) values (
    s.id,'delivered',
    'Shipment released to ' || trim(p_recipient_name) || ' by ' ||
      case when p_delivery_method='customer_collection' then 'customer collection' else 'door delivery' end ||
      case when nullif(trim(p_notes),'') is not null then '. ' || trim(p_notes) else '' end,
    case when p_delivery_method='customer_collection' then 'Your shipment was collected by the named recipient.'
         else 'Your shipment was delivered to the named recipient.' end,
    upper(p_location_iata),v_location_name,p_occurred_at,
    v_actor_id,coalesce(v_actor_name,'Staff member'),v_actor_role,
    'Sáré-gbé operations','sare_gbe',trim(p_recipient_name),'recipient',
    'good',p_evidence_path,p_public_visibility,'staff',
    jsonb_build_object('delivery_method',p_delivery_method,'signature_path',p_signature_path)
  )
  returning id into v_event_id;

  return v_event_id;
end
$$;

revoke all on function public.complete_shipment_delivery(uuid,text,text,text,text,text,text,timestamptz,boolean)
  from public,anon;
grant execute on function public.complete_shipment_delivery(uuid,text,text,text,text,text,timestamptz,boolean)
  to authenticated,service_role;

create or replace function public.record_flight_arrival(
  p_manifest_id uuid,
  p_actual_arrival_at timestamptz default now(),
  p_arrival_notes text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.flight_manifests;
  v_count integer;
begin
  if not public.has_role('ops_agent','admin') then
    raise exception 'Not authorised to record flight arrival';
  end if;
  select * into m from public.flight_manifests where id=p_manifest_id for update;
  if not found or m.status<>'dispatched' then
    raise exception 'Only a dispatched flight can be marked as arrived';
  end if;
  if p_actual_arrival_at is null or p_actual_arrival_at > now() + interval '5 minutes' then
    raise exception 'Arrival time cannot be in the future';
  end if;

  select count(*)::integer into v_count
  from public.shipments s
  where s.manifest_id=m.id and s.cargo_status='in_transit';
  if v_count=0 then raise exception 'There are no in-transit shipments on this manifest'; end if;

  update public.flight_manifests
  set status='arrived',arrived_at=p_actual_arrival_at,
      arrival_notes=nullif(trim(p_arrival_notes),''),updated_at=now()
  where id=m.id;

  update public.shipments
  set cargo_status='arrived',updated_at=now()
  where manifest_id=m.id and cargo_status='in_transit';

  update public.rfqs r
  set status='ARRIVED_DESTINATION'
  from public.shipments s
  where s.manifest_id=m.id and s.rfq_id=r.id and r.status='DEPARTED_ORIGIN';

  insert into public.shipment_milestones(rfq_id,status)
  select s.rfq_id,'ARRIVED_DESTINATION'
  from public.shipments s
  join public.rfqs r on r.id=s.rfq_id
  where s.manifest_id=m.id and r.status='ARRIVED_DESTINATION';

  return v_count;
end
$$;

revoke all on function public.record_flight_arrival(uuid,timestamptz,text)
  from public,anon;
grant execute on function public.record_flight_arrival(uuid,timestamptz,text)
  to authenticated,service_role;

-- Dispatch now requires a recorded airline custody handover for every assigned AWB.
create or replace function public.dispatch_flight(p_manifest_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.flight_manifests;
  v_count integer;
begin
  if not public.has_role('ops_agent','admin') then raise exception 'Not authorised'; end if;
  select * into m from public.flight_manifests where id=p_manifest_id for update;
  if not found or m.status not in ('scheduled','boarding') then raise exception 'Flight cannot be dispatched'; end if;
  if not exists(select 1 from public.manifest_items where manifest_id=m.id) then raise exception 'Manifest has no assigned shipments'; end if;

  if exists (
    select 1
    from public.shipments s
    join public.manifest_items mi on mi.shipment_id=s.id
    where mi.manifest_id=m.id
      and (
        s.cargo_status<>'manifested'
        or s.payment_status<>'paid'
        or exists(select 1 from public.shipment_adjustment_invoices i where i.shipment_id=s.id and i.status='pending')
        or not exists(
          select 1 from public.shipment_events e
          where e.shipment_id=s.id and e.event_type='airline_handover'
        )
      )
  ) then
    raise exception 'Every shipment must be paid, verified, free of adjustments and handed over to the airline before dispatch';
  end if;

  update public.flight_manifests
  set status='dispatched',dispatched_at=now(),updated_at=now()
  where id=m.id;

  update public.shipments
  set cargo_status='in_transit',flight_number=m.flight_number,updated_at=now()
  where manifest_id=m.id;

  update public.rfqs r
  set status='DEPARTED_ORIGIN'
  from public.shipments s
  where s.manifest_id=m.id and s.rfq_id=r.id and r.status='SCREENED_MANIFESTED';

  insert into public.shipment_milestones(rfq_id,status)
  select s.rfq_id,'DEPARTED_ORIGIN'
  from public.shipments s
  join public.rfqs r on r.id=s.rfq_id
  where s.manifest_id=m.id and r.status='DEPARTED_ORIGIN';

  return (select count(*)::integer from public.manifest_items where manifest_id=m.id);
end
$$;

revoke all on function public.dispatch_flight(uuid) from public,anon;
grant execute on function public.dispatch_flight(uuid) to authenticated,service_role;

-- Public tracking exposes only approved event summaries. It never returns party
-- names, staff identity, private notes, evidence paths, payment details or addresses.
create or replace function public.get_public_shipment_tracking(p_awb text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'awb',s.awb,
    'origin_iata',s.origin_iata,
    'destination_iata',s.destination_iata,
    'flight_number',s.flight_number,
    'status',case s.cargo_status
      when 'awaiting_verification' then 'Booking confirmed'
      when 'verified' then 'Cargo verified'
      when 'held' then 'Operational review'
      when 'manifested' then 'Prepared for flight'
      when 'in_transit' then 'In transit'
      when 'arrived' then 'Arrived at destination'
      when 'delivered' then 'Delivered'
      else 'Shipment update'
    end,
    'events',coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_type',e.event_type,
        'description',coalesce(e.public_description,e.description),
        'location_iata',e.location_iata,
        'location_name',e.location_name,
        'occurred_at',e.occurred_at
      ) order by e.occurred_at,e.recorded_at)
      from public.shipment_events e
      where e.shipment_id=s.id and e.public_visibility=true
        and e.public_description is not null
    ),'[]'::jsonb)
  )
  from public.shipments s
  where upper(s.awb)=upper(trim(p_awb))
  limit 1
$$;

revoke all on function public.get_public_shipment_tracking(text) from public;
grant execute on function public.get_public_shipment_tracking(text) to anon,authenticated;

notify pgrst, 'reload schema';

commit;
