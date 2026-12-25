-- 005_staff_workflow_functions.sql
-- Connect existing customer payments to the staff operations workspace.
begin;

-- Initial Nigerian airport zones and hubs. Carrier prices and commercial rates
-- are intentionally not seeded because those values must come from the business.
insert into public.pricing_zones(code,name,description) values
 ('SOUTH_WEST','South West','South-western Nigeria'),
 ('NORTH_CENTRAL','North Central','North-central Nigeria'),
 ('SOUTH_SOUTH','South South','South-southern Nigeria'),
 ('NORTH_WEST','North West','North-western Nigeria'),
 ('SOUTH_EAST','South East','South-eastern Nigeria')
on conflict(code) do update set name=excluded.name,description=excluded.description;

insert into public.airport_hubs(iata_code,name,city,state,zone_id)
select v.iata_code,v.name,v.city,v.state,z.id
from (values
 ('LOS','Murtala Muhammed International Airport','Lagos','Lagos','SOUTH_WEST'),
 ('ABV','Nnamdi Azikiwe International Airport','Abuja','FCT','NORTH_CENTRAL'),
 ('PHC','Port Harcourt International Airport','Omagwa','Rivers','SOUTH_SOUTH'),
 ('KAN','Mallam Aminu Kano International Airport','Kano','Kano','NORTH_WEST'),
 ('ENU','Akanu Ibiam International Airport','Enugu','Enugu','SOUTH_EAST'),
 ('QUO','Victor Attah International Airport','Uyo','Akwa Ibom','SOUTH_SOUTH'),
 ('QOW','Sam Mbakwe International Cargo Airport','Owerri','Imo','SOUTH_EAST'),
 ('KAD','Kaduna International Airport','Kaduna','Kaduna','NORTH_WEST')
) as v(iata_code,name,city,state,zone_code)
join public.pricing_zones z on z.code=v.zone_code
on conflict(iata_code) do update set name=excluded.name,city=excluded.city,state=excluded.state,zone_id=excluded.zone_id;

create or replace function public.assign_shipment_carrier(p_shipment_id uuid,p_carrier_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.shipments; v_origin_zone uuid; v_destination_zone uuid;
begin
  if not public.has_role('ops_agent','admin') then raise exception 'Not authorised'; end if;
  select * into s from public.shipments where id=p_shipment_id for update;
  if not found then raise exception 'Shipment not found'; end if;
  if s.cargo_status not in ('awaiting_verification','held') then raise exception 'Carrier can only be changed before cargo is verified'; end if;
  select zone_id into v_origin_zone from public.airport_hubs where iata_code=s.origin_iata and is_active;
  select zone_id into v_destination_zone from public.airport_hubs where iata_code=s.destination_iata and is_active;
  if v_origin_zone is null or v_destination_zone is null then raise exception 'Shipment route does not resolve to active airport hubs'; end if;
  if not exists(
    select 1 from public.carriers c
    join public.rate_cards rc on rc.carrier_id=c.id
    where c.id=p_carrier_id and c.is_active and rc.is_active
      and rc.origin_zone_id=v_origin_zone and rc.destination_zone_id=v_destination_zone
      and rc.effective_from<=now() and (rc.effective_to is null or rc.effective_to>now())
  ) then raise exception 'Selected carrier has no active rate card for this route'; end if;
  update public.shipments set carrier_id=p_carrier_id,updated_at=now() where id=s.id;
end $$;
revoke all on function public.assign_shipment_carrier(uuid,uuid) from public,anon;
grant execute on function public.assign_shipment_carrier(uuid,uuid) to authenticated,service_role;

create or replace function public.create_carrier(
  p_code text,p_name text,p_carrier_type text default 'airline',
  p_volumetric_divisor numeric default null,p_rounding_increment_kg numeric default 1
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  if upper(trim(p_code)) !~ '^[A-Z0-9_-]{2,12}$' then raise exception 'Carrier code must be 2 to 12 letters or numbers'; end if;
  if trim(p_name)='' or p_carrier_type not in ('airline','courier') or p_rounding_increment_kg<=0 then raise exception 'Invalid carrier details'; end if;
  insert into public.carriers(code,name,carrier_type,volumetric_divisor,rounding_increment_kg)
  values(upper(trim(p_code)),trim(p_name),p_carrier_type,p_volumetric_divisor,p_rounding_increment_kg)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.create_carrier(text,text,text,numeric,numeric) from public,anon;
grant execute on function public.create_carrier(text,text,text,numeric,numeric) to authenticated,service_role;

create or replace function public.create_surcharge(
  p_code text,p_name text,p_amount_ngn numeric default 0,
  p_is_percentage boolean default false,p_percentage numeric default 0,
  p_is_required boolean default false,p_description text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  if upper(trim(p_code)) !~ '^[A-Z0-9_-]{2,24}$' or trim(p_name)='' then raise exception 'Invalid surcharge code or name'; end if;
  if p_amount_ngn<0 or p_percentage<0 or (p_is_percentage and p_percentage>100) then raise exception 'Invalid surcharge amount'; end if;
  insert into public.surcharges(code,name,description,amount_ngn,is_percentage,percentage,is_required)
  values(upper(trim(p_code)),trim(p_name),p_description,
    case when p_is_percentage then 0 else p_amount_ngn end,
    p_is_percentage,case when p_is_percentage then p_percentage else 0 end,p_is_required)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.create_surcharge(text,text,numeric,boolean,numeric,boolean,text) from public,anon;
grant execute on function public.create_surcharge(text,text,numeric,boolean,numeric,boolean,text) to authenticated,service_role;

create or replace function public.record_shipment_bank_transfer(
  p_shipment_id uuid,p_transfer_ref text,p_amount_ngn numeric,p_receipt_path text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_transfer_id uuid; s public.shipments;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into s from public.shipments where id=p_shipment_id for update;
  if not found then raise exception 'Shipment not found'; end if;
  if s.payment_status='paid' then raise exception 'Shipment is already paid'; end if;
  if p_amount_ngn<=0 or trim(p_transfer_ref)='' or trim(p_receipt_path)='' then raise exception 'Enter a valid transfer reference, amount and receipt'; end if;
  if s.quoted_amount_ngn is not null and round(p_amount_ngn,2)<>round(s.quoted_amount_ngn,2) then
    raise exception 'Transfer amount does not match the shipment quote of NGN %',s.quoted_amount_ngn;
  end if;
  if exists(select 1 from public.bank_transfers where shipment_id=s.id and status in ('pending_review','flagged')) then
    raise exception 'A transfer is already awaiting review for this shipment';
  end if;
  insert into public.bank_transfers(
    shipment_id,transfer_ref,waybill_id,amount_ngn,receipt_path,status,created_by
  ) values(
    s.id,upper(trim(p_transfer_ref)),s.awb,p_amount_ngn,p_receipt_path,'pending_review',auth.uid()
  ) returning id into v_transfer_id;
  update public.shipments set payment_status='pending',updated_at=now() where id=s.id;
  return v_transfer_id;
end $$;
revoke all on function public.record_shipment_bank_transfer(uuid,text,numeric,text) from public,anon;
grant execute on function public.record_shipment_bank_transfer(uuid,text,numeric,text) to authenticated,service_role;

create or replace function public.flag_bank_transfer(p_transfer_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  update public.bank_transfers set status='flagged',review_note=p_note,updated_at=now()
  where id=p_transfer_id and status in ('pending_review','flagged');
  if not found then raise exception 'Transfer not found or already resolved'; end if;
end $$;
revoke all on function public.flag_bank_transfer(uuid,text) from public,anon;
grant execute on function public.flag_bank_transfer(uuid,text) to authenticated,service_role;

-- Keep original AWB issuance while enriching the record for terminal operations.
create or replace function public.confirm_payment(p_reference text,p_amount bigint,p_actor uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  p public.payments; q public.quotes; r public.rfqs; code text;
  v_origin_zone uuid; v_destination_zone uuid; v_carrier uuid;
  v_gross numeric; v_length numeric; v_width numeric; v_height numeric;
begin
  select * into p from public.payments where gateway_reference=p_reference for update;
  if not found then raise exception 'unknown reference'; end if;
  if p.status='confirmed' then return (select awb from public.shipments where rfq_id=p.rfq_id); end if;
  select * into q from public.quotes where id=p.quote_id and rfq_id=p.rfq_id;
  if p.status<>'pending' or q.id is null or p_amount<>q.total_kobo then raise exception 'payment does not match'; end if;
  if (case when p.method='paystack' then now() else p.created_at end)>q.valid_until then raise exception 'quote expired'; end if;
  select * into r from public.rfqs where id=p.rfq_id and status in ('QUOTE_ACCEPTED','PAYMENT_VERIFYING') for update;
  if not found then raise exception 'not awaiting payment'; end if;

  select coalesce(sum(coalesce((item->>'kg')::numeric,0)),r.chargeable_kg),
         coalesce(max((item->>'l')::numeric),0),
         coalesce(max((item->>'w')::numeric),0),
         coalesce(max((item->>'h')::numeric),0)
    into v_gross,v_length,v_width,v_height
  from jsonb_array_elements(coalesce(r.details->'items','[]'::jsonb)) as items(item);

  select zone_id into v_origin_zone from public.airport_hubs where iata_code=r.origin and is_active;
  select zone_id into v_destination_zone from public.airport_hubs where iata_code=r.destination and is_active;
  select rc.carrier_id into v_carrier
  from public.rate_cards rc
  where rc.origin_zone_id=v_origin_zone and rc.destination_zone_id=v_destination_zone
    and rc.is_active and rc.effective_from<=now() and (rc.effective_to is null or rc.effective_to>now())
  order by rc.effective_from desc limit 1;

  loop
    code:='SG-'||lpad(floor(random()*100000000)::text,8,'0');
    exit when not exists(select 1 from public.shipments where awb=code);
  end loop;

  update public.payments set status='confirmed' where id=p.id;
  update public.rfqs set status='PAID_AND_BOOKED' where id=p.rfq_id;
  insert into public.shipments(
    rfq_id,awb,origin_iata,destination_iata,carrier_id,
    declared_weight_kg,declared_length_cm,declared_width_cm,declared_height_cm,
    declared_chargeable_weight_kg,quoted_amount_ngn,cargo_status,payment_status,created_by
  ) values(
    p.rfq_id,code,r.origin,r.destination,v_carrier,
    coalesce(v_gross,r.chargeable_kg),v_length,v_width,v_height,
    r.chargeable_kg,q.total_kobo/100.0,'awaiting_verification','paid',coalesce(p_actor,auth.uid())
  );
  insert into public.shipment_milestones(rfq_id,status) values(p.rfq_id,'PAID_AND_BOOKED');
  insert into public.audit_logs(actor_id,action,entity_id,metadata)
  values(coalesce(p_actor,auth.uid()),'awb_issued',p.rfq_id,jsonb_build_object('awb',code));
  return code;
end $$;
revoke execute on function public.confirm_payment(text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.confirm_payment(text,bigint,uuid) to service_role;

-- Bank transfer receipts now create both the legacy payment row and the new
-- reconciliation record, allowing old customer flows to feed the staff screen.
create or replace function public.submit_transfer(p_rfq uuid,p_user uuid,p_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.quotes; v_reference text; v_transfer_ref text;
begin
  perform 1 from public.rfqs where id=p_rfq and shipper_id=p_user and status='QUOTE_ACCEPTED' for update;
  if not found then raise exception 'not awaiting payment'; end if;
  select * into q from public.quotes where rfq_id=p_rfq order by created_at desc limit 1;
  if q.id is null or q.valid_until<now() then raise exception 'quote expired'; end if;

  v_reference:='BT-PAY-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  v_transfer_ref:='BT-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  insert into public.payments(rfq_id,quote_id,method,gateway_reference,amount_kobo,receipt_path,status)
  values(p_rfq,q.id,'bank_transfer',v_reference,q.total_kobo,p_path,'pending');
  insert into public.bank_transfers(rfq_id,transfer_ref,waybill_id,amount_ngn,receipt_path,status)
  values(p_rfq,v_transfer_ref,'SG-RFQ-'||upper(substr(p_rfq::text,1,8)),q.total_kobo/100.0,p_path,'pending_review');
  update public.rfqs set status='PAYMENT_VERIFYING' where id=p_rfq;
  insert into public.audit_logs(actor_id,action,entity_id,metadata)
  values(p_user,'transfer_submitted',p_rfq,jsonb_build_object('receipt_path',p_path,'transfer_ref',v_transfer_ref));
end $$;
revoke execute on function public.submit_transfer(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.submit_transfer(uuid,uuid,text) to service_role;


-- Backfill existing customer AWBs with route and declared cargo details so the
-- upgraded terminal workspace can process shipments created before this migration.
update public.shipments s
set origin_iata=r.origin,
    destination_iata=r.destination,
    declared_chargeable_weight_kg=coalesce(s.declared_chargeable_weight_kg,r.chargeable_kg),
    declared_weight_kg=coalesce(s.declared_weight_kg,(
      select coalesce(sum(coalesce((item->>'kg')::numeric,0)),r.chargeable_kg)
      from jsonb_array_elements(coalesce(r.details->'items','[]'::jsonb)) as items(item)
    )),
    quoted_amount_ngn=coalesce(s.quoted_amount_ngn,(
      select q.total_kobo/100.0 from public.quotes q
      where q.rfq_id=r.id order by q.created_at desc limit 1
    )),
    declared_length_cm=coalesce(s.declared_length_cm,(
      select coalesce(max((item->>'l')::numeric),0)
      from jsonb_array_elements(coalesce(r.details->'items','[]'::jsonb)) as items(item)
    )),
    declared_width_cm=coalesce(s.declared_width_cm,(
      select coalesce(max((item->>'w')::numeric),0)
      from jsonb_array_elements(coalesce(r.details->'items','[]'::jsonb)) as items(item)
    )),
    declared_height_cm=coalesce(s.declared_height_cm,(
      select coalesce(max((item->>'h')::numeric),0)
      from jsonb_array_elements(coalesce(r.details->'items','[]'::jsonb)) as items(item)
    )),
    payment_status='paid',
    carrier_id=coalesce(s.carrier_id,(
      select rc.carrier_id
      from public.rate_cards rc
      join public.airport_hubs oh on oh.zone_id=rc.origin_zone_id and oh.iata_code=r.origin
      join public.airport_hubs dh on dh.zone_id=rc.destination_zone_id and dh.iata_code=r.destination
      where rc.is_active and rc.effective_from<=now() and (rc.effective_to is null or rc.effective_to>now())
      order by rc.effective_from desc limit 1
    ))
from public.rfqs r
where s.rfq_id=r.id and s.origin_iata is null;

create or replace function public.create_pricing_zone(p_code text,p_name text,p_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  if upper(trim(p_code)) !~ '^[A-Z0-9_]{2,24}$' or trim(p_name)='' then raise exception 'Invalid pricing zone code or name'; end if;
  insert into public.pricing_zones(code,name,description)
  values(upper(trim(p_code)),trim(p_name),p_description)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.create_pricing_zone(text,text,text) from public,anon;
grant execute on function public.create_pricing_zone(text,text,text) to authenticated,service_role;

create or replace function public.create_airport_hub(
  p_iata_code text,p_name text,p_city text,p_state text,p_zone_id uuid
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  if upper(trim(p_iata_code)) !~ '^[A-Z]{3}$' or trim(p_name)='' or trim(p_city)='' then raise exception 'Invalid airport details'; end if;
  if not exists(select 1 from public.pricing_zones where id=p_zone_id and is_active) then raise exception 'Select an active pricing zone'; end if;
  insert into public.airport_hubs(iata_code,name,city,state,zone_id)
  values(upper(trim(p_iata_code)),trim(p_name),trim(p_city),nullif(trim(p_state),''),p_zone_id)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.create_airport_hub(text,text,text,text,uuid) from public,anon;
grant execute on function public.create_airport_hub(text,text,text,text,uuid) to authenticated,service_role;

-- Bring bank-transfer submissions made before this workspace upgrade into
-- the unified finance queue. New submissions are written by submit_transfer below.
insert into public.bank_transfers(
  rfq_id,shipment_id,transfer_ref,waybill_id,amount_ngn,receipt_path,status,created_at,updated_at
)
select
  p.rfq_id,
  (select s.id from public.shipments s where s.rfq_id=p.rfq_id),
  'BT-MIG-'||upper(substr(replace(p.id::text,'-',''),1,16)),
  'SG-RFQ-'||upper(substr(replace(p.rfq_id::text,'-',''),1,8)),
  p.amount_kobo/100.0,
  p.receipt_path,
  case p.status when 'pending' then 'pending_review'::public.transfer_status
       when 'confirmed' then 'matched'::public.transfer_status
       else 'rejected'::public.transfer_status end,
  p.created_at,p.created_at
from public.payments p
where p.method='bank_transfer' and p.receipt_path is not null
on conflict(transfer_ref) do nothing;

create or replace function public.update_rate_card(
  p_rate_card_id uuid,p_name text,p_origin_zone_id uuid,p_destination_zone_id uuid,
  p_carrier_id uuid,p_brackets jsonb,p_surcharge_ids uuid[] default '{}'::uuid[]
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_bad boolean;
begin
  if not public.has_role('pricing_desk','admin') then raise exception 'Not authorised'; end if;
  perform 1 from public.rate_cards where id=p_rate_card_id for update;
  if not found then raise exception 'Rate card not found'; end if;
  if trim(p_name)='' or p_origin_zone_id=p_destination_zone_id
     or not exists(select 1 from public.pricing_zones where id=p_origin_zone_id and is_active)
     or not exists(select 1 from public.pricing_zones where id=p_destination_zone_id and is_active)
     or not exists(select 1 from public.carriers where id=p_carrier_id and is_active)
     or jsonb_typeof(p_brackets)<>'array' or jsonb_array_length(p_brackets)=0 then
    raise exception 'Check the rate card name, route, carrier and weight brackets';
  end if;

  with parsed as (
    select * from jsonb_to_recordset(p_brackets) as x(
      min_weight_kg numeric,max_weight_kg numeric,pricing_method text,
      flat_fee numeric,base_fee numeric,per_kg_fee numeric
    )
  ), ordered as (
    select *,row_number() over(order by min_weight_kg) rn,count(*) over() total,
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
  if v_bad then raise exception 'Weight brackets must be contiguous from zero and finish with an open-ended final bracket'; end if;

  update public.rate_cards set name=trim(p_name),origin_zone_id=p_origin_zone_id,
    destination_zone_id=p_destination_zone_id,carrier_id=p_carrier_id,updated_at=now()
  where id=p_rate_card_id;

  delete from public.weight_brackets where rate_card_id=p_rate_card_id;
  insert into public.weight_brackets(rate_card_id,min_weight_kg,max_weight_kg,pricing_method,flat_fee,base_fee,per_kg_fee)
  select p_rate_card_id,x.min_weight_kg,x.max_weight_kg,x.pricing_method::public.rate_method,
    coalesce(x.flat_fee,0),coalesce(x.base_fee,0),coalesce(x.per_kg_fee,0)
  from jsonb_to_recordset(p_brackets) as x(
    min_weight_kg numeric,max_weight_kg numeric,pricing_method text,
    flat_fee numeric,base_fee numeric,per_kg_fee numeric
  );
  delete from public.rate_card_surcharges where rate_card_id=p_rate_card_id;
  insert into public.rate_card_surcharges(rate_card_id,surcharge_id)
  select p_rate_card_id,s.id from public.surcharges s
  where (s.id=any(coalesce(p_surcharge_ids,'{}'::uuid[])) or s.is_required) and s.is_active
  on conflict do nothing;
end $$;
revoke all on function public.update_rate_card(uuid,text,uuid,uuid,uuid,jsonb,uuid[]) from public,anon;
grant execute on function public.update_rate_card(uuid,text,uuid,uuid,uuid,jsonb,uuid[]) to authenticated,service_role;

create or replace function public.approve_bank_transfer(p_transfer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.bank_transfers; p public.payments; v_shipment_id uuid;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into t from public.bank_transfers where id=p_transfer_id for update;
  if not found or t.status not in ('pending_review','flagged') then raise exception 'Transfer not found or no longer awaiting review'; end if;

  if t.rfq_id is not null then
    select * into p from public.payments where rfq_id=t.rfq_id and method='bank_transfer' and status='pending' order by created_at desc limit 1 for update;
    if p.id is null then raise exception 'No pending customer bank-transfer payment exists'; end if;
    perform public.confirm_payment(p.gateway_reference,p.amount_kobo,auth.uid());
    select id into v_shipment_id from public.shipments where rfq_id=t.rfq_id;
    update public.bank_transfers set shipment_id=v_shipment_id where id=t.id;
  end if;

  if t.shipment_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where id=t.shipment_id;
  elsif v_shipment_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where id=v_shipment_id;
  end if;
  update public.bank_transfers set status='matched',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=t.id;
end $$;

create or replace function public.reject_bank_transfer(p_transfer_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.bank_transfers;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into t from public.bank_transfers where id=p_transfer_id for update;
  if not found or t.status not in ('pending_review','flagged') then raise exception 'Transfer not found or already reviewed'; end if;
  update public.bank_transfers set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),review_note=p_note,updated_at=now() where id=t.id;
  if t.rfq_id is not null then
    update public.payments set status='rejected' where rfq_id=t.rfq_id and method='bank_transfer' and status='pending';
    update public.rfqs set status='QUOTE_ACCEPTED' where id=t.rfq_id and status='PAYMENT_VERIFYING';
  end if;
  if t.shipment_id is not null then
    update public.shipments set payment_status='unpaid',updated_at=now()
    where id=t.shipment_id and payment_status='pending';
  end if;
end $$;

create or replace view public.dashboard_kpis_today as
select
  (select count(*) from public.shipments s where s.cargo_status not in ('delivered')) as active_shipments,
  (select count(*) from public.shipments s where s.cargo_status in ('awaiting_verification','held')) as pending_cargo_verification,
  (select count(*) from public.bank_transfers t where t.status in ('pending_review','flagged')) as unreconciled_transfers,
  (
    (select coalesce(sum(p.amount_kobo)/100.0,0) from public.payments p where p.status='confirmed' and p.created_at>=date_trunc('day',now()))
    +
    (select coalesce(sum(t.amount_ngn),0) from public.bank_transfers t where t.status='matched' and t.rfq_id is null and t.created_at>=date_trunc('day',now()))
  ) as todays_air_freight_revenue_ngn;
grant select on public.dashboard_kpis_today to authenticated;

create or replace view public.dashboard_route_activity_7d as
with shipment_volume as (
  select s.created_at::date as activity_date,s.origin_iata,s.destination_iata,
         count(*)::integer as shipment_count,0::numeric as revenue_ngn
  from public.shipments s
  where s.created_at >= current_date - 6
    and s.origin_iata is not null and s.destination_iata is not null
  group by s.created_at::date,s.origin_iata,s.destination_iata
),
payment_revenue as (
  select p.created_at::date as activity_date,s.origin_iata,s.destination_iata,
         0::integer as shipment_count,coalesce(sum(p.amount_kobo)/100.0,0) as revenue_ngn
  from public.payments p
  join public.shipments s on s.rfq_id=p.rfq_id
  where p.status='confirmed' and p.created_at >= current_date - 6
    and s.origin_iata is not null and s.destination_iata is not null
  group by p.created_at::date,s.origin_iata,s.destination_iata
),
manual_transfer_revenue as (
  select coalesce(t.reviewed_at,t.created_at)::date as activity_date,s.origin_iata,s.destination_iata,
         0::integer as shipment_count,coalesce(sum(t.amount_ngn),0) as revenue_ngn
  from public.bank_transfers t
  join public.shipments s on s.id=t.shipment_id
  where t.status='matched' and t.rfq_id is null
    and coalesce(t.reviewed_at,t.created_at) >= current_date - 6
    and s.origin_iata is not null and s.destination_iata is not null
  group by coalesce(t.reviewed_at,t.created_at)::date,s.origin_iata,s.destination_iata
),
combined as (
  select * from shipment_volume
  union all select * from payment_revenue
  union all select * from manual_transfer_revenue
)
select activity_date,origin_iata,destination_iata,
       sum(shipment_count)::integer as shipment_count,
       sum(revenue_ngn) as revenue_ngn
from combined
group by activity_date,origin_iata,destination_iata;

grant select on public.dashboard_route_activity_7d to authenticated;

commit;
