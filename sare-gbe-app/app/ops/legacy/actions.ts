"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

type DbSession = { db: Awaited<ReturnType<typeof supabaseServer>> | null; error: string | null };

const dbSession = async (): Promise<DbSession> => {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { db: null, error: "Your session has expired." };
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk","admin"].includes(profile.role)) {
    return { db: null, error: "You do not have permission to manage legacy requests." };
  }
  return { db, error: null };
};

export async function createLegacyRequest(input: unknown) {
  const schema = z.object({
    customer_name:z.string().trim().min(2),contact_email:z.string().email().or(z.literal("")),
    contact_phone:z.string().trim().min(7),origin_iata:z.string().length(3),destination_iata:z.string().length(3),
    cargo_description:z.string().trim().min(2),weight_kg:z.number().positive(),
    length_cm:z.number().nonnegative(),width_cm:z.number().nonnegative(),height_cm:z.number().nonnegative(),
  });
  const parsed=schema.safeParse(input);
  if(!parsed.success)return {error:"Check the request details and cargo dimensions."};
  const {db,error}=await dbSession();
  if(error || !db)return {error:error ?? "Authorisation failed."};
  const v=parsed.data;
  if(v.origin_iata===v.destination_iata)return {error:"Origin and destination must differ."};
  const requestRef="LR-"+Date.now().toString(36).toUpperCase();
  const {error:rpcError}=await db.rpc("create_legacy_request",{
    p_request_ref:requestRef,p_customer_name:v.customer_name,p_contact_email:v.contact_email||null,
    p_contact_phone:v.contact_phone,p_origin_iata:v.origin_iata,p_destination_iata:v.destination_iata,
    p_cargo_description:v.cargo_description,p_weight_kg:v.weight_kg,
    p_dimensions:{length_cm:v.length_cm,width_cm:v.width_cm,height_cm:v.height_cm},
  });
  if(rpcError)return {error:rpcError.message};
  revalidatePath("/ops/legacy");
  return {success:true};
}

export async function quoteLegacyRequest(id:string,amount:number) {
  const parsed=z.object({id:z.string().uuid(),amount:z.number().positive()}).safeParse({id,amount});
  if(!parsed.success)return {error:"Enter a valid quote amount."};
  const {db,error}=await dbSession();
  if(error)return {error};
  const {error:rpcError}=await db.rpc("quote_legacy_request",{p_request_id:id,p_quoted_amount_ngn:amount});
  if(rpcError)return {error:rpcError.message};
  revalidatePath("/ops/legacy");
  return {success:true};
}

export async function convertLegacyRequest(id:string) {
  if(!z.string().uuid().safeParse(id).success)return {error:"Invalid request."};
  const {db,error}=await dbSession();
  if(error)return {error};
  const {data,error:rpcError}=await db.rpc("convert_legacy_request_to_awb",{p_request_id:id});
  if(rpcError)return {error:rpcError.message};
  revalidatePath("/ops/legacy");
  revalidatePath("/ops/verification");
  return {success:true,awb:String(data)};
}
