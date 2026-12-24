create function public.send_quote(p_rfq uuid, p_actor uuid, p_breakdown jsonb, p_total bigint, p_buy numeric, p_margin numeric, p_hours int)
returns void language plpgsql security definer set search_path = '' as $$
declare q uuid;
begin
  perform 1 from public.rfqs where id = p_rfq and status = 'RFQ_SUBMITTED' for update;
  if not found then raise exception 'request is not waiting for a quote'; end if;
  insert into public.quotes (rfq_id, breakdown, total_kobo, valid_until)
    values (p_rfq, p_breakdown, p_total, now() + make_interval(hours => p_hours)) returning id into q;
  insert into public.quote_costs values (q, p_buy, p_margin);
  update public.rfqs set status = 'QUOTED' where id = p_rfq;
  insert into public.audit_logs (actor_id, action, entity_id) values (p_actor, 'quote_priced', p_rfq);
end $$;
revoke execute on function public.send_quote from public, anon, authenticated;
grant execute on function public.send_quote to service_role;