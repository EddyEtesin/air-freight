import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import LegacyRequestsWorkspace from "./LegacyRequestsWorkspace";

async function Queue() {
  await connection();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("rfqs")
    .select("id, origin, destination, chargeable_kg, contact_email, contact_phone, details, status, created_at, quotes(total_kobo,valid_until), shipments(awb)")
    .in("status", [
      "RFQ_SUBMITTED","QUOTED","QUOTE_ACCEPTED","PAYMENT_VERIFYING","PAID_AND_BOOKED",
      "RECEIVED_TERMINAL","SCREENED_MANIFESTED","DEPARTED_ORIGIN","ARRIVED_DESTINATION",
      "OUT_FOR_DELIVERY","DELIVERED",
    ])
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    console.error("Legacy request workspace failed:", error.message);
    return <div className="workspace-card p-5 text-sm text-red-700">Could not load legacy requests.</div>;
  }

  return <LegacyRequestsWorkspace rows={data ?? []}/>;
}

export default function Page() {
  return <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white"/>}><Queue/></Suspense>;
}
