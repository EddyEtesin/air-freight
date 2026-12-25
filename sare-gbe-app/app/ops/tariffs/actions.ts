"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { HUBS } from "@/lib/validations";

const codeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,20}$/);
const money = z.coerce.number().min(0).max(100_000_000);
const nullableMoney = z.preprocess(
  (value) => value === "" || value === null || value === undefined ? null : Number(value),
  z.union([z.number().min(0).max(100_000_000), z.null()]),
);
const nullableWeight = z.preprocess(
  (value) => value === "" || value === null || value === undefined ? null : Number(value),
  z.union([z.number().min(0).max(100_000), z.null()]),
);

async function authorisedTariffEditor() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/staff/sign-in");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk", "admin"].includes(profile.role)) redirect("/ops");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") redirect("/staff/mfa");
  return { user, db: supabase, admin: supabaseAdmin() };
}

function back(message: string): never {
  redirect("/ops/tariffs?message=" + encodeURIComponent(message));
}

export async function saveZone(form: FormData) {
  const { db } = await authorisedTariffEditor();
  const parsed = z.object({
    code: codeSchema,
    name: z.string().trim().min(2).max(80),
  }).safeParse({ code: form.get("code"), name: form.get("name") });
  if (!parsed.success) back("Enter a valid zone code and name.");
  const { data: existingZone } = await db.from("air_freight_zones").select("active").eq("code", parsed.data.code).maybeSingle();
  const { error } = await db.from("air_freight_zones").upsert(
    { ...parsed.data, active: existingZone?.active ?? true },
    { onConflict: "code" },
  );
  if (error) {
    console.error("Tariff zone save failed:", error.message);
    back("Could not save the zone.");
  }
  back("Zone saved.");
}

export async function saveCarrier(form: FormData) {
  const { db } = await authorisedTariffEditor();
  const parsed = z.object({
    code: codeSchema,
    name: z.string().trim().min(2).max(100),
    volumetric_divisor: z.coerce.number().int().refine((v) => v === 5000 || v === 6000),
    minimum_billable_kg: z.coerce.number().positive().max(10000),
    rounding_increment_kg: z.coerce.number().positive().max(1000),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) back("Check the carrier details and weight settings.");
  const { data: existingCarrier } = await db.from("air_freight_carriers").select("active").eq("code", parsed.data.code).maybeSingle();
  const { error } = await db.from("air_freight_carriers").upsert(
    { ...parsed.data, active: existingCarrier?.active ?? true },
    { onConflict: "code" },
  );
  if (error) {
    console.error("Air carrier save failed:", error.message);
    back("Could not save the air carrier.");
  }
  back("Air carrier saved.");
}

export async function mapHubToZone(form: FormData) {
  const { user, admin } = await authorisedTariffEditor();
  const parsed = z.object({
    hub_code: z.enum(HUBS),
    zone_code: codeSchema,
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) back("Choose a valid hub and zone.");

  const { error } = await admin.rpc("assign_air_freight_hub_to_zone", {
    p_hub_code: parsed.data.hub_code,
    p_zone_code: parsed.data.zone_code,
    p_actor: user.id,
  });
  if (error) {
    console.error("Hub zone mapping failed:", error.message);
    back(error.message || "Could not assign the hub to that zone.");
  }
  back("Airport hub assignment saved. Any zone that lost its last hub has had its route cards deactivated.");
}

export async function removeHubAssignment(form: FormData) {
  const { user, admin } = await authorisedTariffEditor();
  const hubCode = z.enum(HUBS).safeParse(form.get("hub_code"));
  if (!hubCode.success) back("Choose a valid airport hub.");

  const { error } = await admin.rpc("unassign_air_freight_hub", {
    p_hub_code: hubCode.data,
    p_actor: user.id,
  });
  if (error) {
    console.error("Airport hub unassignment failed:", error.message);
    back(error.message || "Could not remove this airport hub assignment.");
  }
  back("Airport hub unassigned. The airport remains available and can be assigned to another zone later.");
}

export async function saveRateCard(form: FormData) {
  const { db } = await authorisedTariffEditor();
  const parsed = z.object({
    id: z.string().uuid().optional(),
    origin_zone_code: codeSchema,
    destination_zone_code: codeSchema,
    carrier_id: z.string().uuid(),
    vat_rate_percent: z.coerce.number().min(0).max(100),
    quote_valid_hours: z.coerce.number().int().min(1).max(168),
    effective_from: z.string().date(),
    effective_to: z.union([z.string().date(), z.literal("")]).optional(),
    is_default: z.enum(["on","off"]).optional(),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) back("Check the rate card details.");

  const { id, effective_to, is_default, ...values } = parsed.data;
  const existing = id
    ? await db.from("air_freight_rate_cards").select("id,active,is_default").eq("id",id).maybeSingle()
    : { data: null, error: null };
  if (existing.error || (id && !existing.data)) back("The rate card could not be found. Refresh and try again.");
  if (existing.data?.active && (
    existing.data.is_default !== (is_default === "on")
  )) {
    back("Deactivate this rate card before changing whether it is the default for its route.");
  }

  const payload = {
    ...values,
    effective_to: effective_to || null,
    is_default: existing.data?.active ? existing.data.is_default : is_default === "on",
    currency: "NGN",
    active: existing.data?.active ?? false,
  };
  const result = id
    ? await db.from("air_freight_rate_cards").update(payload).eq("id",id)
    : await db.from("air_freight_rate_cards").insert(payload);

  if (result.error) {
    console.error("Rate card save failed:", result.error.message);
    back("Could not save the rate card. Check route dates and duplicate default settings.");
  }
  back(id ? "Rate card changes saved." : "Rate card saved as inactive. Add its weight brackets and surcharges, then activate it.");
}

export async function saveWeightBracket(form: FormData) {
  const { db } = await authorisedTariffEditor();
  const maximumRaw = String(form.get("maximum_kg") ?? "").trim();
  const parsed = z.object({
    id: z.string().uuid().optional(),
    rate_card_id: z.string().uuid(),
    name: z.string().trim().min(2).max(80),
    minimum_kg: z.coerce.number().min(0).max(100000),
    maximum_kg: nullableWeight,
    pricing_model: z.enum(["fixed", "base_plus_per_kg", "per_kg"]),
    fixed_fee_ngn: nullableMoney,
    base_fee_ngn: nullableMoney,
    rate_per_kg_ngn: nullableMoney,
  }).superRefine((value, ctx) => {
    if (value.maximum_kg !== null && value.maximum_kg < value.minimum_kg) {
      ctx.addIssue({ code: "custom", path: ["maximum_kg"], message: "Maximum weight must be at least the minimum." });
    }
    if (value.pricing_model === "fixed" && value.fixed_fee_ngn === null) {
      ctx.addIssue({ code: "custom", path: ["fixed_fee_ngn"], message: "Enter the fixed fee." });
    }
    if (value.pricing_model === "base_plus_per_kg" && (value.base_fee_ngn === null || value.rate_per_kg_ngn === null)) {
      ctx.addIssue({ code: "custom", path: ["base_fee_ngn"], message: "Enter the base fee and per-kg rate." });
    }
    if (value.pricing_model === "per_kg" && value.rate_per_kg_ngn === null) {
      ctx.addIssue({ code: "custom", path: ["rate_per_kg_ngn"], message: "Enter the per-kg rate." });
    }
  }).safeParse({
    id: String(form.get("id") ?? "").trim() || undefined,
    rate_card_id: form.get("rate_card_id"),
    name: form.get("name"),
    minimum_kg: form.get("minimum_kg"),
    maximum_kg: maximumRaw === "" ? null : maximumRaw,
    pricing_model: form.get("pricing_model"),
    fixed_fee_ngn: String(form.get("fixed_fee_ngn") ?? "").trim() === "" ? null : form.get("fixed_fee_ngn"),
    base_fee_ngn: String(form.get("base_fee_ngn") ?? "").trim() === "" ? null : form.get("base_fee_ngn"),
    rate_per_kg_ngn: String(form.get("rate_per_kg_ngn") ?? "").trim() === "" ? null : form.get("rate_per_kg_ngn"),
  });
  if (!parsed.success) back("Check the weight bracket and its pricing values.");

  const { data: existing, error: lookupError } = await db.from("air_freight_weight_brackets")
    .select("id, minimum_kg, maximum_kg")
    .eq("rate_card_id", parsed.data.rate_card_id)
    .eq("active", true);
  const currentBracket = parsed.data.id
    ? await db.from("air_freight_weight_brackets").select("active").eq("id",parsed.data.id).maybeSingle()
    : { data: null, error: null };
  if (currentBracket.error || (parsed.data.id && !currentBracket.data)) back("The weight bracket could not be found. Refresh and try again.");
  if (lookupError) back("Could not check existing weight brackets.");

  const overlaps = (existing ?? []).filter((row) => row.id !== parsed.data.id).some((row) => {
    const otherMax = row.maximum_kg == null ? Number.POSITIVE_INFINITY : Number(row.maximum_kg);
    const newMax = parsed.data.maximum_kg == null ? Number.POSITIVE_INFINITY : parsed.data.maximum_kg;
    return Number(row.minimum_kg) <= newMax && parsed.data.minimum_kg <= otherMax;
  });
  if (overlaps) back("This weight bracket overlaps an existing active bracket. Adjust the weight limits first.");

  const { id: bracketId, ...values } = parsed.data;
  const active = currentBracket.data?.active ?? true;
  const { error } = bracketId
    ? await db.from("air_freight_weight_brackets").update({ ...values, active }).eq("id", bracketId)
    : await db.from("air_freight_weight_brackets").insert({ ...values, active: true });
  if (error) {
    console.error("Weight bracket save failed:", error.message);
    back("Could not save the weight bracket.");
  }
  back(bracketId ? "Weight bracket updated." : "Weight bracket saved.");
}

export async function saveSurcharge(form: FormData) {
  const { db } = await authorisedTariffEditor();
  const parsed = z.object({
    rate_card_id: z.string().uuid(),
    code: z.enum(["documentation", "handling", "pickup", "delivery", "insurance", "fragile", "perishable", "lithium_battery", "other"]),
    label: z.string().trim().min(2).max(100),
    calculation_method: z.enum(["fixed", "per_kg", "percentage"]),
    amount: money,
    optional: z.enum(["on"]).optional(),
    vat_applicable: z.enum(["on"]).optional(),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) back("Check the surcharge details.");
  const { data: existingSurcharge } = await db.from("air_freight_surcharges")
    .select("active")
    .eq("rate_card_id", parsed.data.rate_card_id)
    .eq("code", parsed.data.code)
    .maybeSingle();
  const { error } = await db.from("air_freight_surcharges").upsert({
    ...parsed.data,
    optional: Boolean(parsed.data.optional),
    vat_applicable: Boolean(parsed.data.vat_applicable),
    active: existingSurcharge?.active ?? true,
  }, { onConflict: "rate_card_id,code" });
  if (error) {
    console.error("Surcharge save failed:", error.message);
    back("Could not save the surcharge.");
  }
  back("Surcharge saved.");
}

export async function activateRateCard(form: FormData) {
  const { user, admin } = await authorisedTariffEditor();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) back("Invalid rate card.");

  const { error } = await admin.rpc("activate_air_freight_rate_card", {
    p_rate_card: id.data,
    p_actor: user.id,
  });
  if (error) {
    console.error("Rate card activation failed:", error.message);
    back(error.message || "Could not activate this rate card.");
  }
  back("Rate card activated. Any previous active default for this route has been retired.");
}

export async function deactivateTariffItem(form: FormData) {
  const { db } = await authorisedTariffEditor();
  const parsed = z.object({
    kind: z.enum(["carrier", "rate_card", "weight_bracket", "surcharge"]),
    id: z.string().uuid(),
  }).safeParse({ kind: form.get("kind"), id: form.get("id") });
  if (!parsed.success) back("Invalid tariff record.");

  const table = {
    carrier: "air_freight_carriers",
    rate_card: "air_freight_rate_cards",
    weight_bracket: "air_freight_weight_brackets",
    surcharge: "air_freight_surcharges",
  }[parsed.data.kind];

  const { error } = await db.from(table).update({ active: false }).eq("id", parsed.data.id);
  if (error) {
    console.error("Tariff deactivation failed:", error.message);
    back("Could not deactivate this tariff record.");
  }
  back("Tariff record deactivated. Existing quotations are not changed.");
}


export async function setZoneActive(form: FormData) {
  const { user, admin } = await authorisedTariffEditor();
  const parsed = z.object({
    code: codeSchema,
    active: z.enum(["true", "false"]),
  }).safeParse({ code: form.get("code"), active: form.get("active") });
  if (!parsed.success) back("Choose a valid pricing zone.");

  const { error } = await admin.rpc("set_air_freight_zone_active", {
    p_zone_code: parsed.data.code,
    p_active: parsed.data.active === "true",
    p_actor: user.id,
  });
  if (error) {
    console.error("Pricing zone status change failed:", error.message);
    back(error.message || "Could not update the pricing zone.");
  }
  back(parsed.data.active === "true"
    ? "Pricing zone reactivated. Its previous rate cards remain inactive until you activate them."
    : "Pricing zone deactivated. Any rate cards using it were also deactivated. Existing quotes are unchanged.");
}

export async function deleteZone(form: FormData) {
  const { user, admin } = await authorisedTariffEditor();
  const code = codeSchema.safeParse(form.get("code"));
  if (!code.success) back("Choose a valid pricing zone.");

  const { error } = await admin.rpc("delete_air_freight_zone", {
    p_zone_code: code.data,
    p_actor: user.id,
  });
  if (error) {
    console.error("Pricing zone deletion failed:", error.message);
    back(error.message || "Could not remove this pricing zone.");
  }
  back("Pricing zone removed.");
}


export async function renameWeightBracket(form: FormData) {
  const { db } = await authorisedTariffEditor();
  const parsed = z.object({
    id: z.string().uuid(),
    name: z.string().trim().min(2).max(80),
  }).safeParse({ id: form.get("id"), name: form.get("name") });
  if (!parsed.success) back("Enter a bracket name between 2 and 80 characters.");

  const { error } = await db.from("air_freight_weight_brackets")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.id);
  if (error) {
    console.error("Weight bracket rename failed:", error.message);
    back("Could not rename this weight bracket.");
  }
  back("Weight bracket name updated. Existing quotations keep the name saved at the time they were issued.");
}

export type QuoteSimulatorInput = {
  origin_iata: string;
  destination_iata: string;
  actual_weight_kg: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  carrier_id: string;
  selected_surcharges: string[];
  declared_value_ngn?: number;
  pieces?: number;
};

export type QuoteSimulatorResult =
  | { success: true; quote: Record<string, unknown> }
  | { success: false; message: string };

export async function simulateAirQuote(input: QuoteSimulatorInput): Promise<QuoteSimulatorResult> {
  const { admin } = await authorisedTariffEditor();
  const parsed = z.object({
    origin_iata: z.enum(HUBS),
    destination_iata: z.enum(HUBS),
    actual_weight_kg: z.number().positive().max(100000),
    length_cm: z.number().positive().max(10000),
    width_cm: z.number().positive().max(10000),
    height_cm: z.number().positive().max(10000),
    carrier_id: z.string().uuid(),
    selected_surcharges: z.array(z.string().min(2).max(40)).default([]),
    declared_value_ngn: z.number().min(0).max(1_000_000_000).default(0),
    pieces: z.number().int().min(1).max(1000).default(1),
  }).safeParse(input);

  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0]?.message ?? "Check the cargo details." };
  }
  if (parsed.data.origin_iata === parsed.data.destination_iata) {
    return { success: false, message: "Choose two different airports." };
  }

  const { data, error } = await admin.rpc("calculate_air_quote", {
    p_origin_iata: parsed.data.origin_iata,
    p_destination_iata: parsed.data.destination_iata,
    p_actual_weight_kg: parsed.data.actual_weight_kg,
    p_length_cm: parsed.data.length_cm,
    p_width_cm: parsed.data.width_cm,
    p_height_cm: parsed.data.height_cm,
    p_carrier_id: parsed.data.carrier_id,
    p_selected_surcharges: parsed.data.selected_surcharges,
    p_declared_value_ngn: parsed.data.declared_value_ngn ?? 0,
    p_pieces: parsed.data.pieces ?? 1,
  });

  if (error || !data) {
    return { success: false, message: error?.message ?? "The tariff calculation could not be completed." };
  }
  return { success: true, quote: data as Record<string, unknown> };
}
