-- Enforce the shipper role inside the customer archive RPC.
-- Apply after 006_customer_request_archiving.sql.

create or replace function public.archive_own_rfq(p_rfq uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rfq public.rfqs;
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required';
  end if;

  if not exists (
    select 1
    from public.profiles as profile
    where profile.id = v_user
      and profile.role = 'shipper'
  ) then
    raise exception 'only customer accounts can remove customer requests';
  end if;

  select rfq.* into v_rfq
  from public.rfqs as rfq
  where rfq.id = p_rfq
    and rfq.shipper_id = v_user
  for update;

  if not found then
    raise exception 'request not found';
  end if;

  if v_rfq.archived_at is not null then
    return;
  end if;

  if v_rfq.status not in ('RFQ_SUBMITTED', 'QUOTED', 'QUOTE_ACCEPTED', 'DECLINED') then
    raise exception 'this request can no longer be removed';
  end if;

  if exists (
    select 1
    from public.payments as payment
    where payment.rfq_id = p_rfq
      and payment.status in ('pending', 'confirmed')
  ) then
    raise exception 'payment must be resolved before removing this request';
  end if;

  if exists (
    select 1
    from public.shipments as shipment
    where shipment.rfq_id = p_rfq
  ) then
    raise exception 'a booked shipment cannot be removed';
  end if;

  update public.rfqs
  set archived_at = now()
  where id = p_rfq
    and shipper_id = v_user
    and archived_at is null;

  insert into public.audit_logs (actor_id, action, entity_id, metadata)
  values (
    v_user,
    'customer_request_archived',
    p_rfq,
    jsonb_build_object('previous_status', v_rfq.status)
  );
end;
$$;

revoke execute on function public.archive_own_rfq(uuid)
  from public, anon;
grant execute on function public.archive_own_rfq(uuid)
  to authenticated;

comment on function public.archive_own_rfq(uuid)
  is 'Allows an authenticated shipper to archive their own unbooked request after all payments are resolved.';
