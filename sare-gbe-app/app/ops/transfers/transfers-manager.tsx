"use client";

import { useMemo,useState,useTransition,type FormEvent } from "react";
import Image from "next/image";
import { Check,FileImage,FileText,Flag,Plus,Search,X } from "lucide-react";
import { recordShipmentTransfer,reviewTransfer } from "./actions";

type Transfer={id:string;shipment_id:string|null;adjustment_invoice_id:string|null;adjustment_invoice:{invoice_number:string}|null;transfer_ref:string;waybill_id:string|null;amount_ngn:number;receipt_path:string;receipt_url:string|null;status:"pending_review"|"matched"|"flagged"|"rejected";review_note:string|null;created_at:string;shipments:{awb:string;origin_iata:string|null;destination_iata:string|null}|null};
type EligibleShipment={id:string;awb:string;origin_iata:string|null;destination_iata:string|null;payment_status:string;quoted_amount_ngn:number|null};
type Props={transfers:Transfer[];eligibleShipments:EligibleShipment[];loadError?:string};
const money=(n:number)=>"₦"+n.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const filters=[["all","All"],["pending_review","Pending review"],["matched","Matched"],["flagged","Flagged"],["rejected","Rejected"]] as const;
const input="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";

export default function TransfersManager({transfers,eligibleShipments,loadError}:Props){
  const [filter,setFilter]=useState("all");const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<Transfer|null>(null);const [busy,start]=useTransition();
  const [note,setNote]=useState("");const [notice,setNotice]=useState("");
  const [recordOpen,setRecordOpen]=useState(false);
  const [recordDefaults,setRecordDefaults]=useState({shipment_id:eligibleShipments[0]?.id??"",transfer_ref:"",amount_ngn:""});
  const rows=useMemo(()=>transfers.filter(t=>(filter==="all"||t.status===filter)&&[t.transfer_ref,t.waybill_id,t.shipments?.awb,t.adjustment_invoice?.invoice_number].join(" ").toLowerCase().includes(search.toLowerCase())),[transfers,filter,search]);
  const statusClass=(s:string)=>s==="matched"?"bg-emerald-50 text-emerald-700":s==="flagged"?"bg-orange-50 text-orange-700":s==="rejected"?"bg-red-50 text-red-700":"bg-amber-50 text-amber-700";
  function act(t:Transfer,decision:"approve"|"reject"|"flag"){
    start(async()=>{
      const r=await reviewTransfer(t.id,decision,note);
      if(r.error){setNotice(r.error);return;}
      setSelected(null);setNote("");
      setNotice(decision==="approve"?"Transfer approved and payment updated.":decision==="flag"?"Transfer flagged for follow-up.":"Transfer rejected.");
      window.location.reload();
    });
  }
  function submitRecord(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const formData=new FormData(event.currentTarget);
    start(async()=>{
      const result=await recordShipmentTransfer(formData);
      if(result.error){setNotice(result.error);return;}
      setRecordOpen(false);setNotice("Transfer recorded and sent to review.");
      window.location.reload();
    });
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">Finance operations</p><h1 className="mt-2 text-2xl font-bold tracking-tight">Bank transfers</h1><p className="mt-1 text-sm text-slate-500">Review receipt evidence and reconcile shipment payments.</p></div>
      <div className="flex items-center gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3"><p className="text-xs text-slate-500">Awaiting review</p><p className="mt-1 font-mono text-xl font-semibold">{transfers.filter(t=>t.status==="pending_review"||t.status==="flagged").length}</p></div>
        <button disabled={!eligibleShipments.length} onClick={()=>setRecordOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-3 text-xs font-semibold text-[#0B132B] hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={15}/> Record transfer</button>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap gap-2">{filters.map(([key,label])=><button key={key} onClick={()=>setFilter(key)} className={"rounded-full px-3 py-1.5 text-xs font-semibold "+(filter===key?"bg-[#0B132B] text-white":"bg-slate-100 text-slate-600 hover:bg-slate-200")}>{label}</button>)}</div>
      <div className="relative"><Search size={14} className="absolute left-3 top-2.5 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Transfer ref or AWB" className="w-56 rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-xs outline-none focus:border-amber-500"/></div>
    </div>
    {loadError&&<p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="overflow-x-auto">
      <table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400"><tr>{["Transfer reference","Waybill / route","Amount","Submitted","Status","Receipt","Review"].map(h=><th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map(t=><tr key={t.id} className="hover:bg-slate-50/70">
          <td className="px-5 py-4"><p className="font-mono text-xs font-semibold">{t.transfer_ref}</p><p className="mt-1 text-[10px] text-slate-400">{t.id.slice(0,8)}</p></td>
          <td className="px-5 py-4"><p className="font-mono text-xs">{t.shipments?.awb??t.waybill_id??"Pending AWB"}</p><p className="mt-1 text-[10px] text-slate-400">{t.adjustment_invoice?"Adjustment invoice · "+t.adjustment_invoice.invoice_number:t.shipments?.origin_iata&&t.shipments?.destination_iata?t.shipments.origin_iata+" → "+t.shipments.destination_iata:"—"}</p></td>
          <td className="px-5 py-4 font-mono text-xs font-semibold">{money(Number(t.amount_ngn))}</td>
          <td className="px-5 py-4 text-xs text-slate-500">{new Date(t.created_at).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"})}</td>
          <td className="px-5 py-4"><span className={"rounded-full px-2.5 py-1 text-[10px] font-semibold "+statusClass(t.status)}>{t.status.replaceAll("_"," ")}</span></td>
          <td className="px-5 py-4"><button onClick={()=>setSelected(t)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"><FileText size={14}/> Preview</button></td>
          <td className="px-5 py-4">{(t.status==="pending_review"||t.status==="flagged")?<button onClick={()=>{setSelected(t);setNote(t.review_note??"");}} className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:border-amber-400">Review</button>:<span className="text-xs text-slate-400">Completed</span>}</td>
        </tr>)}{!rows.length&&<tr><td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">No transfers match these filters.</td></tr>}</tbody>
      </table>
    </div></section>

    {recordOpen&&<div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30" onMouseDown={e=>{if(e.target===e.currentTarget)setRecordOpen(false);}}>
      <div className="h-full w-full max-w-md overflow-y-auto bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Manual reconciliation</p><h2 className="mt-1 text-lg font-bold">Record shipment transfer</h2></div><button onClick={()=>setRecordOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button></div>
        <form onSubmit={submitRecord} className="space-y-4 p-5">
          <label className="block text-xs font-semibold text-slate-600">Shipment / AWB<select required name="shipment_id" className={input} value={recordDefaults.shipment_id} onChange={e=>{const chosen=eligibleShipments.find(s=>s.id===e.target.value);setRecordDefaults({...recordDefaults,shipment_id:e.target.value,amount_ngn:chosen?.quoted_amount_ngn==null?"":String(chosen.quoted_amount_ngn)});}}><option value="">Select shipment</option>{eligibleShipments.map(s=><option key={s.id} value={s.id}>{s.awb} · {s.origin_iata??"—"} → {s.destination_iata??"—"}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-600">Bank transfer reference<input required name="transfer_ref" className={input} value={recordDefaults.transfer_ref} onChange={e=>setRecordDefaults({...recordDefaults,transfer_ref:e.target.value.toUpperCase()})} placeholder="BANK-REF-001"/></label>
          <label className="block text-xs font-semibold text-slate-600">Amount received (₦)<input required min="0.01" step="0.01" type="number" name="amount_ngn" className={input} value={recordDefaults.amount_ngn} onChange={e=>setRecordDefaults({...recordDefaults,amount_ngn:e.target.value})}/></label>
          <label className="block text-xs font-semibold text-slate-600">Receipt evidence<input required name="receipt" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="mt-2 block w-full rounded-lg border border-slate-200 p-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold"/></label>
          <p className="text-[11px] leading-5 text-slate-400">PDF, JPG or PNG, maximum 8 MB. Amount must match the stored shipment quote. The shipment remains unpaid until approval.</p>
          <button disabled={busy||!eligibleShipments.length} className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B132B] disabled:opacity-50">{busy?"Recording transfer...":"Submit for finance review"}</button>
        </form>
      </div>
    </div>}

    {selected&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 p-4"><div><p className="font-mono text-xs font-semibold">{selected.transfer_ref}</p><p className="mt-1 text-sm text-slate-500">{selected.shipments?.awb??selected.waybill_id??"Waybill pending"} · {money(Number(selected.amount_ngn))}</p>{selected.adjustment_invoice&&<p className="mt-1 text-xs font-semibold text-amber-700">Settles adjustment invoice {selected.adjustment_invoice.invoice_number}. Approval releases the held cargo.</p>}</div><button onClick={()=>setSelected(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button></div>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[minmax(0,1fr)_250px]">
          <div className="min-h-72 rounded-lg bg-slate-100">{selected.receipt_url?(selected.receipt_path.toLowerCase().endsWith(".pdf")?<iframe title="Payment receipt" src={selected.receipt_url} className="h-[55vh] w-full rounded-lg"/>:<Image src={selected.receipt_url} alt="Payment receipt" width={1400} height={1000} unoptimized className="max-h-[55vh] w-full rounded-lg object-contain"/>):<div className="grid h-72 place-items-center text-sm text-slate-400"><FileImage size={26}/>Receipt preview unavailable</div>}</div>
          <div className="space-y-3"><div><p className="text-xs font-semibold text-slate-700">Transfer review</p><p className="mt-1 text-xs text-slate-500">{selected.adjustment_invoice?"Confirm the reference, amount and receipt. Approval settles the adjustment invoice and releases the cargo.":"Confirm the reference, amount and beneficiary evidence before approval."}</p></div>
            <textarea rows={4} value={note} onChange={e=>setNote(e.target.value)} placeholder="Review note (optional)" className="w-full rounded-lg border border-slate-200 p-3 text-xs outline-none focus:border-amber-500"/>
            {(selected.status==="pending_review"||selected.status==="flagged")&&<div className="space-y-2"><button disabled={busy} onClick={()=>act(selected,"approve")} className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><Check size={14}/> Approve transfer</button><button disabled={busy} onClick={()=>act(selected,"flag")} className="flex w-full items-center justify-center gap-2 rounded-lg border border-orange-200 px-3 py-2.5 text-xs font-semibold text-orange-700 disabled:opacity-50"><Flag size={14}/> Flag for review</button><button disabled={busy} onClick={()=>act(selected,"reject")} className="w-full rounded-lg border border-red-200 px-3 py-2.5 text-xs font-semibold text-red-700 disabled:opacity-50">Reject receipt</button></div>}
            <a href={selected.receipt_url??"#"} target="_blank" rel="noreferrer" className="block text-center text-xs text-blue-700 hover:underline">Open receipt in new tab</a>
          </div>
        </div>
      </div>
    </div>}
    {notice&&<div role="status" className="fixed bottom-5 right-5 z-[60] rounded-xl bg-[#0B132B] px-4 py-3 text-sm text-white shadow-xl">{notice}</div>}
  </div>;
}
