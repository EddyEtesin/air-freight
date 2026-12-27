-- 011_shipment_lifecycle_and_chain_of_custody.sql
-- Adds an append-only shipment event ledger, controlled custody transitions,
-- flight arrival processing and a privacy-safe public tracking RPC.
-- Existing shipment, payment, milestone and audit records are preserved.

begin;

alter table public.shipments
  add column if not exists operational_status text not null default 'booked',
  add column if not exists status_before_exception text,
  add column if not exists delivered_at timestamptz,
  add column if not exists delivery_method text;

update public.shipments
set operational_status = case cargo_status::text
  when 'awaiting_verification' then 'booked'
  when 'verified' then 'verified'
  when 'held' then 'held'
  when 'manifested' then 'manifested'
  when 'in_transit' then 'in_transit'
  when 'arrived' then 'arrived'
  when 'delivered' then 'delivered'
  else 'booked'
end
where operational_status is null
   or operational_status = 'booked';

alter table public.shipments
  drop constraint if exists shipments_operational_status_check;
alter table public.shipments
  add constraint shipments_operational_status_check
  check (operational_status in (
    'booked',
    'received_at_origin',
    'verified',
    'held',
    'manifested',
    'handed_to_airline',
    'in_transit',
    'arrived',
    'received_at_destination',
    'ready_for_collection',
    'out_for_delivery',
    'delivery_attempt_failed',
    'exception',
    'delivered'
  ));

alter table public.flight_manifests
  add column if not exists actual_arrival_at timestamptz,
  add column if not exists arrival_note text;

create table if not exists public.shipment_events (
  id uuid primary key default gen_random_uuid(),
  event_no bigint generated always as identity unique,
  event_key text not null unique default gen_random_uuid()::text,
  shipment_id uuid not null references public.shipments(id) on delete restrict,
  event_type text not null check (event_type in (
    'shipment_booked',
    'cargo_received_origin',
    'cargo_verified',
    'cargo_held',
    'cargo_screened_manifested',
    'flight_manifested',
    'handover_to_airline',
    'flight_departed',
    'flight_arrived',
    'cargo_received_destination',
    'ready_for_collection',
    'out_for_delivery',
    'delivery_attempt_failed',
    'shipment_exception',
    'exception_resolved',
    'delivered'
  )),
  event_label text not null,
  event_description text,
  public_description text,
  location_iata text references public.airport_hubs(iata_code),
  location_name text,
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now(),
  actor_id uuid references auth.users(id),
  actor_name text,
  actor_role text not null default 'system',
  from_party_type text,
  from_party_name text,
  to_party_type text,
  to_party_name text,
  custody_confirmed boolean not null default false,
  cargo_condition text check (cargo_condition is null or cargo_condition in ('good','damaged','wet','tampered','incomplete','other','not_checked')),
  package_count integer check (package_count is null or package_count > 0),
  evidence_path text,
  signature_path text,
  source text not null default 'staff'
    check (source in ('staff','system','legacy_milestone')),
  public_visible boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  check (
    (source='legacy_milestone' and event_type='cargo_received_origin')
    or event_type not in ('cargo_received_origin','handover_to_airline','cargo_received_destination')
    or (
      nullif(trim(from_party_name),'') is not null
      and nullif(trim(to_party_name),'') is not null
      and custody_confirmed
    )
  )
);

create index if not exists shipment_events_timeline_idx
  on public.shipment_events(shipment_id, occurred_at, event_no);
create index if not exists shipment_events_public_idx
  on public.shipment_events(shipment_id, occurred_at, event_no)
  where public_visible = true;
create index if not exists shipment_events_type_idx
  on public.shipment_events(event_type, occurred_at desc);

alter table public.shipment_events enable row level security;
revoke all on public.shipment_events from anon, authenticated;
grant select on public.shipment_events to authenticated;
grant all on public.shipment_events to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename='shipment_events'
      and policyname='operations staff read shipment events'
  ) then
    create policy "operations staff read shipment events"
      on public.shipment_events for select to authenticated
      using (public.has_role('ops_agent','pricing_desk','finance','admin'));
  end if;
end
$$;

-- Shipment evidence is private. Staff obtain short-lived signed URLs through a
-- permission-checked server action rather than exposing storage paths publicly.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values (
  'shipment-evidence',
  'shipment-evidence',
  false,
  15728640,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set public=false,
    file_size_limit=excluded.file_size_limit,
    allowed_mime_types=excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='storage'
      and tablename='objects'
      and policyname='operations staff read shipment evidence'
  ) then
    create policy "operations staff read shipment evidence"
      on storage.objects for select to authenticated
      using (
        bucket_id='shipment-evidence'
        and public.has_role('ops_agent','finance','admin')
      );
  end if;
end
$$;

-- Events are permanent. An incorrect event is corrected with a subsequent event.
create or replace function public.prevent_shipment_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Shipment events are immutable. Record a correction as a new event.';
end
$$;

drop trigger if exists shipment_events_immutable on public.shipment_events;
create trigger shipment_events_immutable
before update or delete on public.shipment_events
for each row execute function public.prevent_shipment_event_mutation();

-- Backfill actual legacy milestone timestamps. This does not invent handover
-- events or claim that a physical custody acceptance was recorded historically.
insert into public.shipment_events(
  event_key, shipment_id, event_type, event_label, event_description,
  public_description, occurred_at, recorded_at, actor_role, source,
  public_visible, metadata
)
select
  'legacy-milestone:' || m.id::text,
  s.id,
  case m.status::text
    when 'PAID_AND_BOOKED' then 'shipment_booked'
    when 'RECEIVED_TERMINAL' then 'cargo_received_origin'
    when 'SCREENED_MANIFESTED' then 'cargo_screened_manifested'
    when 'DEPARTED_ORIGIN' then 'flight_departed'
    when 'ARRIVED_DESTINATION' then 'flight_arrived'
    when 'OUT_FOR_DELIVERY' then 'out_for_delivery'
    when 'DELIVERED' then 'delivered'
  end,
  case m.status::text
    when 'PAID_AND_BOOKED' then 'Shipment booked'
    when 'RECEIVED_TERMINAL' then 'Cargo received at origin terminal'
    when 'SCREENED_MANIFESTED' then 'Cargo screened and manifested'
    when 'DEPARTED_ORIGIN' then 'Flight departed'
    when 'ARRIVED_DESTINATION' then 'Flight arrived'
    when 'OUT_FOR_DELIVERY' then 'Out for delivery'
    when 'DELIVERED' then 'Delivered'
  end,
  'Imported from the previous shipment milestone history.',
  case m.status::text
    when 'PAID_AND_BOOKED' then 'Your shipment booking was confirmed.'
    when 'RECEIVED_TERMINAL' then 'Your shipment was recorded as received at the origin terminal.'
    when 'SCREENED_MANIFESTED' then 'Your shipment was screened and added to a flight manifest.'
    when 'DEPARTED_ORIGIN' then 'Your shipment was recorded as departed from the origin airport.'
    when 'ARRIVED_DESTINATION' then 'Your shipment was recorded as arrived at the destination airport.'
    when 'OUT_FOR_DELIVERY' then 'Your shipment was recorded as out for delivery.'
    when 'DELIVERED' then 'Your shipment was recorded as delivered.'
  end,
  m.created_at,
  m.created_at,
  'system',
  'legacy_milestone',
  m.status::text in (
    'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
    'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
  ),
  jsonb_build_object('legacy_status',m.status::text,'legacy_milestone_id',m.id)
from public.shipment_milestones m
join public.shipments s on s.rfq_id=m.rfq_id
where m.status::text in (
  'PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED',
  'DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED'
)
on conflict (event_key) do nothing;

-- Preserve the origin-terminal state from existing milestones. The imported
-- event remains clearly marked as legacy and does not invent party confirmations.
update public.shipments s
set operational_status='received_at_origin'
where s.operational_status='booked'
  and s.cargo_status in ('awaiting_verification','held')
  and exists (
    select 1 from public.shipment_milestones m
    where m.rfq_id=s.rfq_id and m.status='RECEIVED_TERMINAL'
  );

-- Every shipment gets at least one visible booking record. Old milestones above
-- are preserved as recorded, while new shipments are captured by the trigger below.
insert into public.shipment_events(
  event_key, shipment_id, event_type, event_label, event_description,
  public_description, occurred_at, recorded_at, actor_role, source,
  public_visible, metadata
)
select
  'shipment-booked:' || s.id::text,
  s.id,
  'shipment_booked',
  'Shipment booked',
  'Booking and airway bill were created.',
  'Your shipment booking was confirmed.',
  s.created_at,
  s.created_at,
  'system',
  'system',
  true,
  jsonb_build_object('backfilled',true)
from public.shipments s
where not exists (
  select 1 from public.shipment_events e
  where e.shipment_id=s.id and e.event_type='shipment_booked'
)
on conflict (event_key) do nothing;

-- Block verification before the origin receipt is recorded, and block dispatch
-- before an airline handover is recorded. These checks protect all entry points.
create or replace function public.guard_shipment_custody_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cargo_status is distinct from old.cargo_status then
    if old.cargo_status='awaiting_verification'
       and new.cargo_status in ('verified','held')
       and old.operational_status not in ('received_at_origin','held') then
      raise exception 'Record the cargo receipt at the origin terminal before verification.';
    end if;

    if new.cargo_status='manifested'
       and old.cargo_status<>'verified' then
      raise exception 'Cargo must be verified before it can be manifested.';
    end if;

    if new.cargo_status='in_transit'
       and (
         old.operational_status<>'handed_to_airline'
         or not exists (
         select 1 from public.shipment_events e
         where e.shipment_id=new.id
           and e.event_type='handover_to_airline'
           and e.custody_confirmed
         )
       ) then
      raise exception 'Record and confirm the airline handover before flight dispatch.';
    end if;

    if new.cargo_status='arrived'
       and not exists (
         select 1 from public.shipment_events e
         where e.shipment_id=new.id
           and e.event_type='flight_departed'
       ) then
      raise exception 'A shipment cannot arrive before its flight departure is recorded.';
    end if;

    if new.cargo_status='delivered'
       and (
         nullif(trim(new.recipient_name),'') is null
         or nullif(trim(new.pod_path),'') is null
         or new.delivered_at is null
       ) then
      raise exception 'Recipient name and proof of delivery are required.';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists shipment_custody_transition_guard on public.shipments;
create trigger shipment_custody_transition_guard
before update of cargo_status on public.shipments
for each row execute function public.guard_shipment_custody_transition();

-- Automatically capture events when existing, trusted workflow functions update
-- shipment status. This keeps the event ledger in step with verification/dispatch.
create or replace function public.capture_shipment_status_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_type text;
  v_label text;
  v_internal text;
  v_public text;
  v_public_visible boolean := true;
  v_status text;
  v_location_iata text;
  v_location_name text;
  v_occurred_at timestamptz := now();
  v_actor_name text;
  v_actor_role text;
  v_flight_number text;
  v_manifest_number text;
  v_metadata jsonb := '{}'::jsonb;
begin
  if tg_op='INSERT' then
    v_event_type := 'shipment_booked';
    v_label := 'Shipment booked';
    v_internal := 'Booking and airway bill were created.';
    v_public := 'Your shipment booking was confirmed.';
    v_location_iata := new.origin_iata;
    v_occurred_at := new.created_at;
    v_metadata := jsonb_build_object('awb',new.awb);
  elsif new.cargo_status is distinct from old.cargo_status then
    v_status := new.cargo_status::text;
    v_location_iata := case
      when v_status='arrived' then new.destination_iata
      else new.origin_iata
    end;

    case v_status
      when 'verified' then
        v_event_type := 'cargo_verified';
        v_label := 'Cargo verified';
        v_internal := 'Physical weight and dimensions were verified at the origin terminal.';
        v_public := 'Your cargo has passed verification at the origin terminal.';
        v_occurred_at := coalesce(new.verified_at,now());
        v_metadata := jsonb_build_object(
          'verified_weight_kg',new.verified_weight_kg,
          'verified_length_cm',new.verified_length_cm,
          'verified_width_cm',new.verified_width_cm,
          'verified_height_cm',new.verified_height_cm,
          'verified_chargeable_weight_kg',new.verified_chargeable_weight_kg
        );
      when 'held' then
        v_event_type := 'cargo_held';
        v_label := 'Cargo requires review';
        v_internal := 'Cargo was held following verification or a chargeable-weight discrepancy.';
        v_public := 'Your shipment requires an additional review. Our team will contact you if further action is needed.';
        v_public_visible := true;
        v_metadata := jsonb_build_object('adjustment_amount_ngn',new.adjustment_amount_ngn);
      when 'manifested' then
        v_event_type := 'flight_manifested';
        v_label := 'Cargo added to flight manifest';
        v_internal := 'Cargo was assigned to a flight manifest.';
        v_public := 'Your cargo has been assigned to a flight.';
        select coalesce(mi.assigned_at,now()), fm.flight_number, fm.manifest_number
          into v_occurred_at, v_flight_number, v_manifest_number
        from public.manifest_items mi
        join public.flight_manifests fm on fm.id=mi.manifest_id
        where mi.shipment_id=new.id
        order by mi.assigned_at desc limit 1;
        v_metadata := jsonb_build_object('flight_number',v_flight_number,'manifest_number',v_manifest_number);
      when 'in_transit' then
        v_event_type := 'flight_departed';
        v_label := 'Flight departed';
        v_internal := 'The assigned flight departed from the origin airport.';
        v_public := 'Your shipment is in transit to the destination airport.';
        select fm.dispatched_at, fm.flight_number, fm.manifest_number
          into v_occurred_at, v_flight_number, v_manifest_number
        from public.flight_manifests fm
        where fm.id=new.manifest_id;
        v_occurred_at := coalesce(v_occurred_at,now());
        v_metadata := jsonb_build_object(
          'flight_number',v_flight_number,
          'manifest_number',v_manifest_number,
          'manifest_id',new.manifest_id
        );
      when 'arrived' then
        v_event_type := 'flight_arrived';
        v_label := 'Flight arrived';
        v_internal := 'The assigned flight arrived at the destination airport.';
        v_public := 'Your shipment has arrived at the destination airport.';
        select fm.actual_arrival_at, fm.flight_number
          into v_occurred_at, v_flight_number
        from public.flight_manifests fm
        where fm.id=new.manifest_id;
        v_occurred_at := coalesce(v_occurred_at,now());
        v_metadata := jsonb_build_object('flight_number',v_flight_number);
      when 'delivered' then
        v_event_type := 'delivered';
        v_label := 'Shipment delivered';
        v_internal := 'Proof of delivery was recorded for ' || coalesce(new.recipient_name,'the named recipient') || '.';
        v_public := 'Your shipment has been delivered successfully.';
        v_occurred_at := coalesce(new.delivered_at,now());
        v_metadata := jsonb_build_object('delivery_method',new.delivery_method);
      else
        return new;
    end case;
  else
    return new;
  end if;

  select coalesce(nullif(trim(p.full_name),''),auth.jwt()->>'email','Sáré-gbé system'),
         coalesce(p.role::text,'system')
    into v_actor_name,v_actor_role
  from (select 1) seed
  left join public.profiles p on p.id=auth.uid();

  select concat_ws(' · ',h.name,h.city)
    into v_location_name
  from public.airport_hubs h
  where h.iata_code=v_location_iata;

  insert into public.shipment_events(
    shipment_id,event_type,event_label,event_description,public_description,
    location_iata,location_name,occurred_at,actor_id,actor_name,actor_role,
    from_party_type,from_party_name,to_party_type,to_party_name,custody_confirmed,
    evidence_path,signature_path,source,public_visible,metadata
  ) values (
    new.id,v_event_type,v_label,v_internal,v_public,
    v_location_iata,v_location_name,v_occurred_at,auth.uid(),v_actor_name,v_actor_role,
    case when v_event_type='delivered' then 'sare_gbe' else null end,
    case when v_event_type='delivered' then 'Sáré-gbé operations' else null end,
    case when v_event_type='delivered' then 'recipient' else null end,
    case when v_event_type='delivered' then new.recipient_name else null end,
    v_event_type='delivered',
    case when v_event_type='delivered' then new.pod_path else null end,
    case when v_event_type='delivered' then new.signature_path else null end,
    case when auth.uid() is null then 'system' else 'staff' end,
    v_public_visible,v_metadata
  );

  update public.shipments
  set operational_status=case new.cargo_status::text
    when 'verified' then 'verified'
    when 'held' then 'held'
    when 'manifested' then 'manifested'
    when 'in_transit' then 'in_transit'
    when 'arrived' then 'arrived'
    when 'delivered' then 'delivered'
    else operational_status
  end
  where id=new.id;

  return new;
end
$$;

drop trigger if exists shipment_status_event_capture on public.shipments;
create trigger shipment_status_event_capture
after insert or update of cargo_status on public.shipments
for each row execute function public.capture_shipment_status_event();

-- Explicit staff-recorded events for receipt, handover, destination handling,
-- collection/delivery and exception management.
create or replace function public.record_shipment_event(
  p_shipment_id uuid,
  p_event_type text,
  p_location_iata text,
  p_location_name text,
  p_occurred_at timestamptz default now(),
  p_event_description text default null,
  p_public_description text default null,
  p_from_party_type text default null,
  p_from_party_name text default null,
  p_to_party_type text default null,
  p_to_party_name text default null,
  p_custody_confirmed boolean default false,
  p_evidence_path text default null,
  p_signature_path text default null,
  p_delivery_method text default null,
  p_cargo_condition text default null,
  p_package_count integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shipments;
  v_event_id uuid;
  v_actor_name text;
  v_actor_role text;
  v_label text;
  v_public_description text;
  v_public_visible boolean := true;
  v_next_status text;
begin
  if not public.has_role('ops_agent','admin') then
    raise exception 'Not authorised to record shipment events';
  end if;

  if p_event_type is null or p_event_type not in (
    'cargo_received_origin','handover_to_airline','cargo_received_destination',
    'ready_for_collection','out_for_delivery','delivery_attempt_failed',
    'shipment_exception','exception_resolved','delivered'
  ) then
    raise exception 'Unsupported staff shipment event';
  end if;

  if p_occurred_at is null or p_occurred_at > now() + interval '5 minutes' then
    raise exception 'Enter a valid event time';
  end if;
  if nullif(trim(p_location_name),'') is null then
    raise exception 'Event location is required';
  end if;
  if p_location_iata is not null and not exists (
    select 1 from public.airport_hubs
    where iata_code=upper(trim(p_location_iata)) and is_active
  ) then
    raise exception 'Select a valid active airport location';
  end if;
  if p_evidence_path is not null and split_part(p_evidence_path,'/',1)<>p_shipment_id::text then
    raise exception 'Invalid shipment evidence path';
  end if;
  if p_signature_path is not null and split_part(p_signature_path,'/',1)<>p_shipment_id::text then
    raise exception 'Invalid signature evidence path';
  end if;
  if p_from_party_type is not null and p_from_party_type not in ('shipper','sare_gbe','airline','ground_handler','delivery_partner','recipient','other') then
    raise exception 'Select a valid releasing-party type';
  end if;
  if p_to_party_type is not null and p_to_party_type not in ('shipper','sare_gbe','airline','ground_handler','delivery_partner','recipient','other') then
    raise exception 'Select a valid receiving-party type';
  end if;
  if p_cargo_condition is not null and p_cargo_condition not in ('good','damaged','wet','tampered','incomplete','other','not_checked') then
    raise exception 'Select a valid cargo condition';
  end if;
  if p_package_count is not null and p_package_count<=0 then
    raise exception 'Package count must be greater than zero';
  end if;
  if p_event_type in ('cargo_received_origin','cargo_received_destination')
     and (p_cargo_condition is null or p_package_count is null) then
    raise exception 'Record the number of packages and their condition at receipt';
  end if;

  select * into s
  from public.shipments
  where id=p_shipment_id
  for update;
  if not found then raise exception 'Shipment not found'; end if;

  select coalesce(nullif(trim(p.full_name),''),auth.jwt()->>'email','Operations staff'),
         coalesce(p.role::text,'ops_agent')
    into v_actor_name,v_actor_role
  from (select 1) seed
  left join public.profiles p on p.id=auth.uid();

  case p_event_type
    when 'cargo_received_origin' then
      if s.operational_status not in ('booked') then
        raise exception 'Origin receipt can only be recorded for a newly booked shipment';
      end if;
      if nullif(trim(p_from_party_name),'') is null
         or nullif(trim(p_to_party_name),'') is null
         or p_from_party_type is null or p_to_party_type is null
         or not coalesce(p_custody_confirmed,false) then
        raise exception 'Record both party names and types, then confirm acceptance of origin custody';
      end if;
      v_label := 'Cargo received at origin';
      v_public_description := coalesce(nullif(trim(p_public_description),''),'Your cargo has been received at the origin terminal.');
      v_next_status := 'received_at_origin';

    when 'handover_to_airline' then
      if s.operational_status<>'manifested' or s.cargo_status<>'manifested' then
        raise exception 'Assign and manifest the shipment before recording airline handover';
      end if;
      if nullif(trim(p_from_party_name),'') is null
         or nullif(trim(p_to_party_name),'') is null
         or p_from_party_type is null or p_to_party_type is null
         or not coalesce(p_custody_confirmed,false) then
        raise exception 'Record both party names and types, then confirm that the airline representative accepted custody';
      end if;
      v_label := 'Handed over to airline';
      v_public_description := coalesce(nullif(trim(p_public_description),''),'Your cargo has been handed over to the airline.');
      v_next_status := 'handed_to_airline';

    when 'cargo_received_destination' then
      if s.operational_status<>'arrived' then
        raise exception 'The flight must be marked as arrived before destination receipt';
      end if;
      if nullif(trim(p_from_party_name),'') is null
         or nullif(trim(p_to_party_name),'') is null
         or p_from_party_type is null or p_to_party_type is null
         or not coalesce(p_custody_confirmed,false) then
        raise exception 'Record both party names and types, then confirm destination custody acceptance';
      end if;
      v_label := 'Cargo received at destination';
      v_public_description := coalesce(nullif(trim(p_public_description),''),'Your cargo has been received at the destination terminal.');
      v_next_status := 'received_at_destination';

    when 'ready_for_collection' then
      if s.operational_status<>'received_at_destination' then
        raise exception 'Destination cargo receipt must be recorded first';
      end if;
      v_label := 'Ready for collection';
      v_public_description := coalesce(nullif(trim(p_public_description),''),'Your shipment is ready for collection at the destination.');
      v_next_status := 'ready_for_collection';

    when 'out_for_delivery' then
      if s.operational_status not in ('received_at_destination','ready_for_collection','delivery_attempt_failed') then
        raise exception 'Cargo must be received at destination before delivery dispatch';
      end if;
      if nullif(trim(p_to_party_name),'') is null then
        raise exception 'Assign the delivery representative before dispatching';
      end if;
      v_label := 'Out for delivery';
      v_public_description := coalesce(nullif(trim(p_public_description),''),'Your shipment is out for delivery.');
      v_next_status := 'out_for_delivery';

    when 'delivery_attempt_failed' then
      if s.operational_status<>'out_for_delivery' then
        raise exception 'A delivery attempt must be in progress';
      end if;
      if nullif(trim(p_event_description),'') is null then
        raise exception 'Provide the reason delivery could not be completed';
      end if;
      v_label := 'Delivery attempt unsuccessful';
      v_public_description := coalesce(nullif(trim(p_public_description),''),'A delivery attempt was unsuccessful. Our team will contact you.');
      v_next_status := 'delivery_attempt_failed';

    when 'shipment_exception' then
      if s.operational_status in ('delivered','exception') then
        raise exception 'This shipment cannot be placed on exception hold';
      end if;
      if nullif(trim(p_event_description),'') is null then
        raise exception 'Describe the shipment exception';
      end if;
      v_label := 'Shipment exception recorded';
      v_public_description := null;
      v_public_visible := false;
      v_next_status := 'exception';

    when 'exception_resolved' then
      if s.operational_status<>'exception' or s.status_before_exception is null then
        raise exception 'There is no open shipment exception to resolve';
      end if;
      if nullif(trim(p_event_description),'') is null then
        raise exception 'Describe how the exception was resolved';
      end if;
      v_label := 'Shipment exception resolved';
      v_public_description := null;
      v_public_visible := false;
      v_next_status := s.status_before_exception;

    when 'delivered' then
      if s.operational_status not in ('ready_for_collection','out_for_delivery','delivery_attempt_failed') then
        raise exception 'Shipment must be ready for collection or out for delivery';
      end if;
      if nullif(trim(p_to_party_name),'') is null
         or nullif(trim(p_evidence_path),'') is null then
        raise exception 'Recipient name and proof of delivery are required';
      end if;
      v_label := 'Shipment delivered';
      v_public_description := coalesce(nullif(trim(p_public_description),''),'Your shipment has been delivered successfully.');
      v_next_status := 'delivered';
  end case;

  if p_event_type='shipment_exception' then
    update public.shipments
    set status_before_exception=s.operational_status,
        operational_status=v_next_status,
        updated_at=now()
    where id=s.id;
  elsif p_event_type='exception_resolved' then
    update public.shipments
    set operational_status=v_next_status,
        status_before_exception=null,
        updated_at=now()
    where id=s.id;
  elsif p_event_type='delivered' then
    update public.shipments
    set recipient_name=trim(p_to_party_name),
        pod_path=p_evidence_path,
        signature_path=p_signature_path,
        delivered_at=p_occurred_at,
        delivery_method=coalesce(nullif(p_delivery_method,''),'delivery'),
        cargo_status='delivered',
        updated_at=now()
    where id=s.id;
    -- The shipment status trigger above writes the immutable delivery event.
    select id into v_event_id
    from public.shipment_events
    where shipment_id=s.id and event_type='delivered'
    order by event_no desc limit 1;
  else
    update public.shipments
    set operational_status=v_next_status,
        updated_at=now()
    where id=s.id;
  end if;

  if p_event_type<>'delivered' then
    insert into public.shipment_events(
      shipment_id,event_type,event_label,event_description,public_description,
      location_iata,location_name,occurred_at,actor_id,actor_name,actor_role,
      from_party_type,from_party_name,to_party_type,to_party_name,
      custody_confirmed,cargo_condition,package_count,evidence_path,signature_path,source,public_visible,metadata
    ) values (
      s.id,p_event_type,v_label,
      nullif(trim(p_event_description),''),
      v_public_description,
      nullif(upper(trim(p_location_iata)),''),
      trim(p_location_name),
      p_occurred_at,auth.uid(),coalesce(v_actor_name,'Operations staff'),
      coalesce(v_actor_role,'ops_agent'),
      nullif(trim(p_from_party_type),''),nullif(trim(p_from_party_name),''),
      nullif(trim(p_to_party_type),''),nullif(trim(p_to_party_name),''),
      coalesce(p_custody_confirmed,false),p_cargo_condition,p_package_count,
      p_evidence_path,p_signature_path,
      'staff',v_public_visible,
      jsonb_build_object('delivery_method',p_delivery_method)
    )
    returning id into v_event_id;
  end if;

  if p_event_type='cargo_received_origin' and s.rfq_id is not null then
    update public.rfqs
    set status='RECEIVED_TERMINAL'
    where id=s.rfq_id and status='PAID_AND_BOOKED';
    if found and not exists (
      select 1 from public.shipment_milestones
      where rfq_id=s.rfq_id and status='RECEIVED_TERMINAL'
    ) then
      insert into public.shipment_milestones(rfq_id,status)
      values(s.rfq_id,'RECEIVED_TERMINAL');
    end if;
  elsif p_event_type='out_for_delivery' and s.rfq_id is not null then
    update public.rfqs
    set status='OUT_FOR_DELIVERY'
    where id=s.rfq_id and status='ARRIVED_DESTINATION';
    if found then
      insert into public.shipment_milestones(rfq_id,status)
      values(s.rfq_id,'OUT_FOR_DELIVERY');
    end if;
  elsif p_event_type='delivered' and s.rfq_id is not null then
    update public.rfqs
    set status='DELIVERED'
    where id=s.rfq_id and status in ('ARRIVED_DESTINATION','OUT_FOR_DELIVERY');
    if found then
      insert into public.shipment_milestones(rfq_id,status)
      values(s.rfq_id,'DELIVERED');
    end if;
  end if;

  insert into public.audit_logs(actor_id,action,entity_id,metadata)
  values (
    auth.uid(),
    'shipment_event_'||p_event_type,
    s.id,
    jsonb_build_object(
      'awb',s.awb,
      'event_id',v_event_id,
      'location_iata',p_location_iata,
      'location_name',p_location_name,
      'from_party',p_from_party_name,
      'to_party',p_to_party_name
    )
  );

  return v_event_id;
end
$$;

revoke all on function public.record_shipment_event(
  uuid,text,text,text,timestamptz,text,text,text,text,text,text,boolean,text,text,text,text,integer
) from public,anon;
grant execute on function public.record_shipment_event(
  uuid,text,text,text,timestamptz,text,text,text,text,text,text,boolean,text,text,text,text,integer
) to authenticated,service_role;

-- Mark a dispatched flight arrived. Shipment status triggers create a separate
-- arrival event for every AWB on the manifest.
create or replace function public.arrive_flight(
  p_manifest_id uuid,
  p_actual_arrival_at timestamptz default now(),
  p_arrival_note text default null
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
    raise exception 'Not authorised to confirm flight arrival';
  end if;

  select * into m
  from public.flight_manifests
  where id=p_manifest_id
  for update;

  if not found then raise exception 'Flight manifest not found'; end if;

  if m.status='arrived' then
    return (select count(*)::integer from public.manifest_items where manifest_id=m.id);
  end if;

  if m.status<>'dispatched' then
    raise exception 'Only a dispatched flight can be marked as arrived';
  end if;
  if p_actual_arrival_at is null
     or p_actual_arrival_at < coalesce(m.dispatched_at,m.departure_at)
     or p_actual_arrival_at > now()+interval '5 minutes' then
    raise exception 'Enter a valid actual arrival time';
  end if;

  select count(*)::integer into v_count
  from public.manifest_items where manifest_id=m.id;
  if v_count=0 then raise exception 'The flight has no assigned cargo'; end if;
  if exists (
    select 1
    from public.manifest_items mi
    join public.shipments s on s.id=mi.shipment_id
    where mi.manifest_id=m.id and s.cargo_status<>'in_transit'
  ) then
    raise exception 'Every AWB on this manifest must be recorded as in transit before the flight can be marked arrived';
  end if;

  update public.flight_manifests
  set status='arrived',
      actual_arrival_at=p_actual_arrival_at,
      arrival_note=nullif(trim(p_arrival_note),''),
      updated_at=now()
  where id=m.id;

  update public.shipments
  set cargo_status='arrived',
      updated_at=now()
  where manifest_id=m.id
    and cargo_status='in_transit';

  update public.rfqs r
  set status='ARRIVED_DESTINATION'
  from public.shipments s
  where s.manifest_id=m.id
    and s.rfq_id=r.id
    and r.status='DEPARTED_ORIGIN';

  insert into public.shipment_milestones(rfq_id,status)
  select s.rfq_id,'ARRIVED_DESTINATION'
  from public.shipments s
  join public.rfqs r on r.id=s.rfq_id
  where s.manifest_id=m.id
    and r.status='ARRIVED_DESTINATION'
    and not exists (
      select 1 from public.shipment_milestones sm
      where sm.rfq_id=s.rfq_id and sm.status='ARRIVED_DESTINATION'
    );

  return v_count;
end
$$;

revoke all on function public.arrive_flight(uuid,timestamptz,text) from public,anon;
grant execute on function public.arrive_flight(uuid,timestamptz,text) to authenticated,service_role;

-- Public tracking returns only safe, explicitly approved event fields. It never
-- returns staff identities, handover contacts, internal notes, evidence paths or metadata.
create or replace function public.get_public_shipment_tracking(p_awb text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.shipments;
  v_events jsonb;
  v_current_location text;
begin
  if nullif(trim(p_awb),'') is null or length(trim(p_awb))>40 then
    return jsonb_build_object('found',false);
  end if;

  select * into s
  from public.shipments
  where upper(awb)=upper(trim(p_awb))
  limit 1;

  if not found then
    return jsonb_build_object('found',false);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'event_type',e.event_type,
        'label',e.event_label,
        'description',e.public_description,
        'location_iata',e.location_iata,
        'location_name',e.location_name,
        'occurred_at',e.occurred_at
      )
      order by e.occurred_at,e.event_no
    ),
    '[]'::jsonb
  )
  into v_events
  from public.shipment_events e
  where e.shipment_id=s.id and e.public_visible=true;

  select e.location_name into v_current_location
  from public.shipment_events e
  where e.shipment_id=s.id
    and e.public_visible=true
    and e.location_name is not null
  order by e.occurred_at desc,e.event_no desc
  limit 1;

  return jsonb_build_object(
    'found',true,
    'awb',s.awb,
    'origin_iata',s.origin_iata,
    'destination_iata',s.destination_iata,
    'status',s.operational_status,
    'current_location',v_current_location,
    'created_at',s.created_at,
    'delivered_at',s.delivered_at,
    'events',v_events
  );
end
$$;

revoke all on function public.get_public_shipment_tracking(text) from public;
grant execute on function public.get_public_shipment_tracking(text) to anon,authenticated,service_role;

-- Keep the normal RFQ state machine, but allow customer collection directly
-- from ARRIVED_DESTINATION without falsely labelling it as out for delivery.
create or replace function public.guard_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'RFQ_SUBMITTED' then
      raise exception 'must start as submitted';
    end if;
  elsif new.status <> old.status
     and (old.status::text || '>' || new.status::text) <> all (array[
      'RFQ_SUBMITTED>QUOTED',
      'QUOTED>RFQ_SUBMITTED',
      'QUOTED>DECLINED',
      'QUOTED>QUOTE_ACCEPTED',
      'QUOTE_ACCEPTED>PAYMENT_VERIFYING',
      'PAYMENT_VERIFYING>QUOTE_ACCEPTED',
      'QUOTE_ACCEPTED>PAID_AND_BOOKED',
      'PAYMENT_VERIFYING>PAID_AND_BOOKED',
      'PAID_AND_BOOKED>RECEIVED_TERMINAL',
      'RECEIVED_TERMINAL>SCREENED_MANIFESTED',
      'SCREENED_MANIFESTED>DEPARTED_ORIGIN',
      'DEPARTED_ORIGIN>ARRIVED_DESTINATION',
      'ARRIVED_DESTINATION>OUT_FOR_DELIVERY',
      'ARRIVED_DESTINATION>DELIVERED',
      'OUT_FOR_DELIVERY>DELIVERED'
    ]) then
    raise exception 'illegal move % to %', old.status, new.status;
  end if;

  if new.status = 'DELIVERED'
     and not exists (
       select 1
       from public.shipments s
       where s.rfq_id = new.id
         and s.pod_path is not null
         and s.recipient_name is not null
     ) then
    raise exception 'proof of delivery required';
  end if;

  return new;
end
$$;

notify pgrst, 'reload schema';

commit;
