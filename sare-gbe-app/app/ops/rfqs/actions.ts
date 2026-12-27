"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

const quoteInputSchema = z.object({
  rfqId: z.string().uuid(),
  carrierId: z.string().uuid(),
  selectedSurcharges: z.array(z.string().uuid()).max(30).default([]),
});

const sendInputSchema = quoteInputSchema.extend({
  hours: z.number().int().min(1).max(168),
  expectedTotalNgn: z.number().positive().max(100_000_000),
});

async function getPricingDeskSession() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();

  if (!user) {
    return { db: null, error: "Your session has expired. Sign in again." };
  }

  const { data: profile, error } = await db
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || !profile || !["pricing_desk", "admin"].includes(profile.role)) {
    return { db: null, error: "You do not have permission to price RFQs." };
  }

  return { db, error: null };
}

export async function calculateRfqTariffQuote(input: unknown) {
  const parsed = quoteInputSchema.safeParse(input);

  if (!parsed.success) {
    return { error: "Select a carrier and check the RFQ details." };
  }

  const session = await getPricingDeskSession();
  if (!session.db) return { error: session.error };

  const { data, error } = await session.db.rpc("calculate_rfq_air_quote", {
    p_rfq_id: parsed.data.rfqId,
    p_carrier_id: parsed.data.carrierId,
    p_selected_surcharges: parsed.data.selectedSurcharges,
  });

  if (error) {
    return { error: error.message };
  }

  return { quote: data as Record<string, unknown> };
}

export async function sendRfqTariffQuote(input: unknown) {
  const parsed = sendInputSchema.safeParse(input);

  if (!parsed.success) {
    return { error: "Check the carrier, surcharge selection and quote validity." };
  }

  const session = await getPricingDeskSession();
  if (!session.db) return { error: session.error };

  const { data, error } = await session.db.rpc("send_rfq_tariff_quote", {
    p_rfq_id: parsed.data.rfqId,
    p_carrier_id: parsed.data.carrierId,
    p_selected_surcharges: parsed.data.selectedSurcharges,
    p_hours: parsed.data.hours,
    p_expected_total_ngn: parsed.data.expectedTotalNgn,
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/ops/rfqs");
  revalidatePath("/dashboard");

  return { success: true, result: data as Record<string, unknown> };
}
