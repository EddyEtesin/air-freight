"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

export async function reviewTransfer(id:string,decision:"approve"|"reject"|"flag",note?:string){
  const valid=z.string().uuid().safeParse(id);
  if(!valid.success)return {error:"Invalid transfer reference."};
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["finance","admin"].includes(profile.role))return {error:"You do not have permission to review transfers."};
  const rpc=decision==="approve"?"approve_bank_transfer":decision==="reject"?"reject_bank_transfer":"flag_bank_transfer";
  const args=decision==="approve"?{p_transfer_id:id}:{p_transfer_id:id,p_note:note??null};
  const {error}=await db.rpc(rpc,args);
  if(error)return {error:error.message};
  revalidatePath("/ops/transfers");
  revalidatePath("/ops");
  return {success:true};
}


export async function recordShipmentTransfer(form:FormData){
  const parsed=z.object({
    shipment_id:z.string().uuid(),
    transfer_ref:z.string().trim().min(4).max(80),
    amount_ngn:z.coerce.number().positive(),
  }).safeParse({
    shipment_id:form.get("shipment_id"),
    transfer_ref:form.get("transfer_ref"),
    amount_ngn:form.get("amount_ngn"),
  });
  if(!parsed.success)return {error:"Enter a valid AWB, transfer reference and amount."};

  const receipt=form.get("receipt");
  if(!(receipt instanceof File)||receipt.size===0)return {error:"Choose a receipt file."};
  const allowed=["application/pdf","image/jpeg","image/png"];
  if(!allowed.includes(receipt.type)||receipt.size>8*1024*1024)return {error:"Receipt must be a PDF, JPG or PNG under 8 MB."};

  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["finance","admin"].includes(profile.role))return {error:"Only finance staff can record shipment transfers."};

  const ext=receipt.type==="application/pdf"?"pdf":receipt.type==="image/png"?"png":"jpg";
  const path="staff/"+parsed.data.shipment_id+"/"+crypto.randomUUID()+"."+ext;
  const storage=supabaseAdmin().storage.from("payment-receipts");
  const {error:uploadError}=await storage.upload(path,receipt,{contentType:receipt.type,upsert:false});
  if(uploadError)return {error:uploadError.message};

  const {error}=await db.rpc("record_shipment_bank_transfer",{
    p_shipment_id:parsed.data.shipment_id,
    p_transfer_ref:parsed.data.transfer_ref,
    p_amount_ngn:parsed.data.amount_ngn,
    p_receipt_path:path,
  });
  if(error){
    await storage.remove([path]);
    return {error:error.message};
  }
  revalidatePath("/ops/transfers");revalidatePath("/ops");revalidatePath("/ops/dispatch");
  return {success:true};
}
