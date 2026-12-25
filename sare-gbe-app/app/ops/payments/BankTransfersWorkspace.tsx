"use client";

import { useMemo, useState } from "react";
import { Search, X, FileImage, FileText, ExternalLink, CheckCircle2, Flag, Clock3 } from "lucide-react";
import { review } from "./actions";

type PaymentRow = {
  id: string;
  rfq_id: string;
  amount_kobo: number;
  receipt_path: string | null;
  created_at: string;
  status: string;
  payment_purpose?: string;
  url: string | null;
  reference?: string | null;
  origin?: string | null;
  destination?: string | null;
  awb?: string | null;
};

const money=(kobo:number)=>"₦"+(kobo/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const statusLabel=(status:string)=>status==="confirmed"?"Matched":status==="rejected"?"Flagged":"Pending review";

export default function BankTransfersWorkspace({ rows }: { rows: PaymentRow[] }) {
  const [filter,setFilter]=useState("all");
  const [search,setSearch]=useState("");
  const [preview,setPreview]=useState<PaymentRow|null>(null);
  const filtered=useMemo(()=>rows.filter((row)=>{
    const statusMatch=filter==="all" || (filter==="pending" && row.status==="pending") || (filter==="matched" && row.status==="confirmed") || (filter==="flagged" && row.status==="rejected");
    const text=[row.reference,row.awb,row.rfq_id,row.origin,row.destination].join(" ").toLowerCase();
    return statusMatch && text.includes(search.toLowerCase());
  }),[rows,filter,search]);

  const counts={
    all:rows.length,
    pending:rows.filter(r=>r.status==="pending").length,
    matched:rows.filter(r=>r.status==="confirmed").length,
    flagged:rows.filter(r=>r.status==="rejected").length,
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Finance operations</p><h1 className="mt-1 text-2xl font-bold text-[#0B132B] sm:text-3xl">Bank transfers</h1><p className="mt-2 text-sm text-slate-500">Review customer receipts and reconcile transfers against shipment requests.</p></div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-right"><p className="text-[10px] uppercase tracking-wider text-slate-500">Awaiting review</p><p className="mt-1 text-xl font-bold tabular-nums text-amber-700">{counts.pending}</p></div>
      </header>

      <section className="workspace-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1">
            {([["all","All"],["pending","Pending review"],["matched","Matched"],["flagged","Flagged"]] as const).map(([value,label])=><button key={value} type="button" onClick={()=>setFilter(value)} className={filter===value?"rounded-lg bg-[#0B132B] px-3 py-2 text-xs font-semibold text-white":"rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"}>{label}<span className={filter===value?"ml-2 text-amber-300":"ml-2 text-slate-400"}>{counts[value]}</span></button>)}
          </div>
          <label className="relative block w-full lg:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search transfer ref, RFQ or AWB" className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-500"/></label>
        </div>
        <div className="overflow-x-auto">
          <table className="workspace-table w-full min-w-[900px] text-sm">
            <thead><tr><th>Transfer reference</th><th>Shipment</th><th>Amount</th><th>Receipt</th><th>Submitted</th><th>Status</th><th className="text-right">Review</th></tr></thead>
            <tbody>
              {filtered.map((row)=>(
                <tr key={row.id}>
                  <td><p className="font-mono text-xs font-semibold text-slate-800">{row.reference ?? `BT-${row.id.slice(0,8).toUpperCase()}`}</p><p className="mt-1 text-[10px] text-slate-400">{row.payment_purpose==="weight_adjustment"?"Cargo adjustment":"Initial payment"}</p></td>
                  <td><p className="font-semibold text-slate-800">{row.origin ?? "—"} <span className="text-slate-400">→</span> {row.destination ?? "—"}</p><p className="mt-1 font-mono text-[10px] text-slate-500">{row.awb ?? `RFQ-${row.rfq_id.slice(0,8).toUpperCase()}`}</p></td>
                  <td className="font-mono text-xs font-semibold tabular-nums">{money(Number(row.amount_kobo))}</td>
                  <td>{row.url?<button type="button" onClick={()=>setPreview(row)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:border-amber-400"><FileImage size={14}/> View receipt</button>:<span className="text-xs text-red-700">Missing receipt</span>}</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{new Date(row.created_at).toLocaleString("en-NG")}</td>
                  <td><span className={row.status==="confirmed"?"rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800":row.status==="rejected"?"rounded-full bg-red-50 px-2.5 py-1 text-[10px] font-semibold text-red-700":"rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800"}>{statusLabel(row.status)}</span></td>
                  <td><div className="flex justify-end gap-2">
                    {row.status==="pending"?<>
                      <form action={review}><input type="hidden" name="id" value={row.id}/><button name="decision" value="confirm" disabled={!row.receipt_path} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">Approve</button></form>
                      <form action={review}><input type="hidden" name="id" value={row.id}/><button name="decision" value="reject" className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">Reject</button></form>
                    </>:<span className="text-xs text-slate-400">Reviewed</span>}
                  </div></td>
                </tr>
              ))}
              {!filtered.length&&<tr><td colSpan={7} className="py-12 text-center text-sm text-slate-500">No transfers match this view.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="workspace-card p-4 sm:p-5"><div className="flex items-start gap-3"><Clock3 className="mt-0.5 text-amber-700" size={17}/><div><h2 className="text-sm font-semibold">Cargo adjustment refunds</h2><p className="mt-1 text-xs leading-5 text-slate-500">Refunds arising from physical cargo verification are handled separately below. The AWB is issued only after the refund is confirmed as complete.</p></div></div></section>

      {preview&&preview.url&&<div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
        <section role="dialog" aria-modal="true" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><div><h2 className="text-sm font-semibold text-[#0B132B]">Transfer receipt</h2><p className="mt-1 font-mono text-[10px] text-slate-500">{preview.reference ?? preview.id}</p></div><div className="flex items-center gap-2"><a href={preview.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"><ExternalLink size={13}/> Open</a><button type="button" aria-label="Close receipt preview" onClick={()=>setPreview(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18}/></button></div></header>
          <div className="min-h-[55vh] flex-1 bg-slate-100 p-2"><iframe title="Customer transfer receipt" src={preview.url} className="h-[75vh] w-full rounded-lg bg-white"/></div>
          <footer className="border-t border-slate-200 px-4 py-3 text-right text-xs text-slate-500">{money(Number(preview.amount_kobo))} · {preview.origin} → {preview.destination}</footer>
        </section>
      </div>}
    </div>
  );
}
