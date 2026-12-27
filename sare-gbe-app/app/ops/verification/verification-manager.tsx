"use client";

import Link from "next/link";
import { useState,useTransition,type FormEvent } from "react";
import { AlertTriangle,CheckCircle2,ClipboardCheck,Scale } from "lucide-react";
import { assignCarrier,recordAdjustmentInvoiceTransfer,settleAdjustmentInvoice,verifyCargo } from "./actions";

type Invoice={id:string;invoice_number:string;amount_ngn:number;status:"pending"|"paid"|"void";bank_transfers?:{id:string;status:string;transfer_ref:string}[]};
type Shipment={id:string;awb:string;origin_iata:string|null;destination_iata:string|null;carrier_id:string|null;declared_weight_kg:number|null;declared_length_cm:number|null;declared_width_cm:number|null;declared_height_cm:number|null;declared_chargeable_weight_kg:number|null;verified_weight_kg:number|null;verified_length_cm:number|null;verified_width_cm:number|null;verified_height_cm:number|null;verified_chargeable_weight_kg:number|null;cargo_status:string;payment_status:string;adjustment_amount_ngn:number;shipment_adjustment_invoices:Invoice[];carriers:{name:string;code:string}|null};
type CarrierOption={id:string;name:string;code:string};
type Props={shipments:Shipment[];carriers:CarrierOption[];originReceiptShipmentIds:string[];canSettle:boolean;canVerify:boolean;loadError?:string};
const money=(n:number)=>"₦"+n.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const control="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";

export default function CargoVerificationManager({shipments,carriers,originReceiptShipmentIds,canSettle,canVerify,loadError}:Props){
  const firstShipment=shipments[0];
  const [selectedId,setSelectedId]=useState(firstShipment?.id??"");
  const [values,setValues]=useState({
    weight:String(firstShipment?.verified_weight_kg??firstShipment?.declared_weight_kg??""),
    length:String(firstShipment?.verified_length_cm??firstShipment?.declared_length_cm??0),
    width:String(firstShipment?.verified_width_cm??firstShipment?.declared_width_cm??0),
    height:String(firstShipment?.verified_height_cm??firstShipment?.declared_height_cm??0),
  });
  const [busy,start]=useTransition();const [notice,setNotice]=useState("");
  const [carrierChoice,setCarrierChoice]=useState("");
  const selected=shipments.find(s=>s.id===selectedId)??shipments[0];
  function selectShipment(shipment:Shipment){
    setSelectedId(shipment.id);
    setValues({
      weight:String(shipment.verified_weight_kg??shipment.declared_weight_kg??""),
      length:String(shipment.verified_length_cm??shipment.declared_length_cm??0),
      width:String(shipment.verified_width_cm??shipment.declared_width_cm??0),
      height:String(shipment.verified_height_cm??shipment.declared_height_cm??0),
    });
  }
  function notify(s:string){setNotice(s);window.setTimeout(()=>setNotice(""),5000);}
  function assignSelectedCarrier(){if(!selected||!carrierChoice)return;start(async()=>{const result=await assignCarrier(selected.id,carrierChoice);if(result.error){notify(result.error);return;}notify("Carrier assigned. Terminal verification is now available.");window.location.reload();});}
  function verify(){if(!selected)return;start(async()=>{const result=await verifyCargo({shipment_id:selected.id,verified_weight_kg:Number(values.weight),length_cm:Number(values.length),width_cm:Number(values.width),height_cm:Number(values.height)});if(result.error){notify(result.error);return;}notify(Boolean(result.result?.chargeable_discrepancy)?"Chargeable weight discrepancy found. Adjustment invoice created.":"Cargo verified successfully.");window.location.reload();});}
  function settle(invoiceId:string){start(async()=>{const result=await settleAdjustmentInvoice(invoiceId);if(result.error){notify(result.error);return;}notify("Zero-value adjustment closed. Cargo is cleared for dispatch.");window.location.reload();});}
  function submitAdjustmentPayment(event:FormEvent<HTMLFormElement>,invoiceId:string,amount:number){
    event.preventDefault();
    const formData=new FormData(event.currentTarget);
    formData.set("invoice_id",invoiceId);
    formData.set("amount_ngn",String(amount));
    start(async()=>{
      const result=await recordAdjustmentInvoiceTransfer(formData);
      if(result.error){notify(result.error);return;}
      notify("Receipt submitted. The transfer is now awaiting finance review.");
      window.location.reload();
    });
  }
  const hasOriginReceipt=selected?originReceiptShipmentIds.includes(selected.id):false;
  const pendingInvoice=selected?.shipment_adjustment_invoices?.find(i=>i.status==="pending");
  const openAdjustmentTransfer=pendingInvoice?.bank_transfers?.find(t=>t.status==="pending_review"||t.status==="flagged");
  const chargeableDelta=selected?.verified_chargeable_weight_kg&&selected.declared_chargeable_weight_kg?Number(selected.verified_chargeable_weight_kg)-Number(selected.declared_chargeable_weight_kg):0;
  return <div className="space-y-6">
    <div><p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">Terminal intake</p><h1 className="mt-2 text-2xl font-bold tracking-tight">Cargo verification</h1><p className="mt-1 text-sm text-slate-500">Record actual scale weight and dimensions before cargo can enter dispatch.</p></div>
    {loadError&&<p className="rounded-lg bg-red-50 p-3 text-sm text-amber-800">{loadError}</p>}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.65fr)]">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-100 p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-bold">Awaiting terminal check-in</h2><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700">{shipments.length} items</span></div></div><div className="max-h-[680px] divide-y divide-slate-100 overflow-y-auto">{shipments.map(s=><button key={s.id} onClick={()=>selectShipment(s)} className={"w-full px-4 py-4 text-left transition "+(selected?.id===s.id?"bg-amber-50/70 ring-1 ring-inset ring-amber-200":"hover:bg-slate-50")}><div className="flex items-center justify-between gap-2"><span className="font-mono text-xs font-bold text-slate-900">{s.awb}</span><span className={"rounded-full px-2 py-1 text-[9px] font-semibold "+(s.cargo_status==="held"?"bg-red-50 text-red-700":"bg-amber-50 text-amber-700")}>{s.cargo_status==="held"?"Held":"Needs check"}</span></div><p className="mt-2 font-mono text-[11px] text-slate-500">{s.origin_iata??"—"} → {s.destination_iata??"—"}</p><div className="mt-2 flex justify-between text-[11px] text-slate-500"><span>Declared weight</span><span className="font-mono text-slate-700">{s.declared_weight_kg??"—"} kg</span></div>{s.payment_status!=="paid"&&<p className="mt-2 text-[10px] font-semibold text-orange-700">Payment not cleared</p>}</button>)}{!shipments.length&&<div className="p-10 text-center text-sm text-slate-400"><CheckCircle2 size={24} className="mx-auto mb-2 text-emerald-500"/>No cargo awaiting verification.</div>}</div></section>
      {selected?<section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Shipment inspector</p><h2 className="mt-1 font-mono text-lg font-bold">{selected.awb}</h2><p className="mt-1 text-xs text-slate-500">{selected.origin_iata} → {selected.destination_iata} · {selected.carriers?.name??"Carrier not assigned"}</p></div><span className={"rounded-full px-3 py-1.5 text-[10px] font-semibold "+(selected.payment_status==="paid"?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}>Payment {selected.payment_status}</span></div>
        <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-slate-200 p-4"><p className="text-xs font-semibold text-slate-500">Declared cargo</p><p className="mt-3 text-2xl font-mono font-semibold">{Number(selected.declared_weight_kg??0).toFixed(2)} <span className="text-xs font-normal text-slate-400">kg actual</span></p><p className="mt-2 text-xs text-slate-500">{selected.declared_length_cm??0} × {selected.declared_width_cm??0} × {selected.declared_height_cm??0} cm</p><p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">Declared chargeable <b className="float-right font-mono text-slate-800">{selected.declared_chargeable_weight_kg??"—"} kg</b></p></div><div className="rounded-lg border border-slate-200 p-4"><p className="text-xs font-semibold text-slate-500">Last verified cargo</p><p className="mt-3 text-2xl font-mono font-semibold">{Number(selected.verified_weight_kg??0).toFixed(2)} <span className="text-xs font-normal text-slate-400">kg actual</span></p><p className="mt-2 text-xs text-slate-500">{selected.verified_length_cm??0} × {selected.verified_width_cm??0} × {selected.verified_height_cm??0} cm</p><p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">Verified chargeable <b className="float-right font-mono text-slate-800">{selected.verified_chargeable_weight_kg??"—"} kg</b></p></div></div>
        {!selected.carrier_id&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><h3 className="text-sm font-bold">Assign an eligible carrier</h3><p className="mt-1 text-xs text-slate-500">This shipment has no carrier tariff yet. Select a carrier with an active rate card for this route before weighing.</p><div className="mt-3 flex flex-wrap gap-2"><select className={control+" min-w-0 flex-1"} value={carrierChoice} onChange={e=>setCarrierChoice(e.target.value)}><option value="">Select carrier</option>{carriers.map(c=><option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}</select><button onClick={assignSelectedCarrier} disabled={busy||!carrierChoice||!canVerify} className="rounded-lg bg-[#0B132B] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Assigning...":"Assign carrier"}</button></div></div>}
        <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-4"><div className="flex items-center gap-2"><Scale size={17} className="text-amber-700"/><h3 className="text-sm font-bold">Terminal scale & dimension verification</h3></div><p className="mt-1 text-xs text-slate-500">Enter the physical measurements captured at the terminal scale.</p>{!hasOriginReceipt&&<div className="mt-3 rounded-lg border border-amber-200 bg-white p-3"><p className="text-xs font-semibold text-amber-900">Origin receipt must be recorded first.</p><p className="mt-1 text-[11px] text-slate-600">Record who released the package and which Sáré-gbé staff member accepted it. Verification is blocked until that custody event is saved.</p><Link href={"/ops/shipments?awb="+encodeURIComponent(selected.awb)} className="mt-3 inline-flex rounded-lg bg-[#0B132B] px-3 py-2 text-xs font-semibold text-white">Record origin receipt</Link></div>}<div className="mt-4 grid gap-3 sm:grid-cols-4"><label className="text-xs font-semibold text-slate-600">Actual kg<input type="number" min="0.1" step="0.01" className={control} value={values.weight} onChange={e=>setValues({...values,weight:e.target.value})}/></label>{(["length","width","height"] as const).map((k,i)=><label key={k} className="text-xs font-semibold text-slate-600">{["Length","Width","Height"][i]} cm<input type="number" min="0" step="0.1" className={control} value={values[k]} onChange={e=>setValues({...values,[k]:e.target.value})}/></label>)}</div><button onClick={verify} disabled={busy||!selected.carrier_id||!canVerify||!hasOriginReceipt} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] hover:bg-amber-600 disabled:opacity-50">{busy?"Processing...":<><ClipboardCheck size={15}/> Save verification</>}</button>{!canVerify&&<p className="mt-2 text-[11px] text-slate-500">Verification entries can only be saved by operations staff. Finance can settle outstanding adjustment invoices here.</p>}</div>
        {pendingInvoice&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900"><AlertTriangle size={17}/> Adjustment invoice outstanding</div>
          <p className="mt-2 text-xs text-amber-800">Chargeable weight increased by {Math.max(0,chargeableDelta).toFixed(2)} kg. An additional {money(Number(pendingInvoice.amount_ngn))} is required before dispatch.</p>
          <div className="mt-3"><p className="font-mono text-xs font-semibold text-amber-900">{pendingInvoice.invoice_number}</p><p className="mt-1 font-mono text-lg font-bold text-amber-950">{money(Number(pendingInvoice.amount_ngn))}</p></div>
          {canSettle&&Number(pendingInvoice.amount_ngn)>0&&!openAdjustmentTransfer&&<form onSubmit={e=>submitAdjustmentPayment(e,pendingInvoice.id,Number(pendingInvoice.amount_ngn))} className="mt-4 space-y-3 rounded-lg border border-amber-200 bg-white p-3">
            <p className="text-xs font-semibold text-slate-700">Submit adjustment payment evidence</p>
            <label className="block text-xs font-semibold text-slate-600">Bank transfer reference<input required name="transfer_ref" maxLength={80} className={control} placeholder="BANK-REF-001"/></label>
            <input type="hidden" name="amount_ngn" value={pendingInvoice.amount_ngn}/>
            <label className="block text-xs font-semibold text-slate-600">Receipt evidence<input required name="receipt" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="mt-2 block w-full rounded-lg border border-slate-200 p-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold"/></label>
            <p className="text-[10px] text-slate-500">PDF, JPG or PNG, maximum 8 MB. The amount must match the invoice. Cargo is released only after the transfer is approved in Bank Transfers.</p>
            <button disabled={busy} className="w-full rounded-lg bg-[#0B132B] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?"Submitting receipt...":"Submit receipt for finance review"}</button>
          </form>}
          {openAdjustmentTransfer&&<p className="mt-3 rounded-lg bg-white p-3 text-xs text-amber-800">Receipt {openAdjustmentTransfer.transfer_ref} has been submitted and is awaiting finance review in Bank Transfers.</p>}
          {canSettle&&Number(pendingInvoice.amount_ngn)===0&&<button disabled={busy} onClick={()=>settle(pendingInvoice.id)} className="mt-4 rounded-lg bg-[#0B132B] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Close zero-value adjustment</button>}
          {!canSettle&&<p className="mt-3 text-[11px] text-amber-800">Finance must record and approve the adjustment payment before this shipment can be dispatched.</p>}
        </div>}
        {selected.cargo_status==="held"&&!pendingInvoice&&<div className="rounded-lg bg-orange-50 p-3 text-xs text-orange-800">Cargo is held. Contact finance to confirm the outstanding adjustment status.</div>}
        {selected.cargo_status==="verified"&&<div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs font-semibold text-emerald-800"><CheckCircle2 size={15}/> Cargo verification complete. Payment clearance is still required before manifest assignment.</div>}
      </section>:<div className="grid min-h-72 place-items-center rounded-xl border border-dashed border-slate-300 bg-white text-sm text-slate-400">Select a shipment to inspect.</div>}
    </div>
    {notice&&<div role="status" className="fixed bottom-5 right-5 z-[60] rounded-xl bg-[#0B132B] px-4 py-3 text-sm text-white shadow-xl">{notice}</div>}
  </div>;
}
