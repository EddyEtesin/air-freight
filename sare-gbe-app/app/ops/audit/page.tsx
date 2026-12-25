import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import AuditLogWorkspace from "./AuditLogWorkspace";

async function AuditContent() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please sign in.</p>;

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") {
    return <div role="alert" className="workspace-card p-5 text-sm text-red-700">You do not have permission to view audit logs.</div>;
  }

  const { data, error } = await supabase.from("audit_logs")
    .select("id,actor_id,action,entity_id,metadata,created_at,entity_table,operation,old_data,new_data,terminal_ip,terminal_tag")
    .order("created_at", { ascending: false })
    .limit(250);

  if (error) {
    console.error("Audit log query failed:", error.message);
    return <div role="alert" className="workspace-card p-5 text-sm text-red-700">Could not load audit logs. Make sure migration 012 has been applied.</div>;
  }

  return <AuditLogWorkspace rows={(data ?? []) as unknown as Parameters<typeof AuditLogWorkspace>[0]["rows"]}/>;
}

export default function AuditPage() {
  return <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white"/>}><AuditContent/></Suspense>;
}
