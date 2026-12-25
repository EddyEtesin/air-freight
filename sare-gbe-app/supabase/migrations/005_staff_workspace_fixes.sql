-- 005_staff_workspace_fixes.sql
-- Tighten constraints and complete immutable staff audit behaviour.
begin;

-- Audit entity_id is UUID in the legacy table. Use a stable UUID from the row when
-- possible and retain arbitrary business keys in record_id.
create or replace function public.capture_row_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_record text;
  v_entity uuid;
  v_headers jsonb;
  v_forwarded text;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_record := coalesce(v_new->>'id',v_new->>'awb',v_new->>'manifest_number');
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_record := coalesce(v_new->>'id',v_new->>'awb',v_old->>'id',v_old->>'awb');
  else
    v_old := to_jsonb(old);
    v_record := coalesce(v_old->>'id',v_old->>'awb',v_old->>'manifest_number');
  end if;

  begin
    v_entity := nullif(v_record,'')::uuid;
  exception when invalid_text_representation then
    v_entity := null;
  end;
  if v_entity is null then v_entity := gen_random_uuid(); end if;

  begin
    v_headers := current_setting('request.headers',true)::jsonb;
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_forwarded := split_part(coalesce(v_headers->>'x-forwarded-for',''),',',1);

  insert into public.audit_logs(
    actor_id,action,entity_id,metadata,table_name,record_id,
    old_data,new_data,actor_email,terminal_tag,terminal_ip,created_at
  ) values (
    auth.uid(),lower(tg_op),v_entity,
    jsonb_build_object('table',tg_table_name,'operation',tg_op),
    tg_table_name,v_record,v_old,v_new,auth.jwt()->>'email',
    v_headers->>'x-terminal-tag',
    case when v_forwarded ~ '^[0-9a-fA-F:.]+$' then v_forwarded::inet else null end,
    now()
  );
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

-- A transfer review is atomic with the shipment payment state.
create or replace function public.approve_bank_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare t public.bank_transfers;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into t from public.bank_transfers where id = p_transfer_id for update;
  if not found then raise exception 'Transfer not found'; end if;
  if t.status <> 'pending_review' then raise exception 'Transfer is no longer pending review'; end if;

  update public.bank_transfers
    set status='matched', reviewed_by=auth.uid(), reviewed_at=now(), updated_at=now()
    where id=t.id;

  if t.shipment_id is not null then
    update public.shipment_operations set payment_status='paid',updated_at=now() where id=t.shipment_id;
  end if;

  if t.rfq_id is not null then
    update public.payments set status='confirmed' where rfq_id=t.rfq_id and status='pending';
    update public.rfqs set status='PAID_AND_BOOKED'
      where id=t.rfq_id and status in ('QUOTE_ACCEPTED','PAYMENT_VERIFYING');
  end if;
end $$;

-- Preserve table-level audit immutability even when clients have elevated grants.
drop trigger if exists audit_locked on public.audit_logs;
create trigger audit_locked before update or delete on public.audit_logs
for each row execute function public.block_change();

commit;
