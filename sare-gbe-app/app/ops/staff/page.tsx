import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import StaffManager from "./staff-manager";

async function StaffContent(){
  await io();
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect("/login?next=%2Fops%2Fstaff");

  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin")redirect("/ops");

  const {data,error}=await db.from("profiles")
    .select("id,email,full_name,phone,role")
    .neq("role","shipper")
    .order("full_name",{ascending:true});

  return <StaffManager staff={(data??[]) as never[]} currentUserId={user.id} loadError={error?.message}/>;
}

export default function StaffPage(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading staff access...</div>}><StaffContent/></Suspense>;
}
