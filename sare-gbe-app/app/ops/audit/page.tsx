import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";

type Params = Promise<{ message?: string }>;
type AuditRow = {
  id: number;
  actor_id: string | null;
  action: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

async function AuditContent() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please sign in.</p>;

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") return <p role="alert">You do not have permission to view audit logs.</p>;

  const { data, error } = await supabase.from("audit_logs")
    .select("id, actor_id, action, entity_id, metadata, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Audit log query failed:", error.message);
    return <p role="alert">Could not load audit logs.</p>;
  }

  const rows = (data ?? []) as AuditRow[];
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div><h1 className="text-2xl font-bold">Audit log</h1><p className="text-sm text-slate-600">The 100 most recent recorded administrative and operational events.</p></div>
      {!rows.length && <p className="rounded-lg border bg-white p-5">No audit events have been recorded.</p>}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="p-3">Time</th><th className="p-3">Action</th><th className="p-3">Actor</th><th className="p-3">Entity</th><th className="p-3">Details</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top">
                <td className="whitespace-nowrap p-3">{new Date(row.created_at).toLocaleString("en-NG")}</td>
                <td className="p-3 font-semibold">{row.action.replaceAll("_", " ")}</td>
                <td className="p-3 font-mono text-xs">{row.actor_id ?? "System"}</td>
                <td className="p-3 font-mono text-xs">{row.entity_id}</td>
                <td className="max-w-sm break-words p-3 text-xs text-slate-600">{JSON.stringify(row.metadata ?? {})}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AuditPage() {
  return <Suspense fallback={<p>Loading audit logs...</p>}><AuditContent /></Suspense>;
}
