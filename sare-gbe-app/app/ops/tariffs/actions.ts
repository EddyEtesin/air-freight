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

export async function updateRateCard(rateCardId:string,input:unknown) {
  if(!z.string().uuid().safeParse(rateCardId).success)return {error:"Invalid rate card."};
  const parsed=rateSchema.safeParse(input);
  if(!parsed.success)return {error:"Please check the rate card details."};
  if(parsed.data.origin_zone_id===parsed.data.destination_zone_id)return {error:"Origin and destination zones must differ."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired. Sign in again."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["pricing_desk","admin"].includes(profile.role))return {error:"You do not have permission to manage tariffs."};
  const {error}=await db.rpc("update_rate_card",{
    p_rate_card_id:rateCardId,p_name:parsed.data.name,
    p_origin_zone_id:parsed.data.origin_zone_id,p_destination_zone_id:parsed.data.destination_zone_id,
    p_carrier_id:parsed.data.carrier_id,p_brackets:parsed.data.brackets,
    p_surcharge_ids:parsed.data.surcharge_ids,
  });
  if(error)return {error:error.message};
  revalidatePath("/ops/tariffs");
  return {success:true};
}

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


export async function createCarrier(input: unknown) {
  const parsed = z.object({
    code:z.string().trim().min(2).max(12),name:z.string().trim().min(2),
    carrier_type:z.enum(["airline","courier"]),volumetric_divisor:z.number().refine(value=>value===5000||value===6000).nullable(),
    rounding_increment_kg:z.number().positive(),
  }).safeParse(input);
  if(!parsed.success)return {error:"Enter valid carrier details."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["pricing_desk","admin"].includes(profile.role))return {error:"You do not have permission to manage carriers."};
  const {error}=await db.rpc("create_carrier",{
    p_code:parsed.data.code,p_name:parsed.data.name,p_carrier_type:parsed.data.carrier_type,
    p_volumetric_divisor:parsed.data.volumetric_divisor,p_rounding_increment_kg:parsed.data.rounding_increment_kg,
  });
  if(error)return {error:error.message};
  revalidatePath("/ops/tariffs");revalidatePath("/ops/dispatch");
  return {success:true};
}

export async function createSurcharge(input: unknown) {
  const parsed=z.object({
    code:z.string().trim().min(2).max(24),name:z.string().trim().min(2),
    description:z.string().optional(),amount_ngn:z.number().min(0),
    is_percentage:z.boolean(),percentage:z.number().min(0).max(100),
    is_required:z.boolean(),
  }).safeParse(input);
  if(!parsed.success)return {error:"Enter valid surcharge details."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["pricing_desk","admin"].includes(profile.role))return {error:"You do not have permission to manage surcharges."};
  const {error}=await db.rpc("create_surcharge",{
    p_code:parsed.data.code,p_name:parsed.data.name,p_amount_ngn:parsed.data.amount_ngn,
    p_is_percentage:parsed.data.is_percentage,p_percentage:parsed.data.percentage,
    p_is_required:parsed.data.is_required,p_description:parsed.data.description??null,
  });
  if(error)return {error:error.message};
  revalidatePath("/ops/tariffs");
  return {success:true};
}


export async function createPricingZone(input:unknown){
  const parsed=z.object({code:z.string().trim().min(2).max(24),name:z.string().trim().min(2),description:z.string().optional()}).safeParse(input);
  if(!parsed.success)return {error:"Enter a valid zone code and name."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["pricing_desk","admin"].includes(profile.role))return {error:"You do not have permission to manage pricing zones."};
  const {error}=await db.rpc("create_pricing_zone",{p_code:parsed.data.code,p_name:parsed.data.name,p_description:parsed.data.description??null});
  if(error)return {error:error.message};
  revalidatePath("/ops/tariffs");
  return {success:true};
}

export async function createAirportHub(input:unknown){
  const parsed=z.object({
    iata_code:z.string().trim().length(3),name:z.string().trim().min(2),
    city:z.string().trim().min(2),state:z.string().trim().optional(),zone_id:z.string().uuid(),
  }).safeParse(input);
  if(!parsed.success)return {error:"Enter valid airport and zone details."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["pricing_desk","admin"].includes(profile.role))return {error:"You do not have permission to manage airport hubs."};
  const {error}=await db.rpc("create_airport_hub",{
    p_iata_code:parsed.data.iata_code.toUpperCase(),p_name:parsed.data.name,
    p_city:parsed.data.city,p_state:parsed.data.state??null,p_zone_id:parsed.data.zone_id,
  });
  if(error)return {error:error.message};
  revalidatePath("/ops/tariffs");
  return {success:true};
}

export async function setPlatformVolumetricDivisor(input: unknown) {
  const parsed = z.union([z.literal(5000), z.literal(6000)]).safeParse(input);
  if (!parsed.success) return { error: "Choose a divisor of 5000 or 6000." };

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk", "admin"].includes(profile.role)) {
    return { error: "You do not have permission to manage tariff settings." };
  }

  const { error } = await db.rpc("set_platform_volumetric_divisor", {
    p_volumetric_divisor: parsed.data,
  });
  if (error) return { error: error.message };

  revalidatePath("/ops/tariffs");
  return { success: true };
}

export async function setCarrierVolumetricDivisor(carrierId: string, input: unknown) {
  if (!z.string().uuid().safeParse(carrierId).success) return { error: "Invalid carrier." };
  const parsed = z.union([z.literal("platform"), z.literal(5000), z.literal(6000)]).safeParse(input);
  if (!parsed.success) return { error: "Choose the platform default, 5000 or 6000." };

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk", "admin"].includes(profile.role)) {
    return { error: "You do not have permission to manage carrier pricing." };
  }

  const { error } = await db.rpc("set_carrier_volumetric_divisor", {
    p_carrier_id: carrierId,
    p_volumetric_divisor: parsed.data === "platform" ? null : parsed.data,
  });
  if (error) return { error: error.message };

  revalidatePath("/ops/tariffs");
  return { success: true };
}
