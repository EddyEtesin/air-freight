create type public.app_role as enum ('shipper','pricing_desk','ops_agent','finance','admin');
create type public.rfq_status as enum ('RFQ_SUBMITTED','QUOTED','QUOTE_ACCEPTED','PAYMENT_VERIFYING','PAID_AND_BOOKED','RECEIVED_TERMINAL','SCREENED_MANIFESTED','DEPARTED_ORIGIN','ARRIVED_DESTINATION','OUT_FOR_DELIVERY','DELIVERED','DECLINED');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role public.app_role not null default 'shipper',
  full_name text, business_name text, phone text
);
create table public.rfqs (
  id uuid primary key default gen_random_uuid(),
  shipper_id uuid references public.profiles,
  contact_email text not null, contact_phone text not null,
  origin text not null check (origin in ('LOS','ABV','PHC','KAN','ENU','QUO','QOW','KAD')),
  destination text not null check (destination in ('LOS','ABV','PHC','KAN','ENU','QUO','QOW','KAD')),
  details jsonb not null,
  chargeable_kg numeric not null check (chargeable_kg > 0),
  status public.rfq_status not null default 'RFQ_SUBMITTED',
  created_at timestamptz not null default now(),
  check (origin <> destination)
);
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.rfqs,
  breakdown jsonb not null,
  total_kobo bigint not null check (total_kobo > 0),
  valid_until timestamptz not null,
  created_at timestamptz not null default now()
);
create table public.quote_costs (
  quote_id uuid primary key references public.quotes,
  airline_buy_rate_ngn numeric not null,
  margin_ngn numeric not null
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.rfqs,
  quote_id uuid not null references public.quotes,
  method text not null check (method in ('paystack','bank_transfer')),
  gateway_reference text not null unique,
  amount_kobo bigint not null,
  receipt_path text,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  created_at timestamptz not null default now()
);
create table public.shipments (
  rfq_id uuid primary key references public.rfqs,
  awb text not null unique,
  flight_number text, recipient_name text, pod_path text, signature_path text
);
create table public.shipment_milestones (
  id bigint generated always as identity primary key,
  rfq_id uuid not null references public.rfqs,
  status public.rfq_status not null,
  created_at timestamptz not null default now()
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid, action text not null, entity_id uuid not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- State machine
create function public.guard_status() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'RFQ_SUBMITTED' then raise exception 'must start as submitted'; end if;
  elsif new.status <> old.status and (old.status::text || '>' || new.status::text) <> all (array[
    'RFQ_SUBMITTED>QUOTED','QUOTED>RFQ_SUBMITTED','QUOTED>DECLINED','QUOTED>QUOTE_ACCEPTED',
    'QUOTE_ACCEPTED>PAYMENT_VERIFYING','PAYMENT_VERIFYING>QUOTE_ACCEPTED',
    'QUOTE_ACCEPTED>PAID_AND_BOOKED','PAYMENT_VERIFYING>PAID_AND_BOOKED',
    'PAID_AND_BOOKED>RECEIVED_TERMINAL','RECEIVED_TERMINAL>SCREENED_MANIFESTED',
    'SCREENED_MANIFESTED>DEPARTED_ORIGIN','DEPARTED_ORIGIN>ARRIVED_DESTINATION',
    'ARRIVED_DESTINATION>OUT_FOR_DELIVERY','OUT_FOR_DELIVERY>DELIVERED'])
  then raise exception 'illegal move % to %', old.status, new.status;
  end if;
  if new.status = 'DELIVERED' and not exists (select 1 from public.shipments s where s.rfq_id = new.id and s.pod_path is not null and s.recipient_name is not null)
  then raise exception 'proof of delivery required'; end if;
  return new;
end $$;
create trigger guard_status before insert or update on public.rfqs for each row execute function public.guard_status();

-- The only path to an AWB
create function public.confirm_payment(p_reference text, p_amount bigint, p_actor uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare p public.payments; q public.quotes; code text;
begin
  select * into p from public.payments where gateway_reference = p_reference for update;
  if not found then raise exception 'unknown reference'; end if;
  if p.status = 'confirmed' then
    return (select awb from public.shipments where rfq_id = p.rfq_id);
  end if;
  select * into q from public.quotes where id = p.quote_id and rfq_id = p.rfq_id;
  if p.status <> 'pending' or q.id is null or p_amount <> q.total_kobo then raise exception 'payment does not match'; end if;
  if (case when p.method = 'paystack' then now() else p.created_at end) > q.valid_until then raise exception 'quote expired'; end if;
  perform 1 from public.rfqs where id = p.rfq_id and status in ('QUOTE_ACCEPTED','PAYMENT_VERIFYING') for update;
  if not found then raise exception 'not awaiting payment'; end if;
  loop
    code := 'SG-' || lpad(floor(random() * 100000000)::text, 8, '0');
    exit when not exists (select 1 from public.shipments where awb = code);
  end loop;
  update public.payments set status = 'confirmed' where id = p.id;
  update public.rfqs set status = 'PAID_AND_BOOKED' where id = p.rfq_id;
  insert into public.shipments (rfq_id, awb) values (p.rfq_id, code);
  insert into public.shipment_milestones (rfq_id, status) values (p.rfq_id, 'PAID_AND_BOOKED');
  insert into public.audit_logs (actor_id, action, entity_id, metadata) values (p_actor, 'awb_issued', p.rfq_id, jsonb_build_object('awb', code));
  return code;
end $$;
revoke execute on function public.confirm_payment from public, anon, authenticated;
grant execute on function public.confirm_payment to service_role;

-- Profiles, and linking guest requests once the email is verified
create function public.handle_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  if new.email_confirmed_at is not null then
    update public.rfqs set shipper_id = new.id where shipper_id is null and lower(contact_email) = lower(new.email);
  end if;
  return new;
end $$;
create trigger on_user after insert or update of email_confirmed_at on auth.users for each row execute function public.handle_user();

create function public.block_change() returns trigger language plpgsql as $$
begin raise exception 'audit logs are permanent'; end $$;
create trigger audit_locked before update or delete on public.audit_logs for each row execute function public.block_change();

-- Row-level security
create function public.has_role(variadic r public.app_role[]) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = any(r)) $$;
create function public.owns(r uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.rfqs where id = r and shipper_id = auth.uid()) $$;

do $$ declare t text; begin
  foreach t in array array['profiles','rfqs','quotes','quote_costs','payments','shipments','shipment_milestones','audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create policy read on public.profiles for select using (id = auth.uid() or public.has_role('pricing_desk','ops_agent','finance','admin'));
create policy read on public.rfqs for select using (shipper_id = auth.uid() or public.has_role('pricing_desk','ops_agent','finance','admin'));
create policy read on public.quotes for select using (public.owns(rfq_id) or public.has_role('pricing_desk','finance','admin'));
create policy read on public.quote_costs for select using (public.has_role('pricing_desk','finance','admin'));
create policy read on public.payments for select using (public.owns(rfq_id) or public.has_role('finance','admin'));
create policy read on public.shipments for select using (public.owns(rfq_id) or public.has_role('ops_agent','finance','admin'));
create policy read on public.shipment_milestones for select using (public.owns(rfq_id) or public.has_role('ops_agent','finance','admin'));
create policy read on public.audit_logs for select using (public.has_role('admin'));