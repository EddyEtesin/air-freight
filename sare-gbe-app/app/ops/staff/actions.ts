"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const staffRole=z.enum(["pricing_desk","ops_agent","finance","admin"]);

async function getAdministrator(){
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {db:null,user:null,error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin")return {db:null,user:null,error:"Only administrators can manage staff access."};
  return {db,user,error:null};
}

export async function inviteStaff(form:FormData){
  const parsed=z.object({
    email:z.string().trim().email().max(254),
    full_name:z.string().trim().min(2).max(120),
    role:staffRole,
  }).safeParse({
    email:form.get("email"),
    full_name:form.get("full_name"),
    role:form.get("role"),
  });
  if(!parsed.success)return {error:"Enter a valid work email, staff name and role."};

  const {user,error:authError}=await getAdministrator();
  if(authError||!user)return {error:authError??"Administrator access required."};

  const admin=supabaseAdmin();
  const appUrl=process.env.APP_URL??"http://localhost:3000";
  const redirectTo=new URL("/auth/callback?next=%2Fops%2Fstaff",appUrl).toString();
  const {data,error}=await admin.auth.admin.inviteUserByEmail(parsed.data.email,{
    data:{full_name:parsed.data.full_name},
    redirectTo,
  });
  if(error)return {error:error.message};
  if(!data.user)return {error:"The invitation was created without a user record. Check Supabase Auth before retrying."};

  const {error:profileError}=await admin.from("profiles").upsert({
    id:data.user.id,
    email:parsed.data.email.toLowerCase(),
    full_name:parsed.data.full_name,
    role:parsed.data.role,
  },{onConflict:"id"});
  if(profileError)return {error:"The invitation was sent, but the staff profile could not be assigned: "+profileError.message};

  const {error:auditError}=await admin.from("audit_logs").insert({
    actor_id:user.id,
    actor_email:user.email,
    action:"staff_invited",
    entity_id:data.user.id,
    table_name:"profiles",
    record_id:data.user.id,
    metadata:{email:parsed.data.email.toLowerCase(),role:parsed.data.role},
    new_data:{email:parsed.data.email.toLowerCase(),full_name:parsed.data.full_name,role:parsed.data.role},
  });
  if(auditError)return {error:"Staff was invited and assigned, but the audit record failed: "+auditError.message};

  revalidatePath("/ops/staff");
  revalidatePath("/ops/audit");
  return {success:true};
}

export async function updateStaffRole(form:FormData){
  const parsed=z.object({
    user_id:z.string().uuid(),
    role:staffRole,
  }).safeParse({
    user_id:form.get("user_id"),
    role:form.get("role"),
  });
  if(!parsed.success)return {error:"Select a valid staff account and role."};

  const {user,error:authError}=await getAdministrator();
  if(authError||!user)return {error:authError??"Administrator access required."};
  if(parsed.data.user_id===user.id)return {error:"You cannot change your own administrator role."};

  const admin=supabaseAdmin();
  const {data:target,error:targetError}=await admin.from("profiles")
    .select("id,email,full_name,role")
    .eq("id",parsed.data.user_id)
    .single();
  if(targetError||!target)return {error:"Staff account not found."};
  if(target.role===parsed.data.role)return {success:true};

  if(target.role==="admin"&&parsed.data.role!=="admin"){
    const {count,error:countError}=await admin.from("profiles")
      .select("id",{count:"exact",head:true})
      .eq("role","admin");
    if(countError)return {error:countError.message};
    if((count??0)<=1)return {error:"The last administrator cannot be demoted."};
  }

  const {error:updateError}=await admin.from("profiles")
    .update({role:parsed.data.role})
    .eq("id",target.id);
  if(updateError)return {error:updateError.message};

  const {error:auditError}=await admin.from("audit_logs").insert({
    actor_id:user.id,
    actor_email:user.email,
    action:"staff_role_changed",
    entity_id:target.id,
    table_name:"profiles",
    record_id:target.id,
    metadata:{email:target.email,previous_role:target.role,new_role:parsed.data.role},
    old_data:{email:target.email,full_name:target.full_name,role:target.role},
    new_data:{email:target.email,full_name:target.full_name,role:parsed.data.role},
  });
  if(auditError)return {error:"Role was updated, but the audit record failed: "+auditError.message};

  revalidatePath("/ops/staff");
  revalidatePath("/ops/audit");
  revalidatePath("/ops");
  return {success:true};
}
