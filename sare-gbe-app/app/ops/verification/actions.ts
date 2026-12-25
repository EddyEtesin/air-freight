"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import {
  calculateAirFreightQuote,
  calculateAirFreightWeights,
  findWeightBracket,
} from "@/lib/air-freight-pricing-core.mjs";

const cargoItemSchema = z.object({
  pcs: z.coerce.number().int().min(1).max(1000),
  l: z.coerce.number().positive().max(10000),
  w: z.coerce.number().positive().max(10000),
  h: z.coerce.number().positive().max(10000),
  kg: z.coerce.number().positive().max(10000),
});

function back(message: string): never {
  redirect("/ops/verification?message=" + encodeURIComponent(message));
}

export async function verifyCargoWeight(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/staff/sign-in");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["ops_agent", "admin"].includes(profile.role)) redirect("/ops");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") redirect("/staff/mfa");

  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) back("Invalid shipment reference.");

  const db = supabaseAdmin();
  const { data: rfq, error: rfqError } = await db.from("rfqs")
    .select("id, status, cargo_verification_status, details, pricing_snapshot, quotes(id,total_kobo)")
    .eq("id", id.data)
    .eq("requires_weight_verification", true)
    .single();

  if (rfqError || !rfq || rfq.status !== "QUOTE_ACCEPTED" || rfq.cargo_verification_status !== "awaiting_intake") {
    back("This shipment is not awaiting physical weight verification.");
  }

  const details = rfq.details as { items?: unknown[]; value?: number | null };
  const declaredItems = Array.isArray(details.items) ? details.items : [];
  if (!declaredItems.length || declaredItems.length > 20) back("The saved cargo details are incomplete.");

  const verifiedItems = declaredItems.map((_, index) => {
    const parsed = cargoItemSchema.safeParse({
      pcs: form.get(`verified_${index}_pcs`),
      l: form.get(`verified_${index}_l`),
      w: form.get(`verified_${index}_w`),
      h: form.get(`verified_${index}_h`),
      kg: form.get(`verified_${index}_kg`),
    });
    if (!parsed.success) back(`Check the verified measurements for cargo entry ${index + 1}.`);
    return parsed.data;
  });

  const snapshot = rfq.pricing_snapshot as {
    volumetricDivisor?: number;
    carrierWeightRules?: { minimumBillableKg?: number; roundingIncrementKg?: number };
    weightBrackets?: Array<Record<string, unknown>>;
    surcharges?: Array<Record<string, unknown>>;
    selectedServices?: string[];
    rateCard?: { vatRatePercent?: number };
  } | null;

  if (
    !snapshot?.volumetricDivisor
    || !snapshot.carrierWeightRules?.minimumBillableKg
    || !snapshot.carrierWeightRules?.roundingIncrementKg
    || !Array.isArray(snapshot.weightBrackets)
    || !Array.isArray(snapshot.surcharges)
  ) {
    back("This quotation does not contain the saved tariff details required for cargo verification. Contact an administrator.");
  }

  let weights;
  let pricing;
  try {
    weights = calculateAirFreightWeights(verifiedItems, {
      volumetric_divisor: Number(snapshot.volumetricDivisor),
      minimum_billable_kg: Number(snapshot.carrierWeightRules.minimumBillableKg),
      rounding_increment_kg: Number(snapshot.carrierWeightRules.roundingIncrementKg),
    });

    const brackets = snapshot.weightBrackets.map((row) => ({
      ...row,
      id: String(row.id ?? ""),
      active: Boolean(row.active),
      minimum_kg: Number(row.minimum_kg),
      maximum_kg: row.maximum_kg == null ? null : Number(row.maximum_kg),
      pricing_model: String(row.pricing_model) as "fixed" | "base_plus_per_kg" | "per_kg",
      fixed_fee_ngn: row.fixed_fee_ngn == null ? null : Number(row.fixed_fee_ngn),
      base_fee_ngn: row.base_fee_ngn == null ? null : Number(row.base_fee_ngn),
      rate_per_kg_ngn: row.rate_per_kg_ngn == null ? null : Number(row.rate_per_kg_ngn),
    }));
    const bracket = findWeightBracket(brackets, weights.chargeable);
    if (!bracket) {
      back("The verified chargeable weight is outside the saved tariff brackets. Please ask the pricing administrator to review this cargo.");
    }

    const surcharges = snapshot.surcharges.map((row) => ({
      code: String(row.code),
      label: String(row.label),
      calculation_method: String(row.calculationMethod) as "fixed" | "per_kg" | "percentage",
      amount: Number(row.amount),
      optional: Boolean(row.optional),
      vat_applicable: Boolean(row.vatApplicable),
      active: true,
    }));

    pricing = calculateAirFreightQuote({
      chargeableKg: weights.chargeable,
      bracket,
      surcharges,
      selectedServices: snapshot.selectedServices ?? [],
      declaredValue: Number(details.value ?? 0),
      vatRatePercent: Number(snapshot.rateCard?.vatRatePercent ?? 7.5),
    });
  } catch (error) {
    back(error instanceof Error ? error.message : "Could not calculate the verified cargo price.");
  }

  const { data: adjustmentId, error: verifyError } = await db.rpc("record_cargo_weight_verification_with_audit_actor", {
    p_rfq: rfq.id,
    p_actor: user.id,
    p_verified_items: verifiedItems,
    p_actual_kg: weights.gross,
    p_volumetric_kg: weights.volumetric,
    p_chargeable_kg: weights.chargeable,
    p_final_breakdown: pricing.breakdown,
    p_final_total_kobo: pricing.totalKobo,
  });

  if (verifyError || !adjustmentId) {
    console.error("Cargo weight verification failed:", verifyError?.message);
    back("Could not save the verified cargo measurements. Please refresh and try again.");
  }

  const { data: adjustment } = await db.from("weight_adjustments")
    .select("id, status, adjustment_kobo, refund_amount_kobo")
    .eq("id", adjustmentId)
    .single();

  if (adjustment?.status === "refund_due") {
    const { data: initialPayment } = await db.from("payments")
      .select("method")
      .eq("rfq_id", rfq.id)
      .eq("payment_purpose", "initial")
      .eq("status", "confirmed")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (initialPayment?.method === "paystack") {
      const secret = process.env.PAYSTACK_SECRET_KEY;
      if (!secret) {
        back("A refund is due, but Paystack is not configured for refunds. Finance must review the refund.");
      }

      const refundReference = `SGRF-${String(adjustment.id).replaceAll("-", "")}`;
      const { data: reservation, error: reserveError } = await db.rpc("reserve_weight_adjustment_refund", {
        p_adjustment: adjustment.id,
        p_reference: refundReference,
      });

      const refund = Array.isArray(reservation) ? reservation[0] : reservation;
      if (reserveError || !refund) {
        console.error("Could not reserve Paystack refund:", reserveError?.message);
        back("Cargo was verified and a refund is due, but refund processing could not start. Finance must review it.");
      }

      try {
        const response = await fetch("https://api.paystack.co/refund", {
          method: "POST",
          headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            transaction: refund.transaction_reference,
            amount: refund.amount_kobo,
            currency: "NGN",
            reference: refundReference,
            customer_note: "Sáré-gbé Express cargo weight adjustment refund",
            merchant_note: `Weight adjustment refund for ${rfq.id}`,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        });
        const payload = await response.json() as {
          status?: boolean;
          message?: string;
          data?: { reference?: string; status?: string; amount?: number };
        };
        if (!response.ok || !payload.status) {
          console.error("Paystack refund request was not accepted:", payload.message ?? response.statusText);
          back("Cargo was verified. Paystack refund processing is awaiting confirmation and will be checked by Finance.");
        }

        const refundStatus = ["pending", "processing", "processed", "failed"].includes(payload.data?.status ?? "")
          ? payload.data?.status
          : "pending";
        const { error: statusError } = await db.rpc("update_weight_adjustment_refund_status", {
          p_refund_reference: payload.data?.reference ?? refundReference,
          p_transaction_reference: refund.transaction_reference,
          p_status: refundStatus,
          p_amount_kobo: Number(payload.data?.amount ?? refund.amount_kobo),
        });
        if (statusError) {
          console.error("Could not record Paystack refund status:", statusError.message);
          back("Cargo was verified and Paystack received the refund request. The refund status is awaiting webhook confirmation.");
        }
      } catch (error) {
        console.error("Paystack refund request outcome is uncertain:", error);
        back("Cargo was verified. The refund request is awaiting confirmation. Finance should check its status before retrying.");
      }
    }
  }

  const amount = Number(adjustment?.adjustment_kobo ?? 0);
  if (amount > 0) {
    back(`Cargo verified. The customer owes an additional ₦${(amount / 100).toLocaleString("en-NG")} before an AWB can be issued.`);
  }
  if (amount < 0) {
    back("Cargo verified. The excess payment refund has been initiated or sent to Finance for processing. An AWB will be issued after the refund is completed.");
  }
  back("Cargo verified. The final charge matches the original payment and an AWB has been issued.");
}
