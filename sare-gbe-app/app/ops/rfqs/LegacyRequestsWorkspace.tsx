"use client";

import { useMemo, useState } from "react";
import { Search, X, FileText, Plane, Clock3 } from "lucide-react";
import { sendQuote } from "./actions";

type QuoteRecord = { total_kobo: number; valid_until: string };
type ShipmentRecord = { awb: string };
type RequestRow = {
  id: string;
  origin: string;
  destination: string;
  chargeable_kg: number | string;
  contact_email: string;
  contact_phone: string;
  details: Record<string, unknown>;
  status: string;
  created_at: string;
  quotes?: QuoteRecord | QuoteRecord[] | null;
  shipments?: ShipmentRecord | ShipmentRecord[] | null;
};

const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const primary = "rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] transition hover:bg-amber-400";
const secondary = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-amber-400";
const money = (kobo:number) => "₦" + (kobo/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const requestLabel = (status:string) => status === "RFQ_SUBMITTED" ? "Needs quote" : status === "QUOTED" ? "Quoted" : status.replaceAll("_"," ").toLowerCase();

function one<T>(value:T | T[] | null | undefined):T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export default function LegacyRequestsWorkspace({ rows }: { rows: RequestRow[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<RequestRow | null>(null);

  const filtered = useMemo(() => rows.filter((row) => {
    const matchesFilter = filter === "all"
      || (filter === "needs_quote" && row.status === "RFQ_SUBMITTED")
      || (filter === "quoted" && row.status === "QUOTED")
      || (filter === "booked" && ["QUOTE_ACCEPTED","PAYMENT_VERIFYING","PAID_AND_BOOKED","RECEIVED_TERMINAL","SCREENED_MANIFESTED","DEPARTED_ORIGIN","ARRIVED_DESTINATION","OUT_FOR_DELIVERY","DELIVERED"].includes(row.status));
    const haystack = [row.origin,row.destination,row.contact_email,row.contact_phone,row.id].join(" ").toLowerCase();
    return matchesFilter && haystack.includes(search.toLowerCase());
  }), [rows, filter, search]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Pre-tariff requests</p><h1 className="mt-1 text-2xl font-bold text-[#0B132B] sm:text-3xl">Legacy requests</h1><p className="mt-2 text-sm text-slate-500">Handle older manual quotation requests. New customer bookings use the active tariff automatically.</p></div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-right"><p className="text-[10px] uppercase tracking-wider text-slate-500">Total requests</p><p className="mt-1 text-xl font-bold tabular-nums text-[#0B132B]">{rows.length}</p></div>
      </header>

      <section className="workspace-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1">
            {[
              ["all","All requests"],["needs_quote","Needs quote"],["quoted","Quoted"],["booked","Booked / AWB"],
            ].map(([value,label]) => <button key={value} type="button" onClick={() => setFilter(value)} className={filter === value ? "rounded-lg bg-[#0B132B] px-3 py-2 text-xs font-semibold text-white" : "rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"}>{label}</button>)}
          </div>
          <label className="relative block w-full sm:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search route, reference or contact" className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-500"/></label>
        </div>
        <div className="overflow-x-auto">
          <table className="workspace-table w-full min-w-[850px] text-sm">
            <thead><tr><th>Request reference</th><th>Route</th><th>Customer</th><th>Chargeable</th><th>Quote / AWB</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {filtered.map((row) => {
                const quote = one(row.quotes);
                const shipment = one(row.shipments);
                return <tr key={row.id}>
                  <td><p className="font-mono text-xs font-semibold text-slate-800">SG-RFQ-{row.id.slice(0,8).toUpperCase()}</p><p className="mt-1 text-[10px] text-slate-400">{new Date(row.created_at).toLocaleDateString("en-NG")}</p></td>
                  <td><p className="font-semibold">{row.origin} <span className="text-slate-400">→</span> {row.destination}</p></td>
                  <td><p className="max-w-48 truncate text-xs">{row.contact_email}</p><p className="mt-1 text-[10px] text-slate-400">{row.contact_phone}</p></td>
                  <td className="font-mono text-xs">{Number(row.chargeable_kg).toFixed(2)} kg</td>
                  <td>{shipment?.awb ? <span className="font-mono text-xs font-semibold text-emerald-800">{shipment.awb}</span> : quote ? <span className="font-mono text-xs">{money(Number(quote.total_kobo))}</span> : <span className="text-xs text-slate-400">Not quoted</span>}</td>
                  <td><span className={row.status === "RFQ_SUBMITTED" ? "rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800" : shipment?.awb ? "rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800" : "rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700"}>{shipment?.awb ? "Converted to AWB" : requestLabel(row.status)}</span></td>
                  <td className="text-right"><button type="button" onClick={()=>setSelected(row)} className={secondary}>{row.status === "RFQ_SUBMITTED" ? "Add quote" : shipment?.awb ? "View AWB" : "View request"}</button></td>
                </tr>;
              })}
              {!filtered.length && <tr><td colSpan={7} className="py-10 text-center text-sm text-slate-500">No requests match this filter.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {selected && <div className="fixed inset-0 z-[80]">
        <button type="button" aria-label="Close request drawer" onClick={()=>setSelected(null)} className="absolute inset-0 bg-slate-950/40"/>
        <aside role="dialog" aria-modal="true" className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-white shadow-2xl">
          <header className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">Legacy request</p><h2 className="mt-1 text-lg font-bold text-[#0B132B]">{selected.origin} → {selected.destination}</h2><p className="mt-1 font-mono text-[10px] text-slate-500">SG-RFQ-{selected.id.slice(0,8).toUpperCase()}</p></div><button type="button" onClick={()=>setSelected(null)} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"><X size={17}/></button></header>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs"><div><p className="text-slate-500">Customer email</p><p className="mt-1 break-all font-medium text-slate-800">{selected.contact_email}</p></div><div><p className="text-slate-500">Phone</p><p className="mt-1 font-medium text-slate-800">{selected.contact_phone}</p></div><div><p className="text-slate-500">Chargeable weight</p><p className="mt-1 font-mono font-semibold">{Number(selected.chargeable_kg).toFixed(2)} kg</p></div><div><p className="text-slate-500">Status</p><p className="mt-1 font-semibold capitalize">{requestLabel(selected.status)}</p></div></div>
            <div className="rounded-xl border border-slate-200 p-4"><div className="flex items-center gap-2"><FileText size={16} className="text-amber-700"/><h3 className="text-sm font-semibold">Request details</h3></div><pre className="mt-3 whitespace-pre-wrap break-words text-xs leading-5 text-slate-600">{JSON.stringify(selected.details,null,2)}</pre></div>
            {selected.status === "RFQ_SUBMITTED" ? (
              <form action={sendQuote} className="space-y-3">
                <div><h3 className="text-sm font-semibold">Prepare manual quotation</h3><p className="mt-1 text-xs text-slate-500">Enter the agreed buy rate, margin and additional charges.</p></div>
                <input type="hidden" name="id" value={selected.id}/>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    ["buy","Airline buy rate per kg"],["margin","Margin per kg"],["fuel","Fuel surcharge"],["handling","Terminal handling"],["dispatch","Dispatch"],["insurance","Insurance"],["hours","Valid for (hours)"],
                  ].map(([name,label])=><label key={name} className="text-xs font-medium text-slate-600">{label}<input name={name} type="number" min="0" step="any" required defaultValue={name==="hours"?"24":undefined} className={input}/></label>)}
                </div>
                <button className={primary + " w-full"}>Send quotation to customer</button>
              </form>
            ) : (
              <div className="rounded-xl bg-blue-50 p-4 text-xs leading-5 text-blue-900"><Plane size={16} className="mb-2"/><p className="font-semibold">AWB issuance follows payment confirmation.</p><p className="mt-1">This request must pass through the existing customer acceptance, payment verification and shipment booking steps. This workspace does not bypass those controls.</p></div>
            )}
            <div className="flex items-center gap-2 text-[11px] text-slate-400"><Clock3 size={13}/> Submitted {new Date(selected.created_at).toLocaleString("en-NG")}</div>
          </div>
        </aside>
      </div>}
    </div>
  );
}
