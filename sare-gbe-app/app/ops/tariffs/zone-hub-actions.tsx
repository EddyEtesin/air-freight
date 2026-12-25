"use client";

import { useState,useTransition,type FormEvent } from "react";
import { CirclePlus,X } from "lucide-react";
import { createAirportHub,createPricingZone } from "./actions";

type Zone={id:string;code:string;name:string};
const input="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";

export default function ZoneHubActions({zones}:{zones:Zone[]}){
  const [drawer,setDrawer]=useState<"zone"|"hub"|null>(null);
  const [busy,start]=useTransition();
  const [message,setMessage]=useState("");
  const [zone,setZone]=useState({code:"",name:"",description:""});
  const [hub,setHub]=useState({iata_code:"",name:"",city:"",state:"",zone_id:zones[0]?.id??""});
  function submitZone(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    start(async()=>{
      const result=await createPricingZone(zone);
      if(result.error){setMessage(result.error);return;}
      setDrawer(null);window.location.reload();
    });
  }
  function submitHub(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    start(async()=>{
      const result=await createAirportHub(hub);
      if(result.error){setMessage(result.error);return;}
      setDrawer(null);window.location.reload();
    });
  }
  return <>
    <div className="mb-4 flex flex-wrap justify-end gap-2">
      <button onClick={()=>{setMessage("");setDrawer("zone");}} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-amber-400"><CirclePlus size={14}/> Add Zone</button>
      <button onClick={()=>{setMessage("");setDrawer("hub");}} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-[#0B132B] hover:bg-amber-600"><CirclePlus size={14}/> Add Airport Hub</button>
    </div>
    {drawer&&<div className="fixed inset-0 z-[55] flex justify-end bg-slate-950/30" onMouseDown={e=>{if(e.target===e.currentTarget)setDrawer(null);}}>
      <div className="h-full w-full max-w-md overflow-y-auto bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Route configuration</p><h2 className="mt-1 text-lg font-bold">{drawer==="zone"?"Add pricing zone":"Add airport hub"}</h2></div><button onClick={()=>setDrawer(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button></div>
        {drawer==="zone"?<form onSubmit={submitZone} className="space-y-4 p-5">
          <label className="block text-xs font-semibold text-slate-600">Zone code<input required className={input} value={zone.code} onChange={e=>setZone({...zone,code:e.target.value.toUpperCase()})} placeholder="SOUTH_WEST"/></label>
          <label className="block text-xs font-semibold text-slate-600">Zone name<input required className={input} value={zone.name} onChange={e=>setZone({...zone,name:e.target.value})} placeholder="South West"/></label>
          <label className="block text-xs font-semibold text-slate-600">Description<textarea rows={3} className={input} value={zone.description} onChange={e=>setZone({...zone,description:e.target.value})}/></label>
          {message&&<p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{message}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B132B] disabled:opacity-50">{busy?"Saving...":"Save zone"}</button>
        </form>:<form onSubmit={submitHub} className="space-y-4 p-5">
          <label className="block text-xs font-semibold text-slate-600">IATA code<input required maxLength={3} className={input} value={hub.iata_code} onChange={e=>setHub({...hub,iata_code:e.target.value.toUpperCase()})} placeholder="LOS"/></label>
          <label className="block text-xs font-semibold text-slate-600">Airport name<input required className={input} value={hub.name} onChange={e=>setHub({...hub,name:e.target.value})} placeholder="Murtala Muhammed International Airport"/></label>
          <div className="grid grid-cols-2 gap-3"><label className="text-xs font-semibold text-slate-600">City<input required className={input} value={hub.city} onChange={e=>setHub({...hub,city:e.target.value})}/></label><label className="text-xs font-semibold text-slate-600">State / FCT<input className={input} value={hub.state} onChange={e=>setHub({...hub,state:e.target.value})}/></label></div>
          <label className="block text-xs font-semibold text-slate-600">Pricing zone<select required className={input} value={hub.zone_id} onChange={e=>setHub({...hub,zone_id:e.target.value})}><option value="">Select zone</option>{zones.map(z=><option key={z.id} value={z.id}>{z.name} ({z.code})</option>)}</select></label>
          {message&&<p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{message}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B132B] disabled:opacity-50">{busy?"Saving...":"Save airport hub"}</button>
        </form>}
      </div>
    </div>}
  </>;
}
