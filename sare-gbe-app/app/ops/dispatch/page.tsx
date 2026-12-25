import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import DispatchWorkspace from "./DispatchWorkspace";

async function DispatchPageContent() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please sign in.</p>;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["ops_agent", "admin"].includes(profile.role)) {
    return <div role="alert" className="workspace-card p-5 text-sm text-red-700">You do not have permission to view flight dispatch.</div>;
  }

  const db = supabaseAdmin();
  const [manifestResult, carrierResult, itemResult, availableResult, terminalResult, movementResult] = await Promise.all([
    db.from("flight_manifests").select("*").order("departure_at", { ascending: true }),
    db.from("air_freight_carriers").select("id,name,code").eq("active", true).order("name"),
    db.from("manifest_items").select("manifest_id,rfq_id"),
    db.from("rfqs").select("id,origin,destination,chargeable_kg,requires_weight_verification,cargo_verification_status,shipments(awb),weight_adjustments(verified_actual_kg,status,created_at)")
      .eq("status", "RECEIVED_TERMINAL").is("archived_at", null).order("created_at", { ascending: true }),
    db.from("rfqs").select("id,origin,destination,status,shipments(awb,flight_number)")
      .eq("status", "PAID_AND_BOOKED").is("archived_at", null).order("created_at", { ascending: true }),
    db.from("rfqs").select("id,origin,destination,status,shipments(awb,flight_number)")
      .in("status", ["DEPARTED_ORIGIN","ARRIVED_DESTINATION","OUT_FOR_DELIVERY"])
      .is("archived_at", null).order("created_at", { ascending: true }),
  ]);

  const errors = [manifestResult.error,carrierResult.error,itemResult.error,availableResult.error,terminalResult.error,movementResult.error].filter(Boolean);
  if (errors.length) {
    console.error("Dispatch workspace query failed:", errors.map((e)=>e?.message));
    return <div className="workspace-card p-5 text-sm text-red-700">Could not load the flight dispatch workspace.</div>;
  }

  const manifestItems = itemResult.data ?? [];
  const manifestRfqIds = new Set(manifestItems.map((item)=>item.rfq_id));
  const relationOne = <T,>(value:T|T[]|null|undefined):T|null => Array.isArray(value) ? value[0]??null : value??null;

  const unassigned = (availableResult.data ?? [])
    .filter((row)=>!manifestRfqIds.has(row.id))
    .flatMap((row)=>{
      const adjustmentRows = Array.isArray(row.weight_adjustments) ? row.weight_adjustments : row.weight_adjustments ? [row.weight_adjustments] : [];
      const adjustment = adjustmentRows.filter((item)=>item.status==="settled")
        .sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime())[0];
      const shipment = relationOne(row.shipments);
      const requiresVerification = row.requires_weight_verification === true;
      if (!shipment?.awb) return [];
      if (requiresVerification && (row.cargo_verification_status !== "completed" || !adjustment || adjustment.verified_actual_kg == null)) return [];
      const payloadWeight = adjustment?.verified_actual_kg == null ? Number(row.chargeable_kg) : Number(adjustment.verified_actual_kg);
      if (!Number.isFinite(payloadWeight) || payloadWeight <= 0) return [];
      return [{id:row.id,origin:row.origin,destination:row.destination,awb:shipment.awb,verified_actual_kg:payloadWeight}];
    });

  const [manifestRfqs, adjustments, shipments] = manifestRfqIds.size ? await Promise.all([
    db.from("rfqs").select("id,origin,destination,chargeable_kg,requires_weight_verification").in("id",[...manifestRfqIds]),
    db.from("weight_adjustments").select("rfq_id,verified_actual_kg,status").in("rfq_id",[...manifestRfqIds]).eq("status","settled"),
    db.from("shipments").select("rfq_id,awb").in("rfq_id",[...manifestRfqIds]),
  ]) : [{data:[]},{data:[]},{data:[]}];

  const manifestRows = (manifestResult.data ?? []).map((manifest)=>{
    const items = manifestItems.filter((item)=>item.manifest_id===manifest.id).flatMap((item)=>{
      const rfq = (manifestRfqs.data??[]).find((row)=>row.id===item.rfq_id);
      const adjustment = (adjustments.data??[]).find((row)=>row.rfq_id===item.rfq_id);
      const shipment = (shipments.data??[]).find((row)=>row.rfq_id===item.rfq_id);
      if (!rfq || (rfq.requires_weight_verification === true && !adjustment)) return [];
      const payloadWeight = adjustment?.verified_actual_kg == null ? Number(rfq.chargeable_kg) : Number(adjustment.verified_actual_kg);
      if (!Number.isFinite(payloadWeight) || payloadWeight <= 0) return [];
      return [{rfq_id:item.rfq_id,origin:rfq.origin,destination:rfq.destination,awb:shipment?.awb??null,verified_actual_kg:payloadWeight}];
    });
    return {...manifest,items};
  });

  const shipmentRow = (row:NonNullable<typeof terminalResult.data>[number])=>{
    const shipment=relationOne(row.shipments);
    return {id:row.id,origin:row.origin,destination:row.destination,status:row.status,awb:shipment?.awb??null,flight_number:shipment?.flight_number??null};
  };

  return <DispatchWorkspace
    manifests={manifestRows as unknown as Parameters<typeof DispatchWorkspace>[0]["manifests"]}
    carriers={carrierResult.data??[]}
    unassigned={unassigned}
    terminalQueue={(terminalResult.data??[]).map(shipmentRow)}
    movementQueue={(movementResult.data??[]).map(shipmentRow)}
  />;
}

export default function Dispatch() {
  return <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-xl border border-slate-200 bg-white"/>}><DispatchPageContent/></Suspense>;
}
