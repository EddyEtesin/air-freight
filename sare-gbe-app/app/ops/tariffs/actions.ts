"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

const rateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  origin_zone_id: z.string().uuid(),
  destination_zone_id: z.string().uuid(),
  carrier_id: z.string().uuid(),
  min_weight_kg: z.coerce.number().min(0),
  max_weight_kg: z.preprocess((v) => v === "" || v == null ? null : Number(v), z.number().positive().nullable()),
  pricing_method: z.enum(["flat_fee", "base_plus_per_kg", "straight_per_kg"]),
  flat_fee: z.coerce.number().min(0).default(0),
  base_fee: z.coerce.number().min(0).default(0),
  per_kg_fee: z.coerce.number().min(0).default(0),
});

export async function createRateCard(input: unknown) {
  const parsed = rateSchema.safeParse(input);
  if (!parsed.success) return { error: "Please check the rate card details." };
  if (parsed.data.origin_zone_id === parsed.data.destination_zone_id) return { error: "Origin and destination zones must differ." };

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk", "admin"].includes(profile.role)) return { error: "You do not have permission to manage tariffs." };

  const v = parsed.data;
  const { data: rate, error } = await db.from("rate_cards").insert({
    name: v.name, origin_zone_id: v.origin_zone_id, destination_zone_id: v.destination_zone_id,
    carrier_id: v.carrier_id, created_by: user.id,
  }).select("id").single();
  if (error || !rate) return { error: error?.message ?? "Could not create rate card." };

  const { error: bracketError } = await db.from("weight_brackets").insert({
    rate_card_id: rate.id, min_weight_kg: v.min_weight_kg, max_weight_kg: v.max_weight_kg,
    pricing_method: v.pricing_method, flat_fee: v.flat_fee, base_fee: v.base_fee, per_kg_fee: v.per_kg_fee,
  });
  if (bracketError) {
    await db.from("rate_cards").delete().eq("id", rate.id);
    return { error: bracketError.message };
  }

  revalidatePath("/ops/tariffs");
  return { success: true };
}

export async function calculateQuote(input: {
  origin_iata: string; destination_iata: string; actual_weight_kg: number;
  length_cm: number; width_cm: number; height_cm: number; carrier_id: string; selected_surcharges: string[];
}) {
  const schema = z.object({
    origin_iata: z.string().length(3), destination_iata: z.string().length(3),
    actual_weight_kg: z.number().positive(), length_cm: z.number().nonnegative(),
    width_cm: z.number().nonnegative(), height_cm: z.number().nonnegative(),
    carrier_id: z.string().uuid(), selected_surcharges: z.array(z.string().uuid()),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: "Enter a valid route, carrier, weight and dimensions." };

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Please sign in to calculate a live quote." };
  const { data, error } = await db.rpc("calculate_air_quote", parsed.data);
  if (error) return { error: error.message };
  return { quote: data as Record<string, unknown> };
}
