import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import CargoVerificationWorkspace from "./CargoVerificationWorkspace";

async function VerificationQueue() {
  await connection();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("rfqs")
    .select("id, origin, destination, contact_email, contact_phone, chargeable_kg, estimated_actual_kg, estimated_volumetric_kg, details, pricing_snapshot, payments(method,status)")
    .eq("requires_weight_verification", true)
    .eq("cargo_verification_status", "awaiting_intake")
    .eq("status", "QUOTE_ACCEPTED")
    .is("archived_at", null)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Cargo verification queue failed:", error.message);
    return <div className="workspace-card p-5 text-sm text-red-700">We could not load the cargo verification queue.</div>;
  }

  return <CargoVerificationWorkspace rows={(data ?? []) as unknown as Parameters<typeof CargoVerificationWorkspace>[0]["rows"]}/>;
}

export default function Page() {
  return <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white"/>}><VerificationQueue/></Suspense>;
}
