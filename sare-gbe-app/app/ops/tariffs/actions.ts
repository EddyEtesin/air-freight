"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

const bracketSchema = z.object({
  min_weight_kg: z.number().min(0),
  max_weight_kg: z.number().positive().nullable(),
  pricing_method: z.enum(["flat_fee", "base_plus_per_kg", "straight_per_kg"]),
  flat_fee: z.number().min(0),
  base_fee: z.number().min(0),
  per_kg_fee: z.number().min(0),
});

const rateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  origin_zone_id: z.string().uuid(),
  destination_zone_id: z.string().uuid(),
  carrier_id: z.string().uuid(),
  brackets: z.array(bracketSchema).min(1),
  surcharge_ids: z.array(z.string().uuid()).default([]),
});

export async function createRateCard(input: unknown) {
  const parsed = rateSchema.safeParse(input);
  if (!parsed.success) return { error: "Please check the rate card details." };
  const value = parsed.data;
  if (value.origin_zone_id === value.destination_zone_id) {
    return { error: "Origin and destination zones must differ." };
  }

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk", "admin"].includes(profile.role)) {
    return { error: "You do not have permission to manage tariffs." };
  }

  const { error } = await db.rpc("create_rate_card", {
    p_name: value.name,
    p_origin_zone_id: value.origin_zone_id,
    p_destination_zone_id: value.destination_zone_id,
    p_carrier_id: value.carrier_id,
    p_brackets: value.brackets,
    p_surcharge_ids: value.surcharge_ids,
  });
  if (error) return { error: error.message };

  revalidatePath("/ops/tariffs");
  return { success: true };
}

const quoteSchema = z.object({
  origin_iata: z.string().length(3),
  destination_iata: z.string().length(3),
  actual_weight_kg: z.number().positive(),
  length_cm: z.number().nonnegative(),
  width_cm: z.number().nonnegative(),
  height_cm: z.number().nonnegative(),
  carrier_id: z.string().uuid(),
  selected_surcharges: z.array(z.string().uuid()),
});

export async function calculateQuote(input: unknown) {
  const parsed = quoteSchema.safeParse(input);
  if (!parsed.success) return { error: "Enter a valid route, carrier, weight and dimensions." };

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Please sign in to calculate a live quote." };

  const { data, error } = await db.rpc("calculate_air_quote", parsed.data);
  if (error) return { error: error.message };
  return { quote: data as Record<string, unknown> };
}
