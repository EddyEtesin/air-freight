import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import RfqPricingWorkspace, { type CarrierChoice, type RfqRecord } from "./rfq-pricing";

async function RfqPricingContent() {
  await connection();
  const supabase = await supabaseServer();

  const [
    { data: requests, error: requestError },
    { data: carriers, error: carrierError },
  ] = await Promise.all([
    supabase
      .from("rfqs")
      .select("id,origin,destination,chargeable_kg,contact_email,contact_phone,details,created_at")
      .eq("status", "RFQ_SUBMITTED")
      .order("created_at", { ascending: true }),
    supabase
      .from("carriers")
      .select("id,code,name,carrier_type")
      .eq("is_active", true)
      .order("name"),
  ]);

  return (
    <RfqPricingWorkspace
      requests={(requests ?? []) as RfqRecord[]}
      carriers={(carriers ?? []) as CarrierChoice[]}
      loadError={requestError?.message ?? carrierError?.message ?? null}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading RFQ pricing workspace...</div>}>
      <RfqPricingContent />
    </Suspense>
  );
}
