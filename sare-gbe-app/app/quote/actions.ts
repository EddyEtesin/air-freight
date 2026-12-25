"use server";

import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { rfqSchema } from "@/lib/validations";
import {
  calculateAirFreightQuote,
  calculateAirFreightWeights,
  findWeightBracket,
} from "@/lib/air-freight-pricing-core.mjs";
import { canAccessCustomerWorkspace } from "@/lib/workspace-access.mjs";

const POLICY_VERSION = "weight-adjustment-v1";
const OPTIONAL_SERVICE_FIELDS = [
  { code: "pickup", field: "pickup" },
  { code: "delivery", field: "delivery" },
  { code: "insurance", field: "insure" },
  { code: "fragile", field: "fragile" },
  { code: "perishable", field: "perishable" },
  { code: "lithium_battery", field: "lithium_battery" },
];

export type InstantQuoteResult =
  | { success: false; message: string }
  | {
      success: true;
      rfqId: string;
      reference: string;
      totalNaira: number;
      totalKobo: number;
      chargeableKg: number;
      weightBracketName: string;
      actualKg: number;
      volumetricKg: number;
      breakdown: Record<string, number>;
      validUntil: string;
      customerLinked: boolean;
    };

export async function createInstantQuote(input: unknown): Promise<InstantQuoteResult> {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profileError || !canAccessCustomerWorkspace(profile?.role)) {
      return { success: false, message: "Please use a customer account to request an air-freight quotation." };
    }
  }

  if (!input || typeof input !== "object" || (input as Record<string, unknown>).policyAccepted !== "on") {
    return { success: false, message: "Please read and accept the weight and dimension verification notice before requesting a quotation." };
  }

  const parsed = rfqSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0]?.message ?? "Please check your shipment details." };
  }

  const request = parsed.data;
  const raw = input as Record<string, unknown>;
  const selectedServices = OPTIONAL_SERVICE_FIELDS.filter(({ field }) => raw[field] === "on").map(({ code }) => code);

  const db = supabaseAdmin();
  const today = new Date().toISOString().slice(0, 10);

  const [originHub, destinationHub] = await Promise.all([
    db.from("air_freight_hubs").select("hub_code, zone_code").eq("hub_code", request.origin).maybeSingle(),
    db.from("air_freight_hubs").select("hub_code, zone_code").eq("hub_code", request.destination).maybeSingle(),
  ]);

  if (originHub.error || destinationHub.error || !originHub.data || !destinationHub.data) {
    return { success: false, message: "Instant quotations are not configured for this airport route yet. Please contact Sáré-gbé Express." };
  }

  const [originZone, destinationZone] = await Promise.all([
    db.from("air_freight_zones").select("code").eq("code", originHub.data.zone_code).eq("active", true).maybeSingle(),
    db.from("air_freight_zones").select("code").eq("code", destinationHub.data.zone_code).eq("active", true).maybeSingle(),
  ]);
  if (!originZone.data || !destinationZone.data) {
    return { success: false, message: "The selected airport route is not active for instant quotations yet." };
  }

  const { data: card, error: cardError } = await db.from("air_freight_rate_cards")
    .select("*")
    .eq("origin_zone_code", originZone.data.code)
    .eq("destination_zone_code", destinationZone.data.code)
    .eq("active", true)
    .eq("is_default", true)
    .lte("effective_from", today)
    .or(`effective_to.is.null,effective_to.gte.${today}`)
    .maybeSingle();

  if (cardError || !card) {
    return { success: false, message: "A live tariff has not been configured for this airport route yet." };
  }

  const [carrierResult, bracketResult, surchargeResult] = await Promise.all([
    db.from("air_freight_carriers").select("*").eq("id", card.carrier_id).eq("active", true).maybeSingle(),
    db.from("air_freight_weight_brackets").select("*").eq("rate_card_id", card.id).eq("active", true).order("minimum_kg"),
    db.from("air_freight_surcharges").select("*").eq("rate_card_id", card.id).eq("active", true).order("label"),
  ]);

  const carrier = carrierResult.data;
  const brackets = bracketResult.data ?? [];
  const surcharges = surchargeResult.data ?? [];

  if (carrierResult.error || !carrier || bracketResult.error || surchargeResult.error) {
    console.error("Instant tariff lookup failed:", carrierResult.error?.message, bracketResult.error?.message, surchargeResult.error?.message);
    return { success: false, message: "We could not load the tariff for this route. Please try again or contact support." };
  }

  const requiredCharges = ["documentation", "handling"];
  if (requiredCharges.some((code) => !surcharges.some((charge) => charge.code === code && !charge.optional))) {
    return { success: false, message: "The route tariff is incomplete. Documentation and airport handling charges must be configured before instant quotations can be issued." };
  }

  const selectedOptionalCharges = surcharges.filter((charge) => charge.optional).map((charge) => charge.code);
  if (selectedServices.some((code) => !selectedOptionalCharges.includes(code))) {
    return { success: false, message: "One of the additional services selected is not available on this route. Remove it or contact our team." };
  }

  let weights;
  let selectedBracket;
  let pricing;
  try {
    weights = calculateAirFreightWeights(request.items, carrier);
    selectedBracket = findWeightBracket(brackets, weights.chargeable);
    if (!selectedBracket) {
      return { success: false, message: "Your shipment weight is outside the configured tariff brackets. Please contact our pricing team for a quotation." };
    }
    pricing = calculateAirFreightQuote({
      chargeableKg: weights.chargeable,
      bracket: selectedBracket,
      surcharges,
      selectedServices,
      declaredValue: request.value ?? 0,
      vatRatePercent: card.vat_rate_percent,
    });
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "We could not calculate this quotation." };
  }

  const quoteSnapshot = {
    version: 1,
    currency: "NGN",
    carrier: { code: carrier.code, name: carrier.name },
    route: {
      origin: request.origin,
      destination: request.destination,
      originZone: originZone.data.code,
      destinationZone: destinationZone.data.code,
    },
    carrierWeightRules: {
      minimumBillableKg: Number(carrier.minimum_billable_kg),
      roundingIncrementKg: Number(carrier.rounding_increment_kg),
    },
    volumetricDivisor: carrier.volumetric_divisor,
    weight: weights,
    weightBrackets: brackets.map((bracket) => ({
      id: bracket.id,
      name: bracket.name,
      active: Boolean(bracket.active),
      minimum_kg: Number(bracket.minimum_kg),
      maximum_kg: bracket.maximum_kg == null ? null : Number(bracket.maximum_kg),
      pricing_model: bracket.pricing_model,
      fixed_fee_ngn: bracket.fixed_fee_ngn == null ? null : Number(bracket.fixed_fee_ngn),
      base_fee_ngn: bracket.base_fee_ngn == null ? null : Number(bracket.base_fee_ngn),
      rate_per_kg_ngn: bracket.rate_per_kg_ngn == null ? null : Number(bracket.rate_per_kg_ngn),
    })),
    weightBracket: {
      id: selectedBracket.id,
      name: selectedBracket.name,
      minimumKg: Number(selectedBracket.minimum_kg),
      maximumKg: selectedBracket.maximum_kg == null ? null : Number(selectedBracket.maximum_kg),
      pricingModel: selectedBracket.pricing_model,
    },
    selectedServices,
    rateCard: {
      id: card.id,
      effectiveFrom: card.effective_from,
      effectiveTo: card.effective_to,
      vatRatePercent: Number(card.vat_rate_percent),
    },
    surcharges: surcharges
      .filter((charge) => !charge.optional || selectedServices.includes(charge.code))
      .map((charge) => ({
        code: charge.code,
        label: charge.label,
        calculationMethod: charge.calculation_method,
        amount: Number(charge.amount),
        optional: charge.optional,
        vatApplicable: charge.vat_applicable,
      })),
    vatRatePercent: Number(card.vat_rate_percent),
    breakdown: pricing.breakdown,
    totalNaira: pricing.total,
    totalKobo: pricing.totalKobo,
  };

  const details = {
    items: request.items,
    pickup: selectedServices.includes("pickup"),
    delivery: selectedServices.includes("delivery"),
    insure: selectedServices.includes("insurance"),
    fragile: selectedServices.includes("fragile"),
    perishable: selectedServices.includes("perishable"),
    lithium_battery: selectedServices.includes("lithium_battery"),
    pickupAddress: request.pickupAddress ?? null,
    deliveryAddress: request.deliveryAddress ?? null,
    value: request.value ?? null,
    selectedServices,
    quotePolicyVersion: POLICY_VERSION,
  };

  const { data: rfqId, error: createError } = await db.rpc("create_instant_air_freight_quote", {
    p_shipper: user?.id ?? null,
    p_email: request.email,
    p_phone: request.phone,
    p_origin: request.origin,
    p_destination: request.destination,
    p_details: details,
    p_chargeable_kg: weights.chargeable,
    p_actual_kg: weights.gross,
    p_volumetric_kg: weights.volumetric,
    p_rate_card_id: card.id,
    p_pricing_snapshot: quoteSnapshot,
    p_total_kobo: pricing.totalKobo,
    p_valid_hours: card.quote_valid_hours,
    p_policy_version: POLICY_VERSION,
  });

  if (createError || !rfqId) {
    console.error("Instant quotation creation failed:", createError?.message);
    return { success: false, message: "We calculated the price but could not save your quotation. Please try again." };
  }

  const validUntil = new Date(Date.now() + Number(card.quote_valid_hours) * 60 * 60 * 1000).toISOString();
  return {
    success: true,
    rfqId,
    reference: `SG-RFQ-${String(rfqId).slice(0, 8).toUpperCase()}`,
    totalNaira: pricing.total,
    totalKobo: pricing.totalKobo,
    chargeableKg: weights.chargeable,
    weightBracketName: String(selectedBracket.name ?? "Weight tier"),
    actualKg: weights.gross,
    volumetricKg: weights.volumetric,
    breakdown: pricing.breakdown,
    validUntil,
    customerLinked: Boolean(user),
  };
}
