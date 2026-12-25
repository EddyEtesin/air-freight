"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

export async function verifyCargo(input:unknown){
  const parsed=z.object({
    shipment_id:z.string().uuid(),verified_weight_kg:z.number().positive(),
    length_cm:z.number().nonnegative(),width_cm:z.number().nonnegative(),height_cm:z.number().nonnegative(),
  }).safeParse(input);
  if(!parsed.success)return {error:"Enter a valid scale weight and non-negative dimensions."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["ops_agent","admin"].includes(profile.role))return {error:"You do not have permission to verify cargo."};
  const {data,error}=await db.rpc("verify_shipment_cargo",{
    p_shipment_id:parsed.data.shipment_id,p_verified_weight_kg:parsed.data.verified_weight_kg,
    p_length_cm:parsed.data.length_cm,p_width_cm:parsed.data.width_cm,p_height_cm:parsed.data.height_cm,
  });
  if(error)return {error:error.message};
  revalidatePath("/ops/verification");revalidatePath("/ops");revalidatePath("/ops/dispatch");
  return {result:data as Record<string,unknown>};
}

export async function settleAdjustmentInvoice(invoiceId:string){
  if(!z.string().uuid().safeParse(invoiceId).success)return {error:"Invalid invoice."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["finance","admin"].includes(profile.role))return {error:"Only finance staff can settle adjustment invoices."};
  const {error}=await db.rpc("settle_adjustment_invoice",{p_invoice_id:invoiceId});
  if(error)return {error:error.message};
  revalidatePath("/ops/verification");revalidatePath("/ops/dispatch");
  return {success:true};
}

export async function assignCarrier(shipmentId:string,carrierId:string){
  const parsed=z.object({shipmentId:z.string().uuid(),carrierId:z.string().uuid()}).safeParse({shipmentId,carrierId});
  if(!parsed.success)return {error:"Choose a valid shipment and carrier."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["ops_agent","admin"].includes(profile.role))return {error:"You do not have permission to assign carriers."};
  const {error}=await db.rpc("assign_shipment_carrier",{p_shipment_id:shipmentId,p_carrier_id:carrierId});
  if(error)return {error:error.message};
  revalidatePath("/ops/verification");revalidatePath("/ops/dispatch");
  return {success:true};
}
