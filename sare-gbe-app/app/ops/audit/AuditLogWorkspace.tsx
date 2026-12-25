"use client";

import { useMemo, useState } from "react";
import { Search, X, ShieldCheck, ArrowDownUp, FileJson, Clock3 } from "lucide-react";

type AuditRow={
  id:number;actor_id:string|null;action:string;entity_id:string;metadata:Record<string,unknown>;
  created_at:string;entity_table:string|null;operation:string|null;old_data:Record<string,unknown>|null;
  new_data:Record<string,unknown>|null;terminal_ip:string|null;terminal_tag:string|null;
};

const moduleOf=(row:AuditRow)=>row.entity_table??row.action.split(".")[0]??"system";
const operationOf=(row:AuditRow)=>row.operation??row.action.split(".")[1]??row.action;
const badge=(operation:string)=>{
  const value=operation.toLowerCase();
  return value==="insert"?"bg-emerald-50 text-emerald-800":value==="delete"?"bg-red-50 text-red-700":value==="update"?"bg-amber-50 text-amber-800":"bg-slate-100 text-slate-700";
};

export default function AuditLogWorkspace({rows}:{rows:AuditRow[]}) {
  const [search,setSearch]=useState("");
  const [moduleFilter,setModuleFilter]=useState("all");
  const [selected,setSelected]=useState<AuditRow|null>(null);
  const modules=["all",...new Set(rows.map(moduleOf))];
  const filtered=useMemo(()=>rows.filter(row=>{
    const moduleMatch=moduleFilter==="all"||moduleOf(row)===moduleFilter;
    const haystack=[row.action,row.entity_id,row.actor_id,row.entity_table,row.operation,row.terminal_ip,row.terminal_tag,JSON.stringify(row.metadata??{})].join(" ").toLowerCase();
    return moduleMatch&&haystack.includes(search.toLowerCase());
  }),[rows,moduleFilter,search]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Governance & traceability</p><h1 className="mt-1 text-2xl font-bold text-[#0B132B] sm:text-3xl">Audit logs</h1><p className="mt-2 text-sm text-slate-500">Database-recorded changes across pricing, payments, shipments and flight manifests.</p></div><div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"><ShieldCheck size={15} className="text-emerald-700"/> Immutable event history</div></header>

      <section className="workspace-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4">
          <div className="flex flex-wrap gap-1">{modules.map(module=><button key={module} type="button" onClick={()=>setModuleFilter(module)} className={moduleFilter===module?"rounded-lg bg-[#0B132B] px-3 py-2 text-xs font-semibold capitalize text-white":"rounded-lg px-3 py-2 text-xs font-semibold capitalize text-slate-600 hover:bg-slate-100"}>{module==="all"?"All modules":module.replaceAll("_"," ")}</button>)}</div>
          <label className="relative block w-full"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search actor, event, record ID, terminal IP or tag" className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-500"/></label>
        </div>
        <div className="overflow-x-auto"><table className="workspace-table w-full min-w-[1000px] text-sm">
          <thead><tr><th>Time</th><th>Module / table</th><th>Event</th><th>Staff actor</th><th>Terminal</th><th>Record</th><th></th></tr></thead>
          <tbody>{filtered.map(row=><tr key={row.id}>
            <td className="whitespace-nowrap"><p className="text-xs font-medium text-slate-700">{new Date(row.created_at).toLocaleDateString("en-NG")}</p><p className="mt-1 font-mono text-[10px] text-slate-400">{new Date(row.created_at).toLocaleTimeString("en-NG")}</p></td>
            <td><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold capitalize text-slate-700">{moduleOf(row).replaceAll("_"," ")}</span><p className="mt-1 text-[10px] text-slate-400">{row.entity_table??"Application event"}</p></td>
            <td><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase ${badge(operationOf(row))}`}>{operationOf(row)}</span><p className="mt-1 text-[10px] text-slate-500">{row.action}</p></td>
            <td className="font-mono text-[10px] text-slate-600">{row.actor_id??"System / webhook"}</td>
            <td><p className="font-mono text-[10px] text-slate-600">{row.terminal_ip??"—"}</p><p className="mt-1 max-w-36 truncate text-[10px] text-slate-400">{row.terminal_tag??"—"}</p></td>
            <td className="font-mono text-[10px] text-slate-600">{row.entity_id}</td>
            <td className="text-right"><button type="button" onClick={()=>setSelected(row)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-amber-400"><FileJson size={13}/> View diff</button></td>
          </tr>)}
          {!filtered.length&&<tr><td colSpan={7} className="py-12 text-center text-sm text-slate-500">No audit events match this filter.</td></tr>}</tbody>
        </table></div>
        <footer className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400"><span>Showing {filtered.length} of {rows.length} events</span><span>Most recent first</span></footer>
      </section>

      {selected&&<div className="fixed inset-0 z-[90]"><button type="button" aria-label="Close audit diff" onClick={()=>setSelected(null)} className="absolute inset-0 bg-slate-950/50"/><aside role="dialog" aria-modal="true" className="absolute inset-y-0 right-0 flex w-full max-w-3xl flex-col bg-white shadow-2xl"><header className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">Audit event #{selected.id}</p><h2 className="mt-1 text-lg font-bold text-[#0B132B]">{selected.action}</h2><p className="mt-1 text-xs text-slate-500">{new Date(selected.created_at).toLocaleString("en-NG")} · {selected.entity_table??"Application event"}</p></div><button type="button" onClick={()=>setSelected(null)} className="rounded-lg border border-slate-200 p-2 text-slate-500"><X size={17}/></button></header>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <div className="grid gap-2 sm:grid-cols-2"><div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">Actor</p><p className="mt-1 break-all font-mono text-xs">{selected.actor_id??"System / webhook"}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">Terminal / IP</p><p className="mt-1 font-mono text-xs">{selected.terminal_tag??"Unknown terminal"} · {selected.terminal_ip??"IP unavailable"}</p></div></div>
            <div className="grid gap-4 lg:grid-cols-2"><section className="min-w-0"><h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700"><ArrowDownUp size={14}/> Previous data</h3><pre className="max-h-[65vh] overflow-auto rounded-xl bg-slate-950 p-4 text-[10px] leading-5 text-slate-100">{selected.old_data?JSON.stringify(selected.old_data,null,2):"No previous row. This was an INSERT event."}</pre></section><section className="min-w-0"><h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700"><FileJson size={14}/> New data</h3><pre className="max-h-[65vh] overflow-auto rounded-xl bg-slate-950 p-4 text-[10px] leading-5 text-slate-100">{selected.new_data?JSON.stringify(selected.new_data,null,2):"No new row. This was a DELETE event."}</pre></section></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Event metadata</p><pre className="mt-2 whitespace-pre-wrap break-all text-[10px] leading-5 text-slate-600">{JSON.stringify(selected.metadata??{},null,2)}</pre></div>
          </div></aside></div>}
    </div>
  );
}
