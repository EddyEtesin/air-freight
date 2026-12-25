"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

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
