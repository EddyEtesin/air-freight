import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { Activity,ArrowDownRight,ArrowUpRight,Clock3,PackageCheck,ReceiptText,Wallet } from "lucide-react";
import { supabaseServer } from "@/lib/supabase";

const kpis=[
  {key:"active_shipments",label:"Active shipments",icon:PackageCheck,hint:"Currently in the network"},
  {key:"pending_cargo_verification",label:"Pending cargo verification",icon:Clock3,hint:"Awaiting terminal check-in"},
  {key:"unreconciled_transfers",label:"Unreconciled transfers",icon:Wallet,hint:"Awaiting finance review"},
  {key:"todays_air_freight_revenue_ngn",label:"Today's air-freight revenue",icon:ReceiptText,hint:"Confirmed payments today",money:true},
] as const;

async function OverviewContent(){
  await io();
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  const {data:profile}=user?await db.from("profiles").select("role").eq("id",user.id).single():{data:null};
  const canReviewTransfers=profile?.role==="finance"||profile?.role==="admin";
  const [{data:metrics},{data:cargo},{data:transfers},{data:routes}] = await Promise.all([
    db.from("dashboard_kpis_today").select("*").maybeSingle(),
    db.from("shipments").select("id,awb,origin_iata,destination_iata,declared_weight_kg,created_at").in("cargo_status",["awaiting_verification","held"]).order("created_at",{ascending:false}).limit(5),
    canReviewTransfers?db.from("bank_transfers").select("id,transfer_ref,waybill_id,amount_ngn,created_at").in("status",["pending_review","flagged"]).order("created_at",{ascending:false}).limit(5):Promise.resolve({data:[]}),
    db.from("dashboard_route_activity_7d").select("activity_date,origin_iata,destination_iata,shipment_count,revenue_ngn").order("activity_date",{ascending:true}),
  ]);
  const money=(n:number)=>"₦"+n.toLocaleString("en-NG",{maximumFractionDigits:2});
  const routeRows=routes??[];
  const maxCount=Math.max(1,...routeRows.map(r=>Number(r.shipment_count)));
  const maxRevenue=Math.max(1,...routeRows.map(r=>Number(r.revenue_ngn)));
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">Operations workspace</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Operations overview</h1><p className="mt-1 text-sm text-slate-500">A live view of cargo movement, terminal checks and payment reconciliation.</p></div><span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700"><span className="size-1.5 rounded-full bg-emerald-500"/> Operational</span></div>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{kpis.map(item=>{const {key,label,icon:Icon,hint}=item;const value=Number(metrics?.[key]??0);const formatMoney="money" in item && item.money;return <article key={key} className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.04)]"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-slate-500">{label}</p><span className="grid size-9 place-items-center rounded-lg bg-slate-50 text-slate-500"><Icon size={17}/></span></div><p className="mt-4 font-mono text-2xl font-semibold tabular-nums text-slate-950">{formatMoney?money(value):value.toLocaleString("en-NG")}</p><p className="mt-1 text-[11px] text-slate-400">{hint}</p></article>})}</section>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)]">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex items-center justify-between"><div><h2 className="font-bold text-slate-900">Daily volume & revenue by route</h2><p className="mt-1 text-xs text-slate-500">Last seven days · confirmed revenue in NGN</p></div><Activity size={18} className="text-amber-500"/></div>
        <div className="mt-5 space-y-4">{routeRows.map(r=><div key={r.activity_date+"-"+r.origin_iata+"-"+r.destination_iata} className="grid grid-cols-[100px_minmax(0,1fr)_110px] items-center gap-3"><div><p className="font-mono text-xs font-bold">{r.origin_iata} → {r.destination_iata}</p><p className="mt-1 text-[10px] text-slate-400">{new Date(r.activity_date+"T00:00:00").toLocaleDateString("en-NG",{weekday:"short",day:"numeric",month:"short"})} · {r.shipment_count} shipments</p></div><div className="space-y-1.5"><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500" style={{width:(Number(r.shipment_count)/maxCount*100)+"%"}}/></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-700" style={{width:(Number(r.revenue_ngn)/maxRevenue*100)+"%"}}/></div></div><div className="text-right"><p className="font-mono text-xs font-semibold">{money(Number(r.revenue_ngn))}</p><p className="mt-1 text-[9px] text-slate-400">Revenue</p></div></div>)}{!routeRows.length&&<p className="py-12 text-center text-xs text-slate-400">Route activity will appear when shipments are created with an active airport route.</p>}</div>
        <div className="mt-5 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-[10px] text-slate-500"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500"/> Shipment volume</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-slate-700"/> Revenue</span></div>
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.04)]"><div className="flex items-center justify-between"><div><h2 className="font-bold text-slate-900">Action required</h2><p className="mt-1 text-xs text-slate-500">Most recent items in pending queues</p></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700">{(cargo?.length??0)+(transfers?.length??0)} open</span></div><div className="mt-4 space-y-3">{(cargo??[]).slice(0,3).map(c=><Link key={c.id} href="/ops/verification" className="flex items-start gap-3 border-b border-slate-100 pb-3"><span className="mt-1 size-2 rounded-full bg-amber-500"/><span className="min-w-0 flex-1"><span className="block truncate font-mono text-xs font-semibold">{c.awb}</span><span className="mt-1 block text-[11px] text-slate-500">{c.origin_iata} → {c.destination_iata} · {c.declared_weight_kg} kg</span></span><ArrowDownRight size={14} className="text-slate-300"/></Link>)}{(transfers??[]).slice(0,3).map(t=><Link key={t.id} href="/ops/transfers" className="flex items-start gap-3 border-b border-slate-100 pb-3"><span className="mt-1 size-2 rounded-full bg-orange-500"/><span className="min-w-0 flex-1"><span className="block truncate font-mono text-xs font-semibold">{t.transfer_ref}</span><span className="mt-1 block text-[11px] text-slate-500">{t.waybill_id??"No waybill"} · {money(Number(t.amount_ngn))}</span></span><ArrowUpRight size={14} className="text-slate-300"/></Link>)}{!cargo?.length&&!transfers?.length&&<p className="py-8 text-center text-xs text-slate-400">No pending actions at the moment.</p>}</div>
      </section>
    </div>
    <section className="grid gap-3 md:grid-cols-3"><Link href="/ops/tariffs" className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-amber-300"><p className="text-xs font-semibold text-slate-500">Pricing configuration</p><p className="mt-2 text-sm font-bold">Tariff manager <ArrowUpRight size={14} className="ml-1 inline text-amber-600"/></p><p className="mt-1 text-xs text-slate-500">Manage route zones, carriers and rate cards.</p></Link><Link href="/ops/dispatch" className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-amber-300"><p className="text-xs font-semibold text-slate-500">Flight operations</p><p className="mt-2 text-sm font-bold">Flight dispatch <ArrowUpRight size={14} className="ml-1 inline text-amber-600"/></p><p className="mt-1 text-xs text-slate-500">Build manifests and monitor payload.</p></Link><Link href="/ops/legacy" className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-amber-300"><p className="text-xs font-semibold text-slate-500">Manual quote archive</p><p className="mt-2 text-sm font-bold">Legacy requests <ArrowUpRight size={14} className="ml-1 inline text-amber-600"/></p><p className="mt-1 text-xs text-slate-500">Convert historic quotes into AWBs.</p></Link></section>
  </div>;
}

export default function Page(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}><OverviewContent/></Suspense>;
}
