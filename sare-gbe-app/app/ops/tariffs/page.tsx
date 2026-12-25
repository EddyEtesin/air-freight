import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import TariffManagerWorkspace from "./TariffManagerWorkspace";

async function TariffManager() {
  await connection();
  const supabase = await supabaseServer();

  const [zones, hubs, carriers, cards, brackets, surcharges] = await Promise.all([
    supabase.from("air_freight_zones").select("*").order("code"),
    supabase.from("air_freight_hubs").select("*").order("hub_code"),
    supabase.from("air_freight_carriers").select("*").order("name"),
    supabase.from("air_freight_rate_cards").select("*").order("origin_zone_code"),
    supabase.from("air_freight_weight_brackets").select("*").order("minimum_kg"),
    supabase.from("air_freight_surcharges").select("*").order("label"),
  ]);

  const failed = [zones.error, hubs.error, carriers.error, cards.error, brackets.error, surcharges.error]
    .some(Boolean);

  if (failed) {
    console.error("Tariff workspace data load failed:", {
      zones: zones.error?.message,
      hubs: hubs.error?.message,
      carriers: carriers.error?.message,
      cards: cards.error?.message,
      brackets: brackets.error?.message,
      surcharges: surcharges.error?.message,
    });
    return (
      <div className="workspace-card p-6">
        <h1 className="text-xl font-bold text-slate-950">Tariff manager</h1>
        <p role="alert" className="mt-2 text-sm text-red-700">
          We could not load all tariff configuration. Refresh the page or contact an administrator.
        </p>
      </div>
    );
  }

  return (
    <TariffManagerWorkspace
      zones={zones.data ?? []}
      hubs={hubs.data ?? []}
      carriers={carriers.data ?? []}
      cards={cards.data ?? []}
      brackets={brackets.data ?? []}
      surcharges={surcharges.data ?? []}
    />
  );
}

export default function Page() {
  return <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" aria-label="Loading tariff manager"/>}><TariffManager/></Suspense>;
}
