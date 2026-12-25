"use client";

import { useMemo, useState } from "react";
import { Plane, Plus, X, PackageCheck, Send } from "lucide-react";
import { assignShipmentToManifest, createFlightManifest, dispatchFlightManifest } from "./manifest-actions";
import { updateShipment } from "./actions";

type Carrier={id:string;name:string;code:string};
type ManifestItem={rfq_id:string;origin:string;destination:string;awb:string|null;verified_actual_kg:number};
type Manifest={
  id:string;flight_number:string;carrier_id:string;origin_iata:string;destination_iata:string;
  departure_at:string;ground_handler:string;payload_capacity_kg:number;status:string;items:ManifestItem[];
};
type Cargo={id:string;origin:string;destination:string;awb:string|null;verified_actual_kg:number};
type ShipmentRow={id:string;origin:string;destination:string;status:string;awb:string|null;flight_number:string|null};
const primary="rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] hover:bg-amber-400";
const secondary="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-amber-400";
const input="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const label=(s:string)=>s.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());

export default function DispatchWorkspace({manifests,carriers,unassigned,terminalQueue,movementQueue}:{manifests:Manifest[];carriers:Carrier[];unassigned:Cargo[];terminalQueue:ShipmentRow[];movementQueue:ShipmentRow[]}) {
  const [routeFilter,setRouteFilter]=useState("all");
  const [drawer,setDrawer]=useState(false);
  const [offset,setOffset]=useState(0);
  const [departure,setDeparture]=useState("");
  const routeFilters=["all",...new Set(manifests.map(m=>`${m.origin_iata} → ${m.destination_iata}`))];
  const visible=manifests.filter(m=>routeFilter==="all"||routeFilter===`${m.origin_iata} → ${m.destination_iata}`);
  const carrierMap=useMemo(()=>new Map(carriers.map(c=>[c.id,c])),[carriers]);
  const dispatchable=manifests.filter(m=>["planned","boarding"].includes(m.status)&&m.items.length>0);
  const currencyWeight=(n:number)=>`${Number(n).toLocaleString("en-NG",{maximumFractionDigits:1})} kg`;

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Airline operations</p><h1 className="mt-1 text-2xl font-bold text-[#0B132B] sm:text-3xl">Flight dispatch & manifests</h1><p className="mt-2 text-sm text-slate-500">Build route manifests, assign verified cargo and monitor payload before dispatch.</p></div><button type="button" onClick={()=>setDrawer(true)} className={primary}><Plus size={15} className="mr-1 inline"/> New flight manifest</button></header>

      <section className="grid gap-3 sm:grid-cols-3">
        {[["Scheduled flights",manifests.filter(m=>["planned","boarding"].includes(m.status)).length],["Unassigned cargo ready for dispatch",unassigned.length],["Flights dispatched",manifests.filter(m=>m.status==="dispatched").length]].map(([title,value])=><div key={String(title)} className="workspace-card p-4"><p className="text-xs text-slate-500">{title}</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B132B]">{value}</p></div>)}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold text-slate-900">Flight manifests</h2><p className="mt-1 text-xs text-slate-500">Filter by route and review the assigned AWBs.</p></div><div className="flex flex-wrap gap-1">
          {routeFilters.map(route=><button key={route} type="button" onClick={()=>setRouteFilter(route)} className={routeFilter===route?"rounded-full bg-[#0B132B] px-3 py-1.5 text-[11px] font-semibold text-white":"rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-amber-400"}>{route==="all"?"All flights":route}</button>)}
        </div></div>
        {!visible.length?<div className="workspace-card p-8 text-center text-sm text-slate-500">No flight manifests for this route. Create a manifest to begin assembling a payload.</div>:<div className="grid gap-4 xl:grid-cols-2">
          {visible.map(manifest=>{
            const carrier=carrierMap.get(manifest.carrier_id);
            const loaded=manifest.items.reduce((sum,item)=>sum+Number(item.verified_actual_kg||0),0);
            const progress=Math.min(100,loaded/Number(manifest.payload_capacity_kg)*100);
            return <article key={manifest.id} className="workspace-card space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><span className="rounded-lg bg-amber-50 p-2 text-amber-800"><Plane size={17}/></span><div><p className="font-mono text-sm font-bold text-[#0B132B]">{manifest.flight_number}</p><p className="text-[11px] text-slate-500">{carrier?.name??"Carrier"} · {carrier?.code??"—"}</p></div></div></div><span className={manifest.status==="dispatched"?"rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800":"rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800"}>{label(manifest.status)}</span></div>
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3"><div><p className="text-[10px] text-slate-500">Route</p><p className="mt-1 font-mono text-sm font-semibold">{manifest.origin_iata} → {manifest.destination_iata}</p></div><div><p className="text-[10px] text-slate-500">Departure</p><p className="mt-1 text-xs font-semibold">{new Date(manifest.departure_at).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"})}</p></div><div><p className="text-[10px] text-slate-500">Ground handler</p><p className="mt-1 text-xs font-semibold">{manifest.ground_handler}</p></div><div><p className="text-[10px] text-slate-500">AWBs in manifest</p><p className="mt-1 text-xs font-semibold">{manifest.items.length} shipments</p></div></div>
              <div><div className="mb-2 flex items-center justify-between text-xs"><span className="font-semibold text-slate-700">Payload capacity</span><span className="font-mono tabular-nums text-slate-600">{currencyWeight(loaded)} / {currencyWeight(Number(manifest.payload_capacity_kg))}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500" style={{width:`${progress}%`}}/></div><p className="mt-1 text-right text-[10px] text-slate-400">{progress.toFixed(0)}% capacity loaded</p></div>
              <div className="space-y-2"><div className="flex items-center justify-between"><h3 className="text-xs font-semibold text-slate-700">Assigned cargo</h3><span className="text-[10px] text-slate-400">{manifest.items.length} AWB(s)</span></div>{manifest.items.map(item=><div key={item.rfq_id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2"><div className="min-w-0"><p className="truncate font-mono text-xs font-semibold text-slate-800">{item.awb??`RFQ-${item.rfq_id.slice(0,8).toUpperCase()}`}</p><p className="mt-1 text-[10px] text-slate-400">{item.origin} → {item.destination}</p></div><span className="shrink-0 font-mono text-[11px] text-slate-600">{currencyWeight(Number(item.verified_actual_kg))}</span></div>)}{!manifest.items.length&&<p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">No AWBs assigned yet.</p>}</div>
              {["planned","boarding"].includes(manifest.status)&&<form action={dispatchFlightManifest} className="border-t border-slate-100 pt-3"><input type="hidden" name="manifest_id" value={manifest.id}/><button disabled={!manifest.items.length} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B132B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"><Send size={14}/> Dispatch flight</button></form>}
            </article>;
          })}
        </div>}
      </section>

      <section className="grid items-start gap-5 xl:grid-cols-[1fr_1fr]">
        <div className="workspace-card p-4 sm:p-5"><div className="mb-3 flex items-center justify-between"><div><h2 className="font-semibold">Unassigned verified cargo</h2><p className="mt-1 text-xs text-slate-500">Only terminal-received AWBs can be loaded. Cargo verification and any resulting payment adjustment must be settled when required.</p></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{unassigned.length}</span></div>
          <div className="space-y-3">{unassigned.map(item=>{
            const matches=dispatchable.filter(m=>m.origin_iata===item.origin&&m.destination_iata===item.destination);
            return <div key={item.id} className="rounded-lg border border-slate-100 p-3"><div className="flex items-start justify-between gap-2"><div><p className="font-mono text-xs font-semibold text-slate-800">{item.awb??`RFQ-${item.id.slice(0,8).toUpperCase()}`}</p><p className="mt-1 text-[11px] text-slate-500">{item.origin} → {item.destination}</p></div><span className="font-mono text-xs">{currencyWeight(item.verified_actual_kg)}</span></div>
              {matches.length>0?<form action={assignShipmentToManifest} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="rfq_id" value={item.id}/><select name="manifest_id" required className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">{matches.map(m=><option key={m.id} value={m.id}>{m.flight_number} · {new Date(m.departure_at).toLocaleString("en-NG",{dateStyle:"short",timeStyle:"short"})}</option>)}</select><button className={secondary}>Assign</button></form>:<p className="mt-3 text-[10px] text-slate-400">No scheduled flight matches this route yet.</p>}
            </div>;
          })}{!unassigned.length&&<div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800"><PackageCheck size={17} className="mb-2"/>All eligible verified shipments have been assigned.</div>}</div>
        </div>

        <div className="workspace-card p-4 sm:p-5"><div className="mb-3"><h2 className="font-semibold">Terminal intake & delivery milestones</h2><p className="mt-1 text-xs text-slate-500">Record receipt at the terminal and the later arrival or delivery stages.</p></div>
          <div className="space-y-3">
            {terminalQueue.map(row=><div key={row.id} className="rounded-lg border border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><div><p className="text-xs font-semibold">{row.origin} → {row.destination}</p><p className="mt-1 font-mono text-[10px] text-slate-400">{row.awb??"AWB pending"}</p></div><span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">Awaiting terminal receipt</span></div><form action={updateShipment} className="mt-3"><input type="hidden" name="id" value={row.id}/><input type="hidden" name="status" value="RECEIVED_TERMINAL"/><button className={secondary}>Mark received at terminal</button></form></div>)}
            {movementQueue.map(row=><form key={row.id} action={updateShipment} encType="multipart/form-data" className="rounded-lg border border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><div><p className="text-xs font-semibold">{row.origin} → {row.destination}</p><p className="mt-1 font-mono text-[10px] text-slate-400">{row.awb??"AWB pending"}</p></div><span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">{label(row.status)}</span></div><input type="hidden" name="id" value={row.id}/><div className="mt-3 grid grid-cols-2 gap-2"><select name="status" defaultValue={row.status==="DEPARTED_ORIGIN"?"ARRIVED_DESTINATION":row.status==="ARRIVED_DESTINATION"?"OUT_FOR_DELIVERY":"DELIVERED"} className={input}><option value={row.status==="DEPARTED_ORIGIN"?"ARRIVED_DESTINATION":row.status==="ARRIVED_DESTINATION"?"OUT_FOR_DELIVERY":"DELIVERED"}>{label(row.status==="DEPARTED_ORIGIN"?"ARRIVED_DESTINATION":row.status==="ARRIVED_DESTINATION"?"OUT_FOR_DELIVERY":"DELIVERED")}</option></select><input name="flight_number" defaultValue={row.flight_number??""} placeholder="Flight number" className={input}/></div>{row.status==="OUT_FOR_DELIVERY"&&<div className="mt-2 space-y-2"><input name="recipient_name" required placeholder="Recipient name" className={input}/><input name="proof" type="file" accept="application/pdf,image/jpeg,image/png" required className="w-full text-xs"/></div>}<button className={primary+" mt-3"}>Record milestone</button></form>)}
            {!terminalQueue.length&&!movementQueue.length&&<p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500">No shipments need a terminal or delivery update.</p>}
          </div>
        </div>
      </section>

      {drawer&&<div className="fixed inset-0 z-[80]"><button type="button" aria-label="Close new flight drawer" onClick={()=>setDrawer(false)} className="absolute inset-0 bg-slate-950/40"/><aside role="dialog" aria-modal="true" className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-white shadow-2xl"><header className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">Dispatch planning</p><h2 className="mt-1 text-lg font-bold text-[#0B132B]">Create flight manifest</h2></div><button type="button" onClick={()=>setDrawer(false)} className="rounded-lg border border-slate-200 p-2 text-slate-500"><X size={17}/></button></header><form action={createFlightManifest} className="flex-1 space-y-4 overflow-y-auto p-5">
        <label className="block text-xs font-medium text-slate-600">Flight number<input name="flight_number" required maxLength={40} placeholder="e.g. W3 510" className={input}/></label>
        <label className="block text-xs font-medium text-slate-600">Air carrier<select name="carrier_id" required className={input}><option value="">Choose carrier</option>{carriers.map(carrier=><option key={carrier.id} value={carrier.id}>{carrier.name} · {carrier.code}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3"><label className="block text-xs font-medium text-slate-600">Origin<select name="origin_iata" required className={input}>{["LOS","ABV","PHC","KAN","ENU","QUO","QOW","KAD"].map(h=><option key={h}>{h}</option>)}</select></label><label className="block text-xs font-medium text-slate-600">Destination<select name="destination_iata" required className={input}>{["ABV","LOS","PHC","KAN","ENU","QUO","QOW","KAD"].map(h=><option key={h}>{h}</option>)}</select></label></div>
        <label className="block text-xs font-medium text-slate-600">Departure date and time<input name="departure_at" type="datetime-local" value={departure} onChange={e=>{setDeparture(e.target.value);setOffset(new Date().getTimezoneOffset());}} required className={input}/></label><input type="hidden" name="timezone_offset_minutes" value={offset}/>
        <label className="block text-xs font-medium text-slate-600">Ground handler<input name="ground_handler" list="ground-handlers" required placeholder="SAHCO Shed / NAHCO" className={input}/><datalist id="ground-handlers"><option value="SAHCO Shed"/><option value="NAHCO"/></datalist></label>
        <label className="block text-xs font-medium text-slate-600">Payload capacity (kg)<input name="payload_capacity_kg" type="number" min="0.001" step="0.001" required placeholder="600" className={input}/></label>
        <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">Only cargo with completed terminal verification, settled adjustments and an AWB can be assigned to this manifest. The database checks route and remaining payload capacity.</p>
        <button className={primary+" w-full"}>Save flight manifest</button>
      </form></aside></div>}
    </div>
  );
}
