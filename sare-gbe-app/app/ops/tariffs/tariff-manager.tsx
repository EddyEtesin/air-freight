"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { Activity, BadgeCheck, Calculator, CirclePlus, LoaderCircle, Search, Trash2, X } from "lucide-react";
import { calculateQuote, createCarrier, createRateCard, createSurcharge, setCarrierVolumetricDivisor, setPlatformVolumetricDivisor, updateRateCard } from "./actions";
import ZoneHubActions from "./zone-hub-actions";

type Zone = { id: string; code: string; name: string; is_active: boolean };
type Airport = { id: string; iata_code: string; name: string; city: string; zone_id: string };
type Carrier = { id: string; code: string; name: string; carrier_type: string; volumetric_divisor: number; use_platform_volumetric_divisor: boolean; rounding_increment_kg: number };
type Surcharge = { id: string; code: string; name: string; amount_ngn: number; percentage: number; is_percentage: boolean; is_required: boolean; is_active: boolean };
type Bracket = { id?: string; min_weight_kg: number; max_weight_kg: number | null; pricing_method: "flat_fee" | "base_plus_per_kg" | "straight_per_kg"; flat_fee: number; base_fee: number; per_kg_fee: number };
type Rate = { id: string; name: string; origin_zone_id: string; destination_zone_id: string; carrier_id: string; vat_rate: number; effective_from: string; effective_to: string | null; is_active: boolean; pricing_zones: {code:string;name:string}|null; destination:{code:string;name:string}|null; carriers:{code:string;name:string}|null; weight_brackets: Bracket[]; rate_card_surcharges:{surcharge_id:string}[] };
type Props = { rates: Rate[]; zones: Zone[]; airports: Airport[]; carriers: Carrier[]; surcharges: Surcharge[]; defaultVolumetricDivisor: number; loadError?: string };
type Tab = "Rate Cards" | "Zones & Hubs" | "Carriers" | "Surcharges";

const tabs: Tab[] = ["Rate Cards", "Zones & Hubs", "Carriers", "Surcharges"];
const money = (n: unknown) => "₦" + Number(n ?? 0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const inputClass = "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const initialBracket: Bracket = { min_weight_kg: 0, max_weight_kg: null, pricing_method: "base_plus_per_kg", flat_fee: 0, base_fee: 0, per_kg_fee: 0 };
const initialForm = () => ({ name: "New route rate card", origin_zone_id: "", destination_zone_id: "", carrier_id: "", brackets: [{ ...initialBracket }], surcharge_ids: [] as string[] });

export default function TariffManager({ rates, zones, airports, carriers, surcharges, defaultVolumetricDivisor, loadError }: Props) {
  const [tab,setTab] = useState<Tab>("Rate Cards");
  const [drawer,setDrawer] = useState(false);
  const [selectedRateId,setSelectedRateId] = useState<string|null>(null);
  const [search,setSearch] = useState("");
  const [busy,startTransition] = useTransition();
  const [notice,setNotice] = useState("");
  const [configDrawer,setConfigDrawer] = useState<"carrier"|"surcharge"|null>(null);
  const [carrierForm,setCarrierForm] = useState({code:"",name:"",carrier_type:"airline",volumetric_divisor:"platform",rounding_increment_kg:"1"});
  const [platformDivisor,setPlatformDivisor] = useState<"5000"|"6000">(defaultVolumetricDivisor===5000?"5000":"6000");
  const [surchargeForm,setSurchargeForm] = useState({code:"",name:"",description:"",amount_ngn:"0",is_percentage:false,percentage:"0",is_required:false});
  const [form,setForm] = useState(initialForm);
  const [sim,setSim] = useState({
    origin_iata: airports.some(a=>a.iata_code==="LOS")?"LOS":airports[0]?.iata_code??"",
    destination_iata: airports.some(a=>a.iata_code==="PHC")?"PHC":airports[1]?.iata_code??"",
    actual_weight_kg: "25", length_cm: "60", width_cm: "40", height_cm: "40",
    carrier_id: carriers[0]?.id ?? "", selected_surcharges: [] as string[],
  });
  const [quote,setQuote] = useState<Record<string,unknown>|null>(null);
  const [quoteError,setQuoteError] = useState("");

  const filteredRates = useMemo(() => rates.filter(r =>
    [r.name,r.pricing_zones?.name,r.destination?.name,r.carriers?.name].join(" ").toLowerCase().includes(search.toLowerCase())
  ),[rates,search]);

  const currentCarrier = carriers.find(c=>c.id===sim.carrier_id);
  const effectiveDivisor = currentCarrier?.use_platform_volumetric_divisor ? defaultVolumetricDivisor : Number(currentCarrier?.volumetric_divisor)||defaultVolumetricDivisor;
  const volumeWeight = (Number(sim.length_cm)*Number(sim.width_cm)*Number(sim.height_cm))/effectiveDivisor;
  const rounding = Number(currentCarrier?.rounding_increment_kg)||1;
  const estimatedChargeable = Math.ceil(Math.max(Number(sim.actual_weight_kg)||0,volumeWeight)/rounding)*rounding;

  function notify(message:string) {
    setNotice(message);
    window.setTimeout(()=>setNotice(""),4500);
  }

  function addBracket() {
    setForm(current => {
      const last = current.brackets[current.brackets.length-1];
      const nextMin = Math.max(last.min_weight_kg+1, last.min_weight_kg+25);
      const prior = { ...last, max_weight_kg: nextMin };
      return { ...current, brackets: [...current.brackets.slice(0,-1),prior,{...initialBracket,min_weight_kg:nextMin}] };
    });
  }

  function updateBracket(index:number,key:keyof Bracket,value:string) {
    setForm(current => ({
      ...current,
      brackets: current.brackets.map((bracket,i) => {
        if (i !== index) return bracket;
        const next = { ...bracket };
        if (key === "pricing_method") next.pricing_method = value as Bracket["pricing_method"];
        else if (key === "max_weight_kg") next.max_weight_kg = value === "" ? null : Number(value);
        else if (key === "min_weight_kg") next.min_weight_kg = Number(value);
        else if (key === "flat_fee") next.flat_fee = Number(value);
        else if (key === "base_fee") next.base_fee = Number(value);
        else if (key === "per_kg_fee") next.per_kg_fee = Number(value);
        return next;
      }),
    }));
  }

  function removeBracket(index:number) {
    setForm(current => {
      if (current.brackets.length === 1) return { ...current, brackets: [{ ...initialBracket }] };
      const removed = current.brackets[index];
      const next = current.brackets.filter((_,i) => i !== index);
      if (index === 0) {
        next[0] = { ...next[0], min_weight_kg: 0 };
      } else if (index === current.brackets.length - 1) {
        next[next.length - 1] = { ...next[next.length - 1], max_weight_kg: null };
      } else {
        next[index - 1] = { ...next[index - 1], max_weight_kg: removed.max_weight_kg };
      }
      return { ...current, brackets: next };
    });
  }

  function submitRate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async()=>{
      const payload = {
        ...form,
        brackets: form.brackets.map(b=>({
          min_weight_kg:Number(b.min_weight_kg),max_weight_kg:b.max_weight_kg===null?null:Number(b.max_weight_kg),
          pricing_method:b.pricing_method,flat_fee:Number(b.flat_fee),base_fee:Number(b.base_fee),per_kg_fee:Number(b.per_kg_fee),
        })),
      };
      const result = selectedRateId ? await updateRateCard(selectedRateId,payload) : await createRateCard(payload);
      if(result.error){notify(result.error);return;}
      setDrawer(false);setSelectedRateId(null);setForm(initialForm());notify(selectedRateId?"Rate card updated.":"Rate card and weight brackets saved.");window.location.reload();
    });
  }

  function editRate(rate:Rate){
    setSelectedRateId(rate.id);
    setForm({
      name:rate.name,origin_zone_id:rate.origin_zone_id,destination_zone_id:rate.destination_zone_id,
      carrier_id:rate.carrier_id,
      brackets:(rate.weight_brackets??[]).map(b=>({...b})),
      surcharge_ids:(rate.rate_card_surcharges??[]).map(s=>s.surcharge_id),
    });
    setDrawer(true);
  }

  function submitCarrier(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    startTransition(async()=>{
      const result=await createCarrier({...carrierForm,volumetric_divisor:carrierForm.volumetric_divisor==="platform"?null:Number(carrierForm.volumetric_divisor),rounding_increment_kg:Number(carrierForm.rounding_increment_kg)});
      if(result.error){notify(result.error);return;}
      setConfigDrawer(null);notify("Carrier added.");window.location.reload();
    });
  }

  function submitSurcharge(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    startTransition(async()=>{
      const result=await createSurcharge({...surchargeForm,amount_ngn:Number(surchargeForm.amount_ngn),percentage:Number(surchargeForm.percentage)});
      if(result.error){notify(result.error);return;}
      setConfigDrawer(null);notify("Surcharge added.");window.location.reload();
    });
  }


  function savePlatformDivisor() {
    startTransition(async()=>{
      const result=await setPlatformVolumetricDivisor(Number(platformDivisor));
      if(result.error){notify(result.error);return;}
      notify("Platform volumetric divisor updated. Existing carrier overrides are unchanged.");
      window.location.reload();
    });
  }

  function saveCarrierDivisor(carrierId:string,value:string) {
    startTransition(async()=>{
      const result=await setCarrierVolumetricDivisor(carrierId,value==="platform"?"platform":Number(value));
      if(result.error){notify(result.error);return;}
      notify("Carrier volumetric divisor updated.");
      window.location.reload();
    });
  }

  function runQuote() {
    setQuoteError("");setQuote(null);
    startTransition(async()=>{
      const result=await calculateQuote({
        ...sim,actual_weight_kg:Number(sim.actual_weight_kg),length_cm:Number(sim.length_cm),
        width_cm:Number(sim.width_cm),height_cm:Number(sim.height_cm),
      });
      if(result.error)setQuoteError(result.error);else setQuote(result.quote??null);
    });
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-400"><span>Pricing configuration</span><span>/</span><span className="text-amber-600">Tariff manager</span></div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Air-freight tariff management</h1>
        <p className="mt-1 text-sm text-slate-500">Manage route pricing, carrier rules and surcharge configuration.</p>
      </div>
      {tab==="Rate Cards"&&<button onClick={()=>{setSelectedRateId(null);setForm(initialForm());setDrawer(true);}} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] shadow-sm transition hover:bg-amber-600"><CirclePlus size={16}/> New Rate Card</button>}
      {tab==="Carriers"&&<button onClick={()=>setConfigDrawer("carrier")} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] shadow-sm transition hover:bg-amber-600"><CirclePlus size={16}/> Add Carrier</button>}
      {tab==="Surcharges"&&<button onClick={()=>setConfigDrawer("surcharge")} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] shadow-sm transition hover:bg-amber-600"><CirclePlus size={16}/> Add Surcharge</button>}
    </div>

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        ["Active rate cards",rates.filter(r=>r.is_active).length],
        ["Pricing zones",zones.length],["Airport hubs",airports.length],["Active carriers",carriers.length],
      ].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-950">{value}</p>
      </div>)}
    </div>

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(330px,3fr)]">
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 pt-4">
          <div className="flex gap-5 overflow-x-auto">{tabs.map(t=><button key={t} onClick={()=>setTab(t)} className={"relative whitespace-nowrap pb-4 text-sm font-semibold "+(tab===t?"text-slate-950":"text-slate-400 hover:text-slate-700")}>{t}{tab===t&&<span className="absolute inset-x-0 bottom-0 h-0.5 bg-amber-500"/>}</button>)}</div>
          <div className="relative mb-3"><Search size={14} className="absolute left-3 top-2.5 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search records" className="w-48 rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-xs outline-none focus:border-amber-500"/></div>
        </div>
        {loadError&&<p className="m-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">Could not load tariff data: {loadError}</p>}

        {tab==="Rate Cards"&&<div className="overflow-x-auto"><table className="w-full min-w-[730px] text-left text-sm">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400"><tr>{["Rate card","Origin zone","Destination zone","Carrier","Brackets","VAT","Status",""].map(x=><th key={x} className="px-5 py-3 font-semibold">{x}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{filteredRates.map(r=><tr key={r.id} className="hover:bg-slate-50/70">
            <td className="px-5 py-4"><p className="font-semibold text-slate-800">{r.name}</p><p className="mt-1 font-mono text-[10px] text-slate-400">{r.id.slice(0,8).toUpperCase()}</p></td>
            <td className="px-5 py-4"><span className="font-mono text-xs">{r.pricing_zones?.code??"—"}</span><p className="text-xs text-slate-500">{r.pricing_zones?.name}</p></td>
            <td className="px-5 py-4"><span className="font-mono text-xs">{r.destination?.code??"—"}</span><p className="text-xs text-slate-500">{r.destination?.name}</p></td>
            <td className="px-5 py-4 text-xs">{r.carriers?.name??"—"}</td>
            <td className="px-5 py-4 font-mono text-xs">{r.weight_brackets?.length??0}</td>
            <td className="px-5 py-4 font-mono text-xs">{(Number(r.vat_rate)*100).toFixed(1)}%</td>
            <td className="px-5 py-4"><span className={"rounded-full px-2.5 py-1 text-[10px] font-semibold "+(r.is_active?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{r.is_active?"Active":"Inactive"}</span></td>
            <td className="px-5 py-4"><button onClick={()=>editRate(r)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:border-amber-400 hover:text-slate-900">Edit</button></td>
          </tr>)}{!filteredRates.length&&<tr><td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-400">No rate cards found. Create your first rate card.</td></tr>}</tbody>
        </table></div>}

        {tab==="Zones & Hubs"&&<div className="p-5"><ZoneHubActions zones={zones}/><div className="grid gap-5 lg:grid-cols-2">
          <div><h3 className="mb-3 text-sm font-semibold">Pricing zones</h3>{zones.map(z=><div key={z.id} className="flex items-center justify-between border-b border-slate-100 py-3"><div><p className="text-sm font-medium">{z.name}</p><p className="font-mono text-[10px] text-slate-400">{z.code}</p></div><span className="text-xs text-emerald-700">Active</span></div>)}</div>
          <div><h3 className="mb-3 text-sm font-semibold">Airport hubs</h3>{airports.map(a=><div key={a.id} className="flex items-center justify-between border-b border-slate-100 py-3"><div><p className="text-sm font-medium">{a.city} <span className="font-mono text-xs text-slate-400">{a.iata_code}</span></p><p className="text-xs text-slate-500">{a.name}</p></div><span className="text-[10px] text-slate-400">{zones.find(z=>z.id===a.zone_id)?.code}</span></div>)}</div>
        </div></div>}

        {tab==="Carriers"&&<div className="space-y-4 p-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Platform default</p><h3 className="mt-1 text-sm font-semibold text-slate-900">Default volumetric divisor</h3><p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-500">Applies to carriers using the platform default. Carrier-specific overrides remain unchanged.</p></div>
              <div className="flex items-center gap-2"><select aria-label="Platform volumetric divisor" className={inputClass+" mt-0 w-28"} value={platformDivisor} onChange={e=>setPlatformDivisor(e.target.value as "5000"|"6000")}><option value="5000">5,000</option><option value="6000">6,000</option></select><button onClick={savePlatformDivisor} disabled={busy||Number(platformDivisor)===defaultVolumetricDivisor} className="rounded-lg bg-[#0B132B] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40">Save default</button></div>
            </div>
          </div>
          <div className="divide-y divide-slate-100">{carriers.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="text-sm font-semibold">{c.name} <span className="ml-1 font-mono text-xs text-slate-400">{c.code}</span></p><p className="mt-1 text-xs capitalize text-slate-500">{c.carrier_type} · effective divisor {c.use_platform_volumetric_divisor?defaultVolumetricDivisor:c.volumetric_divisor} · rounding {c.rounding_increment_kg} kg</p><p className="mt-1 text-[10px] text-slate-400">{c.use_platform_volumetric_divisor?"Uses platform default":"Uses carrier-specific override"}</p></div><div className="flex items-center gap-2"><label className="text-[10px] font-medium text-slate-500">Divisor<select aria-label={"Divisor for "+c.name} className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs" value={c.use_platform_volumetric_divisor?"platform":String(c.volumetric_divisor)} disabled={busy} onChange={e=>saveCarrierDivisor(c.id,e.target.value)}><option value="platform">Platform default</option><option value="5000">5,000</option><option value="6000">6,000</option></select></label><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">Active</span></div></div>)}</div>
        </div>}

        {tab==="Surcharges"&&<div className="divide-y divide-slate-100 px-5">{surcharges.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="text-sm font-semibold">{s.name} <span className="ml-1 font-mono text-xs text-slate-400">{s.code}</span></p><p className="mt-1 text-xs text-slate-500">{s.is_required?"Required surcharge":"Optional surcharge"}</p></div><div className="text-right"><p className="font-mono text-sm">{s.is_percentage?String(s.percentage)+"%":money(s.amount_ngn)}</p><span className="text-[10px] text-slate-400">{s.is_percentage?"of base freight":"fixed fee"}</span></div></div>)}</div>}
      </section>

      <aside className="sticky top-[136px] rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex items-center justify-between border-b border-slate-100 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Pricing workspace</p><h2 className="mt-1 text-base font-bold">Live quote simulator</h2></div><span className="grid size-9 place-items-center rounded-lg bg-amber-50 text-amber-600"><Calculator size={18}/></span></div>
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-600">Origin<select className={inputClass} value={sim.origin_iata} onChange={e=>setSim({...sim,origin_iata:e.target.value})}>{airports.map(a=><option key={a.iata_code} value={a.iata_code}>{a.iata_code}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">Destination<select className={inputClass} value={sim.destination_iata} onChange={e=>setSim({...sim,destination_iata:e.target.value})}>{airports.map(a=><option key={a.iata_code} value={a.iata_code}>{a.iata_code}</option>)}</select></label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">Carrier<select className={inputClass} value={sim.carrier_id} onChange={e=>setSim({...sim,carrier_id:e.target.value})}>{carriers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-600">Actual weight (kg)<input type="number" min="0.1" step="0.1" className={inputClass} value={sim.actual_weight_kg} onChange={e=>setSim({...sim,actual_weight_kg:e.target.value})}/></label>
          <div><p className="mb-2 text-xs font-semibold text-slate-600">Dimensions (cm)</p><div className="grid grid-cols-3 gap-2">{(["length_cm","width_cm","height_cm"] as const).map((key,i)=><label key={key} className="text-[10px] text-slate-400">{["Length","Width","Height"][i]}<input type="number" min="0" className={inputClass} value={sim[key]} onChange={e=>setSim({...sim,[key]:e.target.value})}/></label>)}</div></div>
          <div className="rounded-lg bg-slate-50 p-3"><div className="flex justify-between text-xs text-slate-500"><span>Volumetric weight</span><span className="font-mono text-slate-700">{volumeWeight.toFixed(2)} kg</span></div><div className="mt-2 flex justify-between text-xs"><span className="font-semibold text-slate-600">Estimated chargeable</span><span className="font-mono font-bold text-slate-950">{estimatedChargeable.toFixed(2)} kg</span></div><p className="mt-1 text-[10px] text-slate-400">Divisor {effectiveDivisor.toLocaleString("en-NG")} · final rounding and price are calculated in PostgreSQL.</p></div>
          <div><p className="mb-2 text-xs font-semibold text-slate-600">Optional surcharges</p><div className="max-h-28 space-y-2 overflow-auto">{surcharges.filter(s=>!s.is_required && !["DISPATCH","INSURANCE"].includes(s.code.toUpperCase())).map(s=><label key={s.id} className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={sim.selected_surcharges.includes(s.id)} onChange={e=>setSim({...sim,selected_surcharges:e.target.checked?[...sim.selected_surcharges,s.id]:sim.selected_surcharges.filter(id=>id!==s.id)})} className="accent-amber-500"/>{s.name}</label>)}</div><p className="mt-2 text-[10px] leading-relaxed text-slate-400">DISPATCH and INSURANCE are customer-requested services. Their charges are evaluated in RFQ pricing, where the customer&apos;s service selections and insured cargo value are available.</p></div>
          <button onClick={runQuote} disabled={busy||!sim.carrier_id||!sim.origin_iata||!sim.destination_iata} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B132B] px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50">{busy?<LoaderCircle size={15} className="animate-spin"/>:<Activity size={15}/>} Calculate live quote</button>
          {quoteError&&<p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{quoteError}</p>}
          {quote&&<div className="space-y-2 rounded-lg border border-emerald-100 bg-emerald-50/60 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800"><BadgeCheck size={14}/> Quote calculated</div>
            <div className="flex justify-between text-xs text-slate-600"><span>Base freight</span><span className="font-mono">{money(quote.base_freight_ngn)}</span></div>
            <div className="flex justify-between text-xs text-slate-600"><span>Surcharges</span><span className="font-mono">{money(quote.surcharge_total_ngn)}</span></div>
            <div className="flex justify-between text-xs text-slate-600"><span>VAT</span><span className="font-mono">{money(quote.vat_ngn)}</span></div>
            <div className="mt-2 border-t border-emerald-200 pt-2"><div className="flex justify-between text-sm font-bold"><span>Total estimate</span><span className="font-mono">{money(quote.total_ngn)}</span></div><p className="mt-1 text-[10px] text-slate-500">Chargeable weight: {String(quote.chargeable_weight_kg)} kg · divisor {String(quote.volumetric_divisor??effectiveDivisor)}</p></div>
          </div>}
          {!quote&&!quoteError&&<p className="text-center text-[11px] leading-relaxed text-slate-400">Uses the active route rate card and database pricing function.</p>}
        </div>
      </aside>
    </div>

    {drawer&&<div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30" onMouseDown={e=>{if(e.target===e.currentTarget)setDrawer(false);}}>
      <div className="h-full w-full max-w-xl overflow-y-auto bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Tariff configuration</p><h2 className="mt-1 text-lg font-bold">{selectedRateId?"Edit rate card":"Create rate card"}</h2></div><button onClick={()=>setDrawer(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button></div>
        <form onSubmit={submitRate} className="space-y-5 p-5">
          <label className="block text-xs font-semibold text-slate-600">Rate card name<input required className={inputClass} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-600">Origin zone<select required className={inputClass} value={form.origin_zone_id} onChange={e=>setForm({...form,origin_zone_id:e.target.value})}><option value="">Select zone</option>{zones.map(z=><option key={z.id} value={z.id}>{z.name} ({z.code})</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">Destination zone<select required className={inputClass} value={form.destination_zone_id} onChange={e=>setForm({...form,destination_zone_id:e.target.value})}><option value="">Select zone</option>{zones.map(z=><option key={z.id} value={z.id}>{z.name} ({z.code})</option>)}</select></label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">Carrier<select required className={inputClass} value={form.carrier_id} onChange={e=>setForm({...form,carrier_id:e.target.value})}><option value="">Select carrier</option>{carriers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>

          <div className="space-y-3">
            <div className="flex items-center justify-between"><div><h3 className="text-sm font-semibold">Weight brackets</h3><p className="text-[11px] text-slate-500">Brackets must be contiguous and the final bracket must have no upper limit.</p></div><button type="button" onClick={addBracket} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50"><CirclePlus size={14}/> Add bracket</button></div>
            {form.brackets.map((bracket,index)=><div key={index} className="rounded-lg border border-slate-200 p-4">
              <div className="mb-3 flex items-center justify-between"><span className="text-xs font-semibold text-slate-700">Bracket {index+1}</span>{form.brackets.length>1&&<button type="button" onClick={()=>removeBracket(index)} className="text-slate-400 hover:text-red-600"><Trash2 size={15}/></button>}</div>
              <div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-600">From (kg)<input type="number" min="0" step="0.1" required className={inputClass} value={bracket.min_weight_kg} onChange={e=>updateBracket(index,"min_weight_kg",e.target.value)}/></label><label className="text-xs text-slate-600">To (kg)<input type="number" min="0.1" step="0.1" className={inputClass} placeholder={index===form.brackets.length-1?"No upper limit":"Required"} value={bracket.max_weight_kg??""} onChange={e=>updateBracket(index,"max_weight_kg",e.target.value)}/></label></div>
              <label className="mt-3 block text-xs font-semibold text-slate-600">Pricing method<select className={inputClass} value={bracket.pricing_method} onChange={e=>updateBracket(index,"pricing_method",e.target.value)}><option value="flat_fee">Flat fee</option><option value="base_plus_per_kg">Base + per kg</option><option value="straight_per_kg">Straight per kg</option></select></label>
              <div className="mt-3 grid grid-cols-2 gap-3">{(bracket.pricing_method==="flat_fee"?["flat_fee"]:bracket.pricing_method==="base_plus_per_kg"?["base_fee","per_kg_fee"]:["per_kg_fee"]).map(key=><label key={key} className="text-xs capitalize text-slate-600">{key.replaceAll("_"," ")} (₦)<input type="number" min="0" step="0.01" className={inputClass} value={bracket[key as keyof Bracket] as number} onChange={e=>updateBracket(index,key as keyof Bracket,e.target.value)}/></label>)}</div>
            </div>)}
          </div>

          <div><h3 className="text-sm font-semibold">Surcharges for this route</h3><p className="mb-3 text-[11px] text-slate-500">Required surcharges are always applied. Selected optional surcharges are available to the quote simulator.</p><div className="grid gap-2 sm:grid-cols-2">{surcharges.map(s=><label key={s.id} className="flex items-start gap-2 rounded-lg border border-slate-100 p-3 text-xs"><input type="checkbox" checked={s.is_required||form.surcharge_ids.includes(s.id)} disabled={s.is_required} onChange={e=>setForm({...form,surcharge_ids:e.target.checked?[...form.surcharge_ids,s.id]:form.surcharge_ids.filter(id=>id!==s.id)})} className="mt-0.5 accent-amber-500"/><span><span className="block font-semibold text-slate-700">{s.name}</span><span className="text-slate-400">{s.is_required?"Required":s.is_percentage?String(s.percentage)+"%":money(s.amount_ngn)}</span></span></label>)}</div></div>
          <div className="sticky bottom-0 flex gap-3 border-t border-slate-100 bg-white py-4"><button type="button" onClick={()=>setDrawer(false)} className="flex-1 rounded-lg border border-slate-200 px-4 py-3 text-sm font-semibold">Cancel</button><button disabled={busy} className="flex-1 rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B132B] hover:bg-amber-600 disabled:opacity-50">{busy?"Saving...":selectedRateId?"Update rate card":"Save rate card"}</button></div>
        </form>
      </div>
    </div>}

    {configDrawer&&<div className="fixed inset-0 z-[55] flex justify-end bg-slate-950/30" onMouseDown={e=>{if(e.target===e.currentTarget)setConfigDrawer(null);}}>
      <div className="h-full w-full max-w-md overflow-y-auto bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Tariff configuration</p><h2 className="mt-1 text-lg font-bold">{configDrawer==="carrier"?"Add carrier":"Add surcharge"}</h2></div><button onClick={()=>setConfigDrawer(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button></div>
        {configDrawer==="carrier"?<form onSubmit={submitCarrier} className="space-y-4 p-5">
          <label className="block text-xs font-semibold text-slate-600">Carrier code<input required className={inputClass} value={carrierForm.code} onChange={e=>setCarrierForm({...carrierForm,code:e.target.value.toUpperCase()})} placeholder="P4"/></label>
          <label className="block text-xs font-semibold text-slate-600">Carrier name<input required className={inputClass} value={carrierForm.name} onChange={e=>setCarrierForm({...carrierForm,name:e.target.value})} placeholder="Airline name"/></label>
          <label className="block text-xs font-semibold text-slate-600">Carrier type<select className={inputClass} value={carrierForm.carrier_type} onChange={e=>setCarrierForm({...carrierForm,carrier_type:e.target.value})}><option value="airline">Airline</option><option value="courier">Courier</option></select></label>
          <label className="block text-xs font-semibold text-slate-600">Volumetric divisor<select className={inputClass} value={carrierForm.volumetric_divisor} onChange={e=>setCarrierForm({...carrierForm,volumetric_divisor:e.target.value})}><option value="platform">Use platform default ({defaultVolumetricDivisor.toLocaleString("en-NG")})</option><option value="5000">5,000 carrier override</option><option value="6000">6,000 carrier override</option></select><span className="mt-1 block text-[10px] font-normal text-slate-400">The platform default can be changed later. You can also set a different divisor for this carrier.</span></label>
          <label className="block text-xs font-semibold text-slate-600">Weight rounding increment (kg)<input required min="0.001" step="0.001" type="number" className={inputClass} value={carrierForm.rounding_increment_kg} onChange={e=>setCarrierForm({...carrierForm,rounding_increment_kg:e.target.value})}/></label>
          <button disabled={busy} className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B132B] disabled:opacity-50">{busy?"Saving...":"Save carrier"}</button>
        </form>:<form onSubmit={submitSurcharge} className="space-y-4 p-5">
          <label className="block text-xs font-semibold text-slate-600">Surcharge code<input required className={inputClass} value={surchargeForm.code} onChange={e=>{const code=e.target.value.toUpperCase();setSurchargeForm({...surchargeForm,code,is_required:["DISPATCH","INSURANCE"].includes(code)?false:surchargeForm.is_required})}} placeholder="FUEL"/></label>
          <label className="block text-xs font-semibold text-slate-600">Surcharge name<input required className={inputClass} value={surchargeForm.name} onChange={e=>setSurchargeForm({...surchargeForm,name:e.target.value})} placeholder="Fuel surcharge"/></label>
          <label className="block text-xs font-semibold text-slate-600">Description<textarea rows={2} className={inputClass} value={surchargeForm.description} onChange={e=>setSurchargeForm({...surchargeForm,description:e.target.value})}/></label>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" className="accent-amber-500" checked={surchargeForm.is_percentage} onChange={e=>setSurchargeForm({...surchargeForm,is_percentage:e.target.checked})}/> {surchargeForm.code.trim().toUpperCase()==="INSURANCE"?"Percentage of declared cargo value":"Percentage of base freight"}</label>
          {surchargeForm.is_percentage?<label className="block text-xs font-semibold text-slate-600">Percentage<input required min="0" max="100" step="0.01" type="number" className={inputClass} value={surchargeForm.percentage} onChange={e=>setSurchargeForm({...surchargeForm,percentage:e.target.value})}/></label>:<label className="block text-xs font-semibold text-slate-600">Fixed amount (₦)<input required min="0" step="0.01" type="number" className={inputClass} value={surchargeForm.amount_ngn} onChange={e=>setSurchargeForm({...surchargeForm,amount_ngn:e.target.value})}/></label>}
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" className="accent-amber-500" checked={["DISPATCH","INSURANCE"].includes(surchargeForm.code.trim().toUpperCase())?false:surchargeForm.is_required} disabled={["DISPATCH","INSURANCE"].includes(surchargeForm.code.trim().toUpperCase())} onChange={e=>setSurchargeForm({...surchargeForm,is_required:e.target.checked})}/> {["DISPATCH","INSURANCE"].includes(surchargeForm.code.trim().toUpperCase())?"Optional service charge, added only when requested":"Required on applicable rate cards"}</label>
          <button disabled={busy} className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B132B] disabled:opacity-50">{busy?"Saving...":"Save surcharge"}</button>
        </form>}
      </div>
    </div>}
    {notice&&<div role="status" className="fixed bottom-5 right-5 z-[60] max-w-sm rounded-xl bg-[#0B132B] px-4 py-3 text-sm text-white shadow-xl">{notice}</div>}
  </div>;
}
