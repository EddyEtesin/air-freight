"use client";

import { useMemo, useState } from "react";
import { Activity, ArrowDownRight, BarChart3, Coins, Package, Route } from "lucide-react";

export type RouteActivityRow = {
  activity_date: string;
  origin_iata: string;
  destination_iata: string;
  shipment_count: number;
  revenue_ngn: number;
};

type RouteSummary = {
  key: string;
  origin_iata: string;
  destination_iata: string;
  shipment_count: number;
  revenue_ngn: number;
};

type Metric = "shipments" | "revenue";

const formatMoney = (amount: number) =>
  "₦" + amount.toLocaleString("en-NG", { maximumFractionDigits: 0 });

const formatCompactMoney = (amount: number) => {
  if (amount >= 1_000_000) return "₦" + (amount / 1_000_000).toFixed(1) + "m";
  if (amount >= 10_000) return "₦" + (amount / 1_000).toFixed(0) + "k";
  if (amount >= 1_000) return "₦" + (amount / 1_000).toFixed(1) + "k";
  return amount === 0 ? "₦0" : formatMoney(amount);
};

function dateLabel(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

export default function RoutePerformance({
  rows,
  dayKeys,
  loadError,
}: {
  rows: RouteActivityRow[];
  dayKeys: string[];
  loadError?: string;
}) {
  const [metric, setMetric] = useState<Metric>("shipments");
  const [selectedRoute, setSelectedRoute] = useState("all");

  const routeSummaries = useMemo(() => {
    const grouped = new Map<string, RouteSummary>();
    for (const row of rows) {
      const key = row.origin_iata + "-" + row.destination_iata;
      const current = grouped.get(key) ?? {
        key,
        origin_iata: row.origin_iata,
        destination_iata: row.destination_iata,
        shipment_count: 0,
        revenue_ngn: 0,
      };
      current.shipment_count += Number(row.shipment_count ?? 0);
      current.revenue_ngn += Number(row.revenue_ngn ?? 0);
      grouped.set(key, current);
    }
    return [...grouped.values()];
  }, [rows]);

  const visibleRows = useMemo(
    () => selectedRoute === "all"
      ? rows
      : rows.filter((row) => row.origin_iata + "-" + row.destination_iata === selectedRoute),
    [rows, selectedRoute],
  );

  const visibleRoutes = useMemo(
    () => selectedRoute === "all"
      ? routeSummaries
      : routeSummaries.filter((route) => route.key === selectedRoute),
    [routeSummaries, selectedRoute],
  );

  const totals = useMemo(() => visibleRows.reduce(
    (result, row) => ({
      shipments: result.shipments + Number(row.shipment_count ?? 0),
      revenue: result.revenue + Number(row.revenue_ngn ?? 0),
    }),
    { shipments: 0, revenue: 0 },
  ), [visibleRows]);

  const allTotals = useMemo(() => rows.reduce(
    (result, row) => ({
      shipments: result.shipments + Number(row.shipment_count ?? 0),
      revenue: result.revenue + Number(row.revenue_ngn ?? 0),
    }),
    { shipments: 0, revenue: 0 },
  ), [rows]);

  const allVolumeLeader = [...routeSummaries].sort((a, b) => b.shipment_count - a.shipment_count)[0];
  const allRevenueLeader = [...routeSummaries].sort((a, b) => b.revenue_ngn - a.revenue_ngn)[0];
  const daySeries = dayKeys.map((date) => {
    const dayRows = visibleRows.filter((row) => row.activity_date === date);
    return {
      date,
      shipments: dayRows.reduce((sum, row) => sum + Number(row.shipment_count ?? 0), 0),
      revenue: dayRows.reduce((sum, row) => sum + Number(row.revenue_ngn ?? 0), 0),
    };
  });

  const values = daySeries.map((day) => metric === "shipments" ? day.shipments : day.revenue);
  const maxValue = Math.max(1, ...values);
  const sortedRoutes = [...visibleRoutes].sort((a, b) =>
    metric === "shipments" ? b.shipment_count - a.shipment_count : b.revenue_ngn - a.revenue_ngn,
  );
  const activeRoutes = routeSummaries.length;
  const selectedRouteLabel = selectedRoute === "all"
    ? "All routes"
    : selectedRoute.replace("-", " → ");

  let story = "There is no shipment or confirmed-payment activity recorded in this seven-day window.";
  if (selectedRoute !== "all") {
    story = selectedRouteLabel + " recorded " + totals.shipments.toLocaleString("en-NG") +
      " shipments created and " + formatMoney(totals.revenue) + " in confirmed revenue during this period.";
  } else if (allTotals.shipments > 0 && allTotals.revenue > 0 && allVolumeLeader && allRevenueLeader) {
    story = allVolumeLeader.key === allRevenueLeader.key
      ? allVolumeLeader.key.replace("-", " → ") + " leads both shipment volume (" +
        allVolumeLeader.shipment_count + ") and confirmed revenue (" + formatMoney(allRevenueLeader.revenue_ngn) + ")."
      : allVolumeLeader.key.replace("-", " → ") + " leads shipment volume with " +
        allVolumeLeader.shipment_count + " shipments. " + allRevenueLeader.key.replace("-", " → ") +
        " leads confirmed revenue with " + formatMoney(allRevenueLeader.revenue_ngn) + ".";
  } else if (allTotals.shipments > 0 && allVolumeLeader) {
    story = allTotals.shipments.toLocaleString("en-NG") + " shipments were created across " +
      activeRoutes + " routes. " + allVolumeLeader.key.replace("-", " → ") +
      " carried the highest volume with " + allVolumeLeader.shipment_count + ".";
  } else if (allTotals.revenue > 0 && allRevenueLeader) {
    story = formatMoney(allTotals.revenue) + " in confirmed revenue was recorded across " +
      activeRoutes + " routes. " + allRevenueLeader.key.replace("-", " → ") +
      " generated the highest amount at " + formatMoney(allRevenueLeader.revenue_ngn) + ".";
  }

  const hasSelectedData = totals.shipments > 0 || totals.revenue > 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#E9E5F0] bg-white shadow-[0_4px_18px_rgba(76,29,149,.045)]">
      <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.17em] text-[#6D28D9]">
              <Activity size={13} /> Route intelligence
            </div>
            <h2 className="mt-2 text-lg font-bold tracking-tight text-slate-950 sm:text-xl">Shipment flow & confirmed revenue</h2>
            <p className="mt-1 text-xs text-slate-500">Seven-day operating picture · figures grouped by the date each event was recorded.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD6FE] bg-[#F3E8FF] px-2.5 py-1.5 text-[10px] font-semibold text-[#5B21B6]">
            <span className="size-1.5 rounded-full bg-[#6D28D9]" /> Last 7 days
          </span>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-fit rounded-xl bg-[#F8F7FC] p-1" aria-label="Choose chart metric">
            <button
              type="button"
              aria-pressed={metric === "shipments"}
              onClick={() => setMetric("shipments")}
              className={"inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition " + (metric === "shipments" ? "bg-white text-[#5B21B6] shadow-sm ring-1 ring-[#E9E5F0]" : "text-slate-500 hover:text-slate-800")}
            >
              <Package size={14} /> Shipment volume
            </button>
            <button
              type="button"
              aria-pressed={metric === "revenue"}
              onClick={() => setMetric("revenue")}
              className={"inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition " + (metric === "revenue" ? "bg-white text-[#5B21B6] shadow-sm ring-1 ring-[#E9E5F0]" : "text-slate-500 hover:text-slate-800")}
            >
              <Coins size={14} /> Revenue
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            Route
            <select
              value={selectedRoute}
              onChange={(event) => setSelectedRoute(event.target.value)}
              className="min-h-10 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-[#6D28D9] focus:ring-2 focus:ring-[#F3E8FF]"
            >
              <option value="all">All routes</option>
              {routeSummaries.map((route) => (
                <option key={route.key} value={route.key}>{route.origin_iata} → {route.destination_iata}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {loadError && (
        <div className="mx-5 mt-4 rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-700 sm:mx-6">
          Route activity could not be loaded: {loadError}
        </div>
      )}

      <div className="grid gap-3 px-5 py-5 sm:grid-cols-3 sm:px-6">
        <article className="rounded-xl bg-[#F8F7FC] p-4">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            <Package size={13} /> Shipments created
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#4C1D95]">{totals.shipments.toLocaleString("en-NG")}</p>
          <p className="mt-1 text-[10px] text-slate-400">{selectedRoute === "all" ? "Across all active routes" : "On the selected route"}</p>
        </article>
        <article className="rounded-xl bg-[#F8F7FC] p-4">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            <Coins size={13} /> Confirmed revenue
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#4C1D95]">{formatMoney(totals.revenue)}</p>
          <p className="mt-1 text-[10px] text-slate-400">Payments confirmed in this period</p>
        </article>
        <article className="rounded-xl bg-[#F8F7FC] p-4">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            <Route size={13} /> Routes with activity
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#4C1D95]">{visibleRoutes.length}</p>
          <p className="mt-1 text-[10px] text-slate-400">{selectedRoute === "all" ? "Routes with a shipment or payment event" : "One selected route"}</p>
        </article>
      </div>

      <div className="grid gap-5 px-5 pb-5 sm:px-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(250px,.9fr)]">
        <div className="min-w-0 rounded-xl border border-slate-100 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{metric === "shipments" ? "Daily shipments created" : "Daily confirmed revenue"}</h3>
              <p className="mt-1 text-[11px] text-slate-500">{selectedRouteLabel} · compare each day in the period</p>
            </div>
            <span className="rounded-lg bg-[#F3E8FF] px-2.5 py-1.5 text-[10px] font-semibold text-[#5B21B6]">
              {metric === "shipments" ? totals.shipments.toLocaleString("en-NG") + " shipments" : formatMoney(totals.revenue)}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-7 gap-2 sm:gap-3" role="img" aria-label={metric === "shipments" ? "Seven-day chart of shipments created" : "Seven-day chart of confirmed revenue"}>
            {daySeries.map((day) => {
              const value = metric === "shipments" ? day.shipments : day.revenue;
              const barHeight = value > 0 ? Math.max(5, (value / maxValue) * 100) : 0;
              return (
                <div key={day.date} className="min-w-0 text-center" title={dateLabel(day.date) + ": " + (metric === "shipments" ? value + " shipments" : formatMoney(value))}>
                  <p className="mb-2 truncate text-[9px] font-semibold tabular-nums text-slate-500 sm:text-[10px]">
                    {metric === "shipments" ? (value || "0") : formatCompactMoney(value)}
                  </p>
                  <div className="flex h-28 items-end justify-center rounded-lg bg-[#F8F7FC] px-1.5 pb-1.5">
                    <div
                      className={"w-full max-w-9 rounded-md transition-all duration-300 " + (metric === "shipments" ? "bg-[#8B5CF6]" : "bg-[#6D28D9]")}
                      style={{ height: barHeight + "%" }}
                    />
                  </div>
                  <p className="mt-2 text-[9px] font-medium text-slate-400 sm:text-[10px]">{dateLabel(day.date)}</p>
                </div>
              );
            })}
          </div>

          {!hasSelectedData && (
            <div className="mt-4 rounded-xl border border-dashed border-[#DDD6FE] bg-[#FBF9FF] px-4 py-5 text-center">
              <BarChart3 size={20} className="mx-auto text-[#8B5CF6]" />
              <p className="mt-2 text-xs font-semibold text-slate-700">No activity for this selection</p>
              <p className="mt-1 text-[10px] leading-5 text-slate-500">Choose another route or check again when shipments and payments have been recorded.</p>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <span className="inline-flex items-center gap-2 text-[10px] text-slate-500">
              <span className={"size-2 rounded-sm " + (metric === "shipments" ? "bg-[#8B5CF6]" : "bg-[#6D28D9]")} />
              {metric === "shipments" ? "Shipments recorded by creation date" : "Revenue recorded when payment is confirmed"}
            </span>
            {selectedRoute !== "all" && (
              <button type="button" onClick={() => setSelectedRoute("all")} className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6D28D9] hover:text-[#4C1D95]">
                <ArrowDownRight size={12} className="rotate-[-45deg]" /> Clear route filter
              </button>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-100 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Route performance</h3>
              <p className="mt-1 text-[11px] text-slate-500">Select a route to isolate its daily trend.</p>
            </div>
            <span className="rounded-lg bg-[#F8F7FC] px-2 py-1 text-[10px] text-slate-500">{sortedRoutes.length} routes</span>
          </div>

          <div className="mt-4 space-y-2">
            {sortedRoutes.length ? sortedRoutes.map((route) => {
              const isSelected = selectedRoute === route.key;
              const volumeShare = allTotals.shipments > 0 ? (route.shipment_count / allTotals.shipments) * 100 : 0;
              const metricValue = metric === "shipments" ? route.shipment_count : route.revenue_ngn;
              const routeMax = Math.max(1, ...sortedRoutes.map((item) => metric === "shipments" ? item.shipment_count : item.revenue_ngn));
              return (
                <button
                  key={route.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedRoute(isSelected ? "all" : route.key)}
                  className={"w-full rounded-xl border p-3 text-left transition " + (isSelected ? "border-[#C4B5FD] bg-[#FBF9FF]" : "border-slate-100 hover:border-[#DDD6FE] hover:bg-[#FCFBFE]")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-800">{route.origin_iata} → {route.destination_iata}</span>
                    <span className="text-[10px] font-semibold text-[#6D28D9]">{metric === "shipments" ? metricValue + " shipments" : formatMoney(metricValue)}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-[#8B5CF6] transition-all duration-300" style={{ width: (metricValue / routeMax) * 100 + "%" }} />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[9px] text-slate-400">
                    <span>{route.shipment_count} shipments · {volumeShare.toFixed(0)}% of volume</span>
                    <span>{formatMoney(route.revenue_ngn)}</span>
                  </div>
                </button>
              );
            }) : (
              <p className="rounded-xl border border-dashed border-slate-200 px-3 py-8 text-center text-xs leading-5 text-slate-400">
                Route comparisons will appear when a shipment or confirmed payment is recorded.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mx-5 mb-5 rounded-xl border border-[#E9DDFB] bg-[#FBF9FF] px-4 py-3.5 sm:mx-6">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#6D28D9]">
          <Activity size={12} /> What the figures show
        </div>
        <p className="mt-1.5 text-xs leading-6 text-slate-700">{story}</p>
        <p className="mt-1 text-[10px] leading-5 text-slate-400">
          Volume is based on shipment creation date. Revenue is based on confirmed payment date, including matched shipment-linked bank transfers. These are separate events and may fall on different days.
        </p>
      </div>
    </section>
  );
}
