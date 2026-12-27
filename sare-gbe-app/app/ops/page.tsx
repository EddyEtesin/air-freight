import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { ArrowDownRight, Clock3, PackageCheck, ReceiptText, Wallet } from "lucide-react";
import { supabaseServer } from "@/lib/supabase";
import RoutePerformance, { type RouteActivityRow } from "./route-performance";

const kpis = [
  { key: "active_shipments", label: "Active shipments", icon: PackageCheck, hint: "Currently in the network" },
  { key: "pending_cargo_verification", label: "Pending cargo verification", icon: Clock3, hint: "Awaiting terminal check-in" },
  { key: "unreconciled_transfers", label: "Unreconciled transfers", icon: Wallet, hint: "Awaiting finance review" },
  { key: "todays_air_freight_revenue_ngn", label: "Today's air-freight revenue", icon: ReceiptText, hint: "Confirmed payments today", money: true },
] as const;

const money = (amount: number) =>
  "₦" + amount.toLocaleString("en-NG", { maximumFractionDigits: 2 });

function lastSevenDateKeys() {
  const today = new Date();
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 6 + index));
    return date.toISOString().slice(0, 10);
  });
}

async function OverviewContent() {
  await io();
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  const { data: profile } = user
    ? await db.from("profiles").select("role").eq("id", user.id).single()
    : { data: null };
  const canReviewTransfers = profile?.role === "finance" || profile?.role === "admin";

  const [{ data: metrics }, { data: cargo }, { data: transfers }, { data: routes, error: routeError }] = await Promise.all([
    db.from("dashboard_kpis_today").select("*").maybeSingle(),
    db.from("shipments")
      .select("id,awb,origin_iata,destination_iata,declared_weight_kg,created_at")
      .in("cargo_status", ["awaiting_verification", "held"])
      .order("created_at", { ascending: false })
      .limit(5),
    canReviewTransfers
      ? db.from("bank_transfers")
          .select("id,transfer_ref,waybill_id,amount_ngn,created_at")
          .in("status", ["pending_review", "flagged"])
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
    db.from("dashboard_route_activity_7d")
      .select("activity_date,origin_iata,destination_iata,shipment_count,revenue_ngn")
      .order("activity_date", { ascending: true }),
  ]);

  const routeRows: RouteActivityRow[] = (routes ?? []).map((row) => ({
    activity_date: String(row.activity_date),
    origin_iata: String(row.origin_iata ?? ""),
    destination_iata: String(row.destination_iata ?? ""),
    shipment_count: Number(row.shipment_count ?? 0),
    revenue_ngn: Number(row.revenue_ngn ?? 0),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">Operations workspace</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Operations overview</h1>
          <p className="mt-1 text-sm text-slate-500">A live view of cargo movement, terminal checks and payment reconciliation.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
          <span className="size-1.5 rounded-full bg-emerald-500" /> Operational
        </span>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((item) => {
          const { key, label, icon: Icon, hint } = item;
          const value = Number(metrics?.[key] ?? 0);
          const formatMoney = "money" in item && item.money;
          return (
            <article key={key} className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500">{label}</p>
                <span className="grid size-9 place-items-center rounded-lg bg-slate-50 text-slate-500"><Icon size={17} /></span>
              </div>
              <p className="mt-4 font-mono text-2xl font-semibold tabular-nums text-slate-950">
                {formatMoney ? money(value) : value.toLocaleString("en-NG")}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
            </article>
          );
        })}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)]">
        <div className="min-w-0">
          <RoutePerformance rows={routeRows} dayKeys={lastSevenDateKeys()} loadError={routeError?.message} />
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,41,.04)]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-900">Action required</h2>
              <p className="mt-1 text-xs text-slate-500">Most recent items in pending queues</p>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700">
              {(cargo?.length ?? 0) + (transfers?.length ?? 0)} open
            </span>
          </div>
          <div className="mt-4 space-y-3">
            {(cargo ?? []).slice(0, 3).map((shipment) => (
              <Link key={shipment.id} href="/ops/verification" className="flex items-start gap-3 border-b border-slate-100 pb-3">
                <span className="mt-1 size-2 rounded-full bg-amber-500" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-xs font-semibold">{shipment.awb}</span>
                  <span className="mt-1 block text-[11px] text-slate-500">
                    {shipment.origin_iata} → {shipment.destination_iata} · {shipment.declared_weight_kg} kg
                  </span>
                </span>
                <ArrowDownRight size={14} className="text-slate-300" />
              </Link>
            ))}
            {(transfers ?? []).slice(0, 3).map((transfer) => (
              <Link key={transfer.id} href="/ops/transfers" className="flex items-start gap-3 border-b border-slate-100 pb-3">
                <span className="mt-1 size-2 rounded-full bg-orange-500" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-xs font-semibold">{transfer.transfer_ref}</span>
                  <span className="mt-1 block text-[11px] text-slate-500">
                    {transfer.waybill_id ?? "No waybill"} · {money(Number(transfer.amount_ngn))}
                  </span>
                </span>
                <ArrowDownRight size={14} className="text-slate-300" />
              </Link>
            ))}
            {!cargo?.length && !transfers?.length && (
              <p className="py-8 text-center text-xs text-slate-400">No pending actions at the moment.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}>
      <OverviewContent />
    </Suspense>
  );
}
