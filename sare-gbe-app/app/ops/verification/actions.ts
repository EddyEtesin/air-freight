"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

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

export async function recordAdjustmentInvoiceTransfer(form:FormData){
  const parsed=z.object({
    invoice_id:z.string().uuid(),
    transfer_ref:z.string().trim().min(4).max(80),
    amount_ngn:z.coerce.number().positive(),
  }).safeParse({
    invoice_id:form.get("invoice_id"),
    transfer_ref:form.get("transfer_ref"),
    amount_ngn:form.get("amount_ngn"),
  });
  if(!parsed.success)return {error:"Enter a valid transfer reference and payment amount."};

  const receipt=form.get("receipt");
  if(!(receipt instanceof File)||receipt.size===0)return {error:"Choose a receipt file."};
  const allowed=["application/pdf","image/jpeg","image/png"];
  if(!allowed.includes(receipt.type)||receipt.size>8*1024*1024)return {error:"Receipt must be a PDF, JPG or PNG under 8 MB."};

  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["finance","admin"].includes(profile.role))return {error:"Only finance staff can submit adjustment payment evidence."};

  const ext=receipt.type==="application/pdf"?"pdf":receipt.type==="image/png"?"png":"jpg";
  const path="adjustments/"+parsed.data.invoice_id+"/"+crypto.randomUUID()+"."+ext;
  const storage=supabaseAdmin().storage.from("payment-receipts");
  const {error:uploadError}=await storage.upload(path,receipt,{contentType:receipt.type,upsert:false});
  if(uploadError)return {error:uploadError.message};

  const {error}=await db.rpc("record_adjustment_invoice_transfer",{
    p_invoice_id:parsed.data.invoice_id,
    p_transfer_ref:parsed.data.transfer_ref,
    p_amount_ngn:parsed.data.amount_ngn,
    p_receipt_path:path,
  });
  if(error){
    await storage.remove([path]);
    return {error:error.message};
  }
  revalidatePath("/ops/transfers");
  revalidatePath("/ops/verification");
  revalidatePath("/ops/dispatch");
  revalidatePath("/ops");
  return {success:true};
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
  revalidatePath("/ops/verification");revalidatePath("/ops/dispatch");revalidatePath("/ops");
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
