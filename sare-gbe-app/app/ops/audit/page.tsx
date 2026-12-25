import { Suspense } from "react";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import AuditLogsManager from "./audit-manager";

async function AuditContent(){
  await io();
  const db=await supabaseServer();
  const {data,error}=await db.from("audit_logs")
    .select("id,actor_id,action,entity_id,metadata,table_name,record_id,old_data,new_data,actor_email,terminal_tag,terminal_ip,created_at")
    .order("created_at",{ascending:false}).limit(250);
  return <AuditLogsManager logs={(data??[]) as never[]} loadError={error?.message}/>;
}

export default function AuditPage(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}><AuditContent/></Suspense>;
}
