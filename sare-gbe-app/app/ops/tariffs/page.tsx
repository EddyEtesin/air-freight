import { Suspense } from "react";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import TariffManager from "./tariff-manager";

async function TariffContent() {
  await io();
  const supabase = await supabaseServer();
  const [{ data: rates, error: rateError }, { data: zones }, { data: airports }, { data: carriers, error: carrierError }, { data: surcharges }, { data: pricingSettings, error: pricingSettingsError }] = await Promise.all([
    supabase.from("rate_cards").select("id,name,origin_zone_id,destination_zone_id,carrier_id,vat_rate,effective_from,effective_to,is_active,pricing_zones!rate_cards_origin_zone_id_fkey(code,name),destination:pricing_zones!rate_cards_destination_zone_id_fkey(code,name),carriers(code,name),weight_brackets(id,min_weight_kg,max_weight_kg,pricing_method,flat_fee,base_fee,per_kg_fee),rate_card_surcharges(surcharge_id)").order("created_at", { ascending: false }),
    supabase.from("pricing_zones").select("id,code,name,is_active").eq("is_active", true).order("code"),
    supabase.from("airport_hubs").select("id,iata_code,name,city,zone_id").eq("is_active", true).order("iata_code"),
    supabase.from("carriers").select("id,code,name,carrier_type,volumetric_divisor,use_platform_volumetric_divisor,rounding_increment_kg").eq("is_active", true).order("name"),
    supabase.from("surcharges").select("id,code,name,amount_ngn,percentage,is_percentage,is_required,is_active").eq("is_active", true).order("name"),
    supabase.from("platform_pricing_settings").select("default_volumetric_divisor").eq("singleton", true).single(),
  ]);

  return <TariffManager
    rates={(rates ?? []) as never[]}
    zones={zones ?? []}
    airports={airports ?? []}
    carriers={carriers ?? []}
    surcharges={surcharges ?? []}
    defaultVolumetricDivisor={Number(pricingSettings?.default_volumetric_divisor ?? 6000)}
    loadError={rateError?.message ?? carrierError?.message ?? pricingSettingsError?.message}
  />;
}

export default function TariffPage(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}><TariffContent/></Suspense>;
}
