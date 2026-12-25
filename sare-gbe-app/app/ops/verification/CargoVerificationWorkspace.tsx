"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Scale, AlertTriangle, Search, Package, ArrowRight } from "lucide-react";
import { calculateAirFreightQuote, calculateAirFreightWeights, findWeightBracket } from "@/lib/air-freight-pricing-core.mjs";
import type { AirFreightItem, AirFreightSurcharge, AirFreightWeightBracket } from "@/lib/air-freight-pricing-core.mjs";
import { verifyCargoWeight } from "./actions";

type CargoItem={pcs:number;l:number;w:number;h:number;kg:number};
type Payment={method:string;status:string};
type RFQ={
  id:string;origin:string;destination:string;contact_email:string;contact_phone:string;
  chargeable_kg:number|string;estimated_actual_kg:number|string;estimated_volumetric_kg:number|string;
  details:{items?:CargoItem[];value?:number|null};
  pricing_snapshot?: PricingSnapshot|null;
  payments:Payment[]|Payment[]|null;created_at?:string;
};
type PricingSnapshot = {
  volumetricDivisor:number;
  carrierWeightRules:{minimumBillableKg:number;roundingIncrementKg:number};
  weightBrackets:Array<{
    id:string;name?:string;active:boolean;minimum_kg:number;maximum_kg:number|null;
    pricing_model:"fixed"|"base_plus_per_kg"|"per_kg";
    fixed_fee_ngn?:number|null;base_fee_ngn?:number|null;rate_per_kg_ngn?:number|null;
  }>;
  surcharges:Array<{
    code:string;label:string;calculationMethod:"fixed"|"per_kg"|"percentage";
    amount:number;optional:boolean;vatApplicable:boolean;
  }>;
  selectedServices:string[];
  rateCard?:{vatRatePercent?:number};
  totalNaira:number;
};
const field="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const moneyPreview=(value:number)=>"₦"+value.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const fmt=(n:number|string)=>Number(n??0).toFixed(2);

export default function CargoVerificationWorkspace({ rows }: {rows:RFQ[]}) {
  const [selectedId,setSelectedId]=useState(rows[0]?.id??"");
  const [search,setSearch]=useState("");
  const [measurements,setMeasurements]=useState<Record<string,string>>({});
  const filtered=useMemo(()=>rows.filter(row=>[row.origin,row.destination,row.id,row.contact_email].join(" ").toLowerCase().includes(search.toLowerCase())),[rows,search]);
  const selected=filtered.find(row=>row.id===selectedId)??filtered[0]??null;
  const items=selected&&Array.isArray(selected.details?.items)?selected.details.items:[];
  const payments=selected?(Array.isArray(selected.payments)?selected.payments:[]):[];
  const confirmed=payments.some(payment=>payment.status==="confirmed");
  const measurementValue=(rfqId:string,index:number,key:keyof CargoItem,initial:number)=>measurements[rfqId+":"+index+":"+key]??String(initial);
  const liveItems:AirFreightItem[]=selected?items.map((item,index)=>({
    pcs:Number(measurementValue(selected.id,index,"pcs",item.pcs)),
    l:Number(measurementValue(selected.id,index,"l",item.l)),
    w:Number(measurementValue(selected.id,index,"w",item.w)),
    h:Number(measurementValue(selected.id,index,"h",item.h)),
    kg:Number(measurementValue(selected.id,index,"kg",item.kg)),
  })):[];
  let preview:{weights:{gross:number;volumetric:number;chargeable:number};total:number;delta:number;bracketName:string}|null=null;
  let previewError:string|null=null;
  const snapshot=selected?.pricing_snapshot??null;
  if(selected&&snapshot){
    try{
      const weights=calculateAirFreightWeights(liveItems,{
        volumetric_divisor:Number(snapshot.volumetricDivisor),
        minimum_billable_kg:Number(snapshot.carrierWeightRules.minimumBillableKg),
        rounding_increment_kg:Number(snapshot.carrierWeightRules.roundingIncrementKg),
      });
      const brackets:AirFreightWeightBracket[]=snapshot.weightBrackets.map(row=>({
        ...row,
        minimum_kg:Number(row.minimum_kg),
        maximum_kg:row.maximum_kg==null?null:Number(row.maximum_kg),
        fixed_fee_ngn:row.fixed_fee_ngn==null?null:Number(row.fixed_fee_ngn),
        base_fee_ngn:row.base_fee_ngn==null?null:Number(row.base_fee_ngn),
        rate_per_kg_ngn:row.rate_per_kg_ngn==null?null:Number(row.rate_per_kg_ngn),
      }));
      const bracket=findWeightBracket(brackets,weights.chargeable);
      if(!bracket) throw new Error("No saved weight bracket covers this verified chargeable weight.");
      const surcharges:AirFreightSurcharge[]=snapshot.surcharges.map(row=>({
        code:row.code,
        label:row.label,
        calculation_method:row.calculationMethod,
        amount:Number(row.amount),
        optional:Boolean(row.optional),
        vat_applicable:Boolean(row.vatApplicable),
        active:true,
      }));
      const pricing=calculateAirFreightQuote({
        chargeableKg:weights.chargeable,
        bracket,
        surcharges,
        selectedServices:snapshot.selectedServices,
        declaredValue:Number(selected.details?.value??0),
        vatRatePercent:Number(snapshot.rateCard?.vatRatePercent??7.5),
      });
      preview={weights,total:pricing.total,delta:pricing.total-Number(snapshot.totalNaira),bracketName:bracket.name??"Weight tier"};
    }catch(error){
      previewError=error instanceof Error?error.message:"Enter valid cargo measurements to calculate the final amount.";
    }
  }

  return (
    <div className="space-y-6">
      <header><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Airport terminal intake</p><h1 className="mt-1 text-2xl font-bold text-[#0B132B] sm:text-3xl">Cargo verification</h1><p className="mt-2 max-w-3xl text-sm text-slate-500">Compare the customer&apos;s declaration with scale and dimensional measurements before cargo is released for dispatch.</p></header>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(320px,0.82fr)_minmax(0,1.6fr)]">
        <aside className="workspace-card overflow-hidden">
          <div className="border-b border-slate-200 p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Awaiting terminal check</h2><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{rows.length} pending</span></div><label className="relative mt-3 block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search airport, reference or email" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-amber-500"/></label></div>
          <div className="max-h-[680px] overflow-y-auto">
            {filtered.map(row=><button key={row.id} type="button" onClick={()=>setSelectedId(row.id)} className={selected?.id===row.id?"block w-full border-l-[3px] border-amber-500 bg-amber-50/70 p-4 text-left":"block w-full border-b border-slate-100 p-4 text-left transition hover:bg-slate-50"}>
              <div className="flex items-start justify-between gap-2"><p className="font-semibold text-slate-900">{row.origin} <span className="text-slate-400">→</span> {row.destination}</p><ArrowRight size={14} className="mt-1 shrink-0 text-slate-400"/></div>
              <p className="mt-1 font-mono text-[10px] text-slate-500">SG-RFQ-{row.id.slice(0,8).toUpperCase()}</p>
              <div className="mt-3 flex items-center justify-between"><span className="text-[11px] text-slate-500">{row.details?.items?.length??0} cargo line(s)</span><span className="font-mono text-xs font-semibold">{fmt(row.chargeable_kg)} kg</span></div>
            </button>)}
            {!filtered.length&&<div className="p-8 text-center text-sm text-slate-500">No shipments match this search.</div>}
          </div>
        </aside>

        {selected ? <main className="workspace-card space-y-5 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">Selected shipment</p><h2 className="mt-1 text-xl font-bold text-[#0B132B]">{selected.origin} → {selected.destination}</h2><p className="mt-1 font-mono text-[10px] text-slate-500">SG-RFQ-{selected.id.slice(0,8).toUpperCase()}</p><p className="mt-2 text-xs text-slate-500">{selected.contact_email} · {selected.contact_phone}</p></div>
            <span className={confirmed?"rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800":"rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"}>{confirmed?"Initial payment confirmed":"Awaiting payment confirmation"}</span>
          </div>

          <section><h3 className="mb-2 text-sm font-semibold text-slate-800">Declared shipment measurements</h3><div className="grid grid-cols-3 gap-2">
            {[["Actual weight",selected.estimated_actual_kg,"kg"],["Volumetric weight",selected.estimated_volumetric_kg,"kg"],["Chargeable weight",selected.chargeable_kg,"kg"]].map(([label,value,unit])=><div key={String(label)} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">{String(label)}</p><p className="mt-1 font-mono text-lg font-semibold text-[#0B132B]">{fmt(value as number|string)} <span className="text-[10px] font-normal text-slate-400">{String(unit)}</span></p></div>)}
          </div></section>

          {preview&&<section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">Live verification estimate</p><h3 className="mt-1 text-lg font-bold text-[#0B132B]">{moneyPreview(preview.total)}</h3><p className="mt-1 text-[11px] text-slate-500">Saved original tariff · {preview.bracketName} band</p></div>
              <div className={preview.delta>0?"rounded-lg bg-amber-100 px-3 py-2 text-right":preview.delta<0?"rounded-lg bg-blue-50 px-3 py-2 text-right":"rounded-lg bg-emerald-50 px-3 py-2 text-right"}>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">{preview.delta>0?"Additional payment":preview.delta<0?"Refund due":"No price adjustment"}</p>
                <p className="mt-1 font-mono text-sm font-bold">{preview.delta>0?"+":preview.delta<0?"−":""}{moneyPreview(Math.abs(preview.delta))}</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Verified actual</p><p className="mt-1 font-mono text-sm font-semibold">{preview.weights.gross.toFixed(2)} kg</p></div>
              <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Verified volumetric</p><p className="mt-1 font-mono text-sm font-semibold">{preview.weights.volumetric.toFixed(2)} kg</p></div>
              <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Chargeable</p><p className="mt-1 font-mono text-sm font-semibold">{preview.weights.chargeable.toFixed(2)} kg</p></div>
            </div>
            {preview.weights.chargeable>Number(selected.chargeable_kg)&&<p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">Chargeable weight increased by {(preview.weights.chargeable-Number(selected.chargeable_kg)).toFixed(2)} kg. The server will create the required adjustment when measurements are saved.</p>}
            <p className="mt-3 text-[10px] leading-4 text-slate-500">This is a preview. The server recalculates the final amount, records the adjustment and blocks dispatch until any balance or refund is settled.</p>
          </section>}
          {previewError&&<p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{previewError}</p>}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3"><div className="flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 text-amber-700"/><div><p className="text-xs font-semibold text-amber-900">Terminal verification changes the final billable amount</p><p className="mt-1 text-[11px] leading-5 text-amber-800">Measure every package. A higher final amount creates a balance due. A lower amount requires the excess to be refunded before AWB issue.</p></div></div></div>

          {items.length===0?<div className="rounded-lg bg-red-50 p-4 text-sm text-red-800">No declared cargo items were found for this request. Check the saved request details before proceeding.</div>:<form action={verifyCargoWeight} className="space-y-4">
            <input type="hidden" name="id" value={selected.id}/>
            {items.map((item,index)=><section key={index} className="rounded-xl border border-slate-200 p-4">
              <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2"><Package size={15} className="text-amber-700"/><h3 className="text-sm font-semibold">Cargo item {index+1}</h3></div><span className="text-[10px] text-slate-400">Declared: {item.pcs} piece(s)</span></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {([["pcs","Pieces",item.pcs,1],["l","Length (cm)",item.l,0.01],["w","Width (cm)",item.w,0.01],["h","Height (cm)",item.h,0.01],["kg","Scale weight (kg)",item.kg,0.01]] as const).map(([key,label,value,min])=><label key={key} className="text-[11px] font-medium text-slate-600">{label}<input name={`verified_${index}_${key}`} type="number" min={min} max={key==="pcs"?1000:10000} step={key==="pcs"?1:"any"} value={measurementValue(selected.id,index,key,value)} onChange={event=>setMeasurements(current=>({...current,[selected.id+":"+index+":"+key]:event.target.value}))} required className={field}/></label>)}
              </div>
            </section>)}
            <button disabled={!confirmed} className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 p-3 text-sm font-semibold text-[#0B132B] transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"><Scale size={16}/> Save measurements and calculate final charge</button>
            {!confirmed&&<p className="text-center text-[11px] text-red-700">Cargo verification is locked until the initial customer payment is confirmed.</p>}
          </form>}
        </main>:<div className="workspace-card flex min-h-96 items-center justify-center p-8 text-center text-sm text-slate-500"><CheckCircle2 className="mb-2 text-emerald-600" size={22}/>No cargo is waiting for verification.</div>}
      </div>
    </div>
  );
}
