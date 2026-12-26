-- 009_verify_against_quoted_tariff_snapshot.sql
-- Verify cargo against the exact tariff rules used when the customer paid.
-- Legacy shipments without a staff tariff snapshot retain the previous fallback.

begin;

create or replace function public.verify_shipment_cargo(
  p_shipment_id uuid,
  p_verified_weight_kg numeric,
  p_length_cm numeric,
  p_width_cm numeric,
  p_height_cm numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shipments;
  v_snapshot jsonb;
  v_declared_quote jsonb;
  v_verified_quote jsonb;
  v_declared_total numeric;
  v_verified_total numeric;
  v_adjustment numeric;
  v_discrepancy boolean;
  v_declared_chargeable numeric;
  v_verified_volumetric numeric;
  v_verified_chargeable numeric;
  v_divisor numeric;
  v_increment numeric;
  v_bracket jsonb;
  v_base numeric;
  v_surcharge_line jsonb;
  v_surcharge_rule jsonb;
  v_surcharge_lines jsonb := '[]'::jsonb;
  v_surcharge_total numeric := 0;
  v_surcharge_amount numeric;
  v_subtotal numeric;
  v_vat_rate numeric;
  v_vat numeric;
  v_insured_value numeric;
  v_invoice_id uuid;
  v_invoice_number text;
begin
  if not public.has_role('ops_agent', 'admin') then
    raise exception 'Not authorised';
  end if;

  select *
    into s
  from public.shipments
  where id = p_shipment_id
  for update;

  if not found then
    raise exception 'Shipment not found';
  end if;

  if s.cargo_status not in ('awaiting_verification', 'held') then
    raise exception 'Shipment cannot be re-verified in its current state';
  end if;

  if s.carrier_id is null or s.origin_iata is null or s.destination_iata is null then
    raise exception 'Shipment is missing an active route or carrier';
  end if;

  if p_verified_weight_kg is null or p_verified_weight_kg <= 0
     or p_length_cm is null or p_width_cm is null or p_height_cm is null
     or p_length_cm < 0 or p_width_cm < 0 or p_height_cm < 0 then
    raise exception 'Invalid verified weight or dimensions';
  end if;

  v_snapshot := coalesce(s.pricing_snapshot, '{}'::jsonb);

  if v_snapshot->>'pricing_source' = 'staff_tariff_manager' then
    -- New tariff-based bookings are repriced from the immutable quote snapshot.
    -- Do not look up the current active rate card or current surcharge records.
    if jsonb_typeof(v_snapshot->'weight_brackets') is distinct from 'array'
       or jsonb_typeof(v_snapshot->'calculation') is distinct from 'object' then
      raise exception 'The shipment pricing snapshot is incomplete. Escalate this shipment for manual review.';
    end if;

    v_divisor := nullif(v_snapshot->>'volumetric_divisor', '')::numeric;
    v_increment := nullif(v_snapshot->>'rounding_increment_kg', '')::numeric;

    if v_divisor is null or v_divisor <= 0
       or v_increment is null or v_increment <= 0 then
      raise exception 'The shipment pricing snapshot has invalid weight calculation settings.';
    end if;

    v_declared_chargeable := coalesce(
      nullif(v_snapshot->'calculation'->>'chargeable_weight_kg', '')::numeric,
      s.declared_chargeable_weight_kg,
      s.declared_weight_kg
    );
    v_declared_total := coalesce(
      nullif(v_snapshot->'calculation'->>'total_ngn', '')::numeric,
      s.quoted_amount_ngn
    );

    if v_declared_chargeable is null or v_declared_total is null then
      raise exception 'The original quoted weight or amount is missing from the shipment snapshot.';
    end if;

    v_verified_volumetric :=
      (p_length_cm * p_width_cm * p_height_cm) / v_divisor;

    v_verified_chargeable :=
      ceil(greatest(p_verified_weight_kg, v_verified_volumetric) / v_increment) * v_increment;

    select bracket.value
      into v_bracket
    from jsonb_array_elements(v_snapshot->'weight_brackets') as bracket(value)
    where v_verified_chargeable >= (bracket.value->>'min_weight_kg')::numeric
      and (
        bracket.value->>'max_weight_kg' is null
        or v_verified_chargeable < (bracket.value->>'max_weight_kg')::numeric
      )
    order by (bracket.value->>'min_weight_kg')::numeric desc
    limit 1;

    if v_bracket is null then
      raise exception 'Verified chargeable weight % kg is outside the original quoted tariff brackets. Manual repricing is required.',
        v_verified_chargeable;
    end if;

    v_base := case v_bracket->>'pricing_method'
      when 'flat_fee' then nullif(v_bracket->>'flat_fee', '')::numeric
      when 'base_plus_per_kg' then
        nullif(v_bracket->>'base_fee', '')::numeric
        + (v_verified_chargeable * nullif(v_bracket->>'per_kg_fee', '')::numeric)
      when 'straight_per_kg' then
        v_verified_chargeable * nullif(v_bracket->>'per_kg_fee', '')::numeric
      else null
    end;

    if v_base is null or v_base < 0 then
      raise exception 'The original tariff snapshot contains an unsupported or invalid weight pricing rule.';
    end if;

    v_insured_value := nullif(v_snapshot->'service_requests'->>'insured_value_ngn', '')::numeric;

    -- Only surcharges included in the original customer quotation are reused.
    -- Percentage charges are recalculated against the new base freight, while
    -- insurance remains a percentage of the declared goods value.
    for v_surcharge_line in
      select value
      from jsonb_array_elements(
        coalesce(v_snapshot->'calculation'->'surcharges', '[]'::jsonb)
      ) as quote_lines(value)
    loop
      v_surcharge_rule := null;

      select rule.value
        into v_surcharge_rule
      from jsonb_array_elements(
        coalesce(v_snapshot->'surcharge_rules', '[]'::jsonb)
      ) as rule(value)
      where rule.value->>'id' = v_surcharge_line->>'id'
      limit 1;

      if v_surcharge_rule is null then
        raise exception 'A surcharge rule is missing from the original quote snapshot. Manual review is required.';
      end if;

      if coalesce((v_surcharge_rule->>'is_percentage')::boolean, false) then
        if upper(coalesce(v_surcharge_rule->>'code', '')) = 'INSURANCE' then
          if v_insured_value is null or v_insured_value <= 0 then
            raise exception 'The original insured value is missing from the pricing snapshot.';
          end if;
          v_surcharge_amount := round(
            v_insured_value * (v_surcharge_rule->>'percentage')::numeric / 100,
            2
          );
        else
          v_surcharge_amount := round(
            v_base * (v_surcharge_rule->>'percentage')::numeric / 100,
            2
          );
        end if;
      else
        v_surcharge_amount := round(
          coalesce(nullif(v_surcharge_rule->>'amount_ngn', '')::numeric, 0),
          2
        );
      end if;

      v_surcharge_total := v_surcharge_total + v_surcharge_amount;
      v_surcharge_lines := v_surcharge_lines || jsonb_build_array(
        v_surcharge_line || jsonb_build_object('amount_ngn', v_surcharge_amount)
      );
    end loop;

    v_vat_rate := nullif(v_snapshot->>'vat_rate', '')::numeric;
    if v_vat_rate is null or v_vat_rate < 0 then
      raise exception 'The original VAT rate is missing or invalid in the pricing snapshot.';
    end if;

    v_subtotal := round(v_base + v_surcharge_total, 2);
    v_vat := round(v_subtotal * v_vat_rate, 2);
    v_verified_total := round(v_subtotal + v_vat, 2);

    v_verified_quote := jsonb_build_object(
      'volumetric_weight_kg', round(v_verified_volumetric, 3),
      'chargeable_weight_kg', v_verified_chargeable,
      'base_freight_ngn', round(v_base, 2),
      'surcharges', v_surcharge_lines,
      'surcharge_total_ngn', round(v_surcharge_total, 2),
      'subtotal_ngn', v_subtotal,
      'vat_rate', v_vat_rate,
      'vat_ngn', v_vat,
      'total_ngn', v_verified_total,
      'currency', coalesce(v_snapshot->>'currency', 'NGN'),
      'pricing_source', 'original_quote_snapshot'
    );
  else
    -- Historical shipments without a snapshot keep the previous tariff lookup.
    v_declared_quote := public.calculate_air_quote(
      s.origin_iata,
      s.destination_iata,
      coalesce(s.declared_chargeable_weight_kg, s.declared_weight_kg),
      0,
      0,
      0,
      s.carrier_id,
      '{}'::uuid[]
    );

    v_verified_quote := public.calculate_air_quote(
      s.origin_iata,
      s.destination_iata,
      p_verified_weight_kg,
      p_length_cm,
      p_width_cm,
      p_height_cm,
      s.carrier_id,
      '{}'::uuid[]
    );

    v_declared_total := (v_declared_quote->>'total_ngn')::numeric;
    v_verified_total := (v_verified_quote->>'total_ngn')::numeric;
    v_declared_chargeable := coalesce(
      s.declared_chargeable_weight_kg,
      s.declared_weight_kg
    );
    v_verified_chargeable := (v_verified_quote->>'chargeable_weight_kg')::numeric;
  end if;

  v_adjustment := greatest(0, round(v_verified_total - v_declared_total, 2));
  v_discrepancy := v_verified_chargeable > v_declared_chargeable;

  update public.shipments
  set verified_weight_kg = p_verified_weight_kg,
      verified_length_cm = p_length_cm,
      verified_width_cm = p_width_cm,
      verified_height_cm = p_height_cm,
      verified_chargeable_weight_kg = v_verified_chargeable,
      adjustment_amount_ngn = v_adjustment,
      verified_by = auth.uid(),
      verified_at = now(),
      cargo_status = case
        when v_discrepancy then 'held'::public.cargo_status
        else 'verified'::public.cargo_status
      end,
      updated_at = now()
  where id = s.id;

  if v_discrepancy then
    v_invoice_number := 'ADJ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

    insert into public.shipment_adjustment_invoices(
      shipment_id,
      invoice_number,
      declared_quote_ngn,
      verified_quote_ngn,
      amount_ngn
    )
    values (
      s.id,
      v_invoice_number,
      v_declared_total,
      v_verified_total,
      v_adjustment
    )
    on conflict (shipment_id) where status = 'pending'
    do update set
      declared_quote_ngn = excluded.declared_quote_ngn,
      verified_quote_ngn = excluded.verified_quote_ngn,
      amount_ngn = excluded.amount_ngn
    returning id, invoice_number
      into v_invoice_id, v_invoice_number;
  else
    update public.shipment_adjustment_invoices
    set status = 'void'
    where shipment_id = s.id
      and status = 'pending';

    if s.rfq_id is not null then
      update public.rfqs
      set status = 'RECEIVED_TERMINAL'
      where id = s.rfq_id
        and status = 'PAID_AND_BOOKED';

      if found then
        insert into public.shipment_milestones(rfq_id, status)
        values (s.rfq_id, 'RECEIVED_TERMINAL');
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'shipment_id', s.id,
    'declared_chargeable_weight_kg', v_declared_chargeable,
    'verified_chargeable_weight_kg', v_verified_chargeable,
    'declared_quote_ngn', v_declared_total,
    'verified_quote_ngn', v_verified_total,
    'adjustment_amount_ngn', v_adjustment,
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'chargeable_discrepancy', v_discrepancy,
    'status', case when v_discrepancy then 'held' else 'verified' end,
    'pricing_source', case
      when v_snapshot->>'pricing_source' = 'staff_tariff_manager'
        then 'original_quote_snapshot'
      else 'current_active_tariff_legacy_fallback'
    end
  );
end;
$$;

revoke all on function public.verify_shipment_cargo(uuid, numeric, numeric, numeric, numeric)
  from public, anon;
grant execute on function public.verify_shipment_cargo(uuid, numeric, numeric, numeric, numeric)
  to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
