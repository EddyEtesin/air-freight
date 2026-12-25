-- 005_staff_workflow_functions.sql
begin;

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

create or replace function public.approve_bank_transfer(p_transfer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.bank_transfers; p public.payments;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into t from public.bank_transfers where id=p_transfer_id for update;
  if not found or t.status not in ('pending_review','flagged') then raise exception 'Transfer not found or no longer awaiting review'; end if;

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

create or replace function public.reject_bank_transfer(p_transfer_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  update public.bank_transfers set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),review_note=p_note,updated_at=now()
  where id=p_transfer_id and status in ('pending_review','flagged');
  if not found then raise exception 'Transfer not found or already reviewed'; end if;
end $$;

commit;
