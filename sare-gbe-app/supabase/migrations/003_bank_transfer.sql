insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false);

create function public.submit_transfer(p_rfq uuid, p_user uuid, p_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.quotes;
begin
  perform 1 from public.rfqs where id = p_rfq and shipper_id = p_user and status = 'QUOTE_ACCEPTED' for update;
  if not found then raise exception 'not awaiting payment'; end if;
  select * into q from public.quotes where rfq_id = p_rfq order by created_at desc limit 1;
  if q.valid_until < now() then raise exception 'quote expired'; end if;
  insert into public.payments (rfq_id, quote_id, method, gateway_reference, amount_kobo, receipt_path)
    values (p_rfq, q.id, 'bank_transfer', 'BT-' || gen_random_uuid(), q.total_kobo, p_path);
  update public.rfqs set status = 'PAYMENT_VERIFYING' where id = p_rfq;
  insert into public.audit_logs (actor_id, action, entity_id) values (p_user, 'transfer_submitted', p_rfq);
end $$;
revoke execute on function public.submit_transfer from public, anon, authenticated;
grant execute on function public.submit_transfer to service_role;