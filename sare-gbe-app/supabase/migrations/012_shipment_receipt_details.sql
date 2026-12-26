-- 012_shipment_receipt_details.sql
-- Makes the receipt detail fields and event RPC upgrade-safe for databases that
-- have already recorded migration 011. The function body mirrors the current
-- guarded RPC, including party-type validation, custody requirements and evidence checks.

begin;

alter table public.shipment_events
  add column if not exists cargo_condition text
    check (cargo_condition is null or cargo_condition in (
      'good','damaged','wet','tampered','incomplete','other','not_checked'
    )),
  add column if not exists package_count integer
    check (package_count is null or package_count > 0);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.shipment_events'::regclass
      and conname='shipment_events_package_count_limit_check'
  ) then
    alter table public.shipment_events
      add constraint shipment_events_package_count_limit_check
      check (package_count is null or package_count between 1 and 1000000);
  end if;
end
$$;

drop function if exists public.record_shipment_event(uuid,text,text,text,timestamptz,text,text,text,text,text,text,boolean,text,text,text);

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
  if p_package_count is not null and (p_package_count<=0 or p_package_count>1000000) then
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
      jsonb_build_object(
        'delivery_method',p_delivery_method,
        'cargo_condition',p_cargo_condition,
        'package_count',p_package_count
      )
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
      'to_party',p_to_party_name,
      'cargo_condition',p_cargo_condition,
      'package_count',p_package_count
    )
  );

  return v_event_id;
end
$$;

revoke all on function public.record_shipment_event(uuid,text,text,text,timestamptz,text,text,text,text,text,text,boolean,text,text,text,text,integer) from public,anon;
grant execute on function public.record_shipment_event(uuid,text,text,text,timestamptz,text,text,text,text,text,text,boolean,text,text,text,text,integer) to authenticated,service_role;

notify pgrst, 'reload schema';

commit;
