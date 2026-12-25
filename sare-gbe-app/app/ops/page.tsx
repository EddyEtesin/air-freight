import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import {
  ArrowUpRight, ClipboardList, CreditCard, Plane, ShieldCheck,
  PackageCheck, Scale, Wallet, TrendingUp, Clock3, AlertTriangle,
} from "lucide-react";
import { supabaseServer } from "@/lib/supabase";
import OperationsRealtimeRefresh from "@/components/ops/OperationsRealtimeRefresh";

type RouteMetric = {
  service_day: string;
  origin_iata: string;
  destination_iata: string;
  shipment_count: number;
  revenue_ngn: number;
};

type ActionItem = {
  id: string;
  title: string;
  description: string;
  href: string;
  tag: string;
  tone: "amber" | "red" | "blue";
  created_at: string;
};

const currency = (value: number) => "₦" + value.toLocaleString("en-NG", { maximumFractionDigits: 0 });

async function OperationsContent() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please sign in.</p>;

  const { data: profile } = await supabase.from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .single();

  const role = profile?.role ?? "";
  const canPrice = ["pricing_desk", "admin"].includes(role);
  const canFinance = ["finance", "admin"].includes(role);
  const canDispatch = ["ops_agent", "admin"].includes(role);

  const [kpiResult, routeResult, legacyResult, verificationResult, bookedResult, transfersResult] = await Promise.all([
    supabase.from("dashboard_kpis_today").select("*").maybeSingle(),
    supabase.from("dashboard_route_daily").select("*").order("service_day", { ascending: false }).limit(35),
    canPrice
      ? supabase.from("rfqs").select("id, origin, destination, created_at").eq("status", "RFQ_SUBMITTED").is("archived_at", null).order("created_at").limit(6)
      : Promise.resolve({ data: [], error: null }),
    canDispatch
      ? supabase.from("rfqs").select("id, origin, destination, created_at").eq("requires_weight_verification", true).eq("cargo_verification_status", "awaiting_intake").eq("status", "QUOTE_ACCEPTED").is("archived_at", null).order("created_at").limit(6)
      : Promise.resolve({ data: [], error: null }),
    canDispatch
      ? supabase.from("rfqs").select("id, origin, destination, created_at").eq("status", "PAID_AND_BOOKED").is("archived_at", null).order("created_at").limit(6)
      : Promise.resolve({ data: [], error: null }),
    canFinance
      ? supabase.from("payments").select("id, rfq_id, amount_kobo, created_at").eq("method", "bank_transfer").eq("status", "pending").order("created_at").limit(6)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const kpis = kpiResult.data ?? {
    active_shipments: null,
    pending_cargo_verification: null,
    unreconciled_transfers: null,
    air_freight_revenue_ngn: null,
  };
  const routeRows = (routeResult.data ?? []) as RouteMetric[];

  const actions: ActionItem[] = [
    ...(legacyResult.data ?? []).map((row) => ({
      id: row.id, title: "Legacy request needs a quote",
      description: `${row.origin} → ${row.destination} · SG-RFQ-${row.id.slice(0,8).toUpperCase()}`,
      href: "/ops/rfqs", tag: "Needs quote", tone: "amber" as const, created_at: row.created_at,
    })),
    ...(verificationResult.data ?? []).map((row) => ({
      id: row.id, title: "Cargo awaiting verification",
      description: `${row.origin} → ${row.destination} · SG-RFQ-${row.id.slice(0,8).toUpperCase()}`,
      href: "/ops/verification", tag: "Terminal check", tone: "red" as const, created_at: row.created_at,
    })),
    ...(bookedResult.data ?? []).map((row) => ({
      id: row.id, title: "Shipment awaiting terminal receipt",
      description: `${row.origin} → ${row.destination} · SG-RFQ-${row.id.slice(0,8).toUpperCase()}`,
      href: "/ops/dispatch", tag: "Intake", tone: "blue" as const, created_at: row.created_at,
    })),
    ...(transfersResult.data ?? []).map((row) => ({
      id: row.id, title: "Bank transfer needs review",
      description: `${currency(Number(row.amount_kobo) / 100)} · SG-RFQ-${row.rfq_id.slice(0,8).toUpperCase()}`,
      href: "/ops/payments", tag: "Pending review", tone: "amber" as const, created_at: row.created_at,
    })),
  ].sort((a,b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).slice(0,10);

  const daily = new Map<string, { count: number; revenue: number; routes: Set<string> }>();
  for (const row of routeRows) {
    const current = daily.get(row.service_day) ?? { count: 0, revenue: 0, routes: new Set<string>() };
    current.count += Number(row.shipment_count ?? 0);
    current.revenue += Number(row.revenue_ngn ?? 0);
    current.routes.add(`${row.origin_iata} → ${row.destination_iata}`);
    daily.set(row.service_day, current);
  }
  const chartRows = [...daily.entries()].sort((a,b) => a[0].localeCompare(b[0])).slice(-7);
  const maxCount = Math.max(1, ...chartRows.map(([,v]) => v.count));
  const maxRevenue = Math.max(1, ...chartRows.map(([,v]) => v.revenue));

  const cards = [
    { label: "Active shipments", value: kpis.active_shipments, note: "In the transport and delivery workflow", icon: PackageCheck, tone: "navy" },
    { label: "Pending cargo verification", value: kpis.pending_cargo_verification, note: "Paid bookings waiting for terminal check", icon: Scale, tone: "amber" },
    { label: "Unreconciled transfers", value: kpis.unreconciled_transfers, note: "Receipts awaiting Finance review", icon: Wallet, tone: "blue" },
    { label: "Today's air-freight revenue", value: kpis.air_freight_revenue_ngn === null ? "—" : currency(Number(kpis.air_freight_revenue_ngn)), note: "Confirmed payments in Nigeria time", icon: TrendingUp, tone: "green" },
  ];

  const workAreas = [
    canPrice && { href:"/ops/rfqs", title:"Legacy requests", desc:"Manual quotations for requests created before instant tariffs.", icon:ClipboardList },
    canPrice && { href:"/ops/tariffs", title:"Tariff manager", desc:"Zones, carriers, rate cards, weight tiers and surcharges.", icon:ClipboardList },
    canFinance && { href:"/ops/payments", title:"Bank transfers", desc:"Review payment receipts and cargo adjustment refunds.", icon:CreditCard },
    canDispatch && { href:"/ops/verification", title:"Cargo verification", desc:"Record actual terminal weight and dimensions.", icon:Scale },
    canDispatch && { href:"/ops/dispatch", title:"Flight dispatch", desc:"Prepare manifests and record shipment movement.", icon:Plane },
    role === "admin" && { href:"/ops/audit", title:"Audit logs", desc:"Review immutable staff and system events.", icon:ShieldCheck },
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Operations overview</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B132B] sm:text-3xl">Good day{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}</h1><p className="mt-2 text-sm text-slate-500">A working view of shipments, payments and terminal activity.</p></div>
        <OperationsRealtimeRefresh />
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return <div key={card.label} className="workspace-card p-4 sm:p-5">
            <div className="flex items-start justify-between"><p className="text-xs font-medium text-slate-500">{card.label}</p><span className={card.tone === "amber" ? "rounded-lg bg-amber-50 p-2 text-amber-700" : card.tone === "blue" ? "rounded-lg bg-blue-50 p-2 text-blue-700" : card.tone === "green" ? "rounded-lg bg-emerald-50 p-2 text-emerald-700" : "rounded-lg bg-slate-100 p-2 text-[#0B132B]"}><Icon size={17}/></span></div>
            <p className="mt-4 text-3xl font-bold tracking-tight tabular-nums text-[#0B132B]">{card.value ?? "—"}</p><p className="mt-2 text-[11px] text-slate-500">{card.note}</p>
          </div>;
        })}
      </section>

      <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <div className="workspace-card min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-900">Daily shipment volume</h2><p className="mt-1 text-xs text-slate-500">Last seven service days · all supported routes</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">NGN · Lagos time</span></div>
          {!chartRows.length ? <div className="mt-5"><div className="flex h-48 items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-500">Route activity will appear here as shipments are booked.</div></div> : (
            <div className="mt-6">
              <div className="flex h-48 items-end gap-3 border-b border-l border-slate-200 px-3 pb-0 pt-4">
                {chartRows.map(([day,item]) => <div key={day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                  <span className="text-[10px] font-mono text-slate-500">{item.count}</span>
                  <div className="w-full max-w-12 rounded-t-md bg-amber-500" style={{height:`${Math.max(5,item.count/maxCount*74)}%`}}/>
                  <span className="w-full truncate text-center text-[9px] text-slate-500">{day.slice(5)}</span>
                </div>)}
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {chartRows.slice(-4).map(([day,item]) => <div key={day} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"><span className="font-mono text-slate-500">{day}</span><span className="font-semibold text-slate-800">{item.count} shipments</span><span className="font-mono text-slate-600">{currency(item.revenue)}</span></div>)}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">{[...new Set(routeRows.map((row) => `${row.origin_iata} → ${row.destination_iata}`))].slice(0,6).map((route) => <span key={route} className="rounded-full border border-slate-200 px-2.5 py-1 font-mono text-[10px] text-slate-600">{route}</span>)}</div>
            </div>
          )}
        </div>

        <aside className="workspace-card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2"><div><h2 className="font-semibold text-slate-900">Action required</h2><p className="mt-1 text-xs text-slate-500">Items that need staff attention</p></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{actions.length}</span></div>
          <div className="mt-4 space-y-2">
            {actions.map((item) => <Link key={item.id + item.title} href={item.href} className="block rounded-lg border border-slate-100 p-3 transition hover:border-amber-300 hover:bg-amber-50/40">
              <div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold leading-5 text-slate-800">{item.title}</p><ArrowUpRight size={14} className="shrink-0 text-slate-400"/></div>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">{item.description}</p>
              <div className="mt-2 flex items-center justify-between"><span className={item.tone === "red" ? "rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700" : item.tone === "amber" ? "rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800" : "rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700"}>{item.tag}</span><span className="font-mono text-[9px] text-slate-400">{new Date(item.created_at).toLocaleDateString("en-NG")}</span></div>
            </Link>)}
            {!actions.length && <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800"><Clock3 className="mb-2" size={18}/>No pending action items for your role.</div>}
          </div>
        </aside>
      </section>

      <section><div className="mb-3 flex items-end justify-between"><div><h2 className="font-semibold text-slate-900">Workspace modules</h2><p className="mt-1 text-xs text-slate-500">Open the areas available to your staff role.</p></div></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {workAreas.map((area) => {const Icon=area.icon;return <Link key={area.href} href={area.href} className="workspace-card group flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md"><span className="rounded-lg bg-amber-50 p-2.5 text-amber-800"><Icon size={18}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900">{area.title}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{area.desc}</span></span><ArrowUpRight size={15} className="mt-1 text-slate-400 group-hover:text-amber-700"/></Link>;})}
      </div></section>
    </div>
  );
}

export default function OperationsHome() {
  return <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white"/>}><OperationsContent/></Suspense>;
}
