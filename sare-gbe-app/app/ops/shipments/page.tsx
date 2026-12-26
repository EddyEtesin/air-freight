import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import ShipmentControl from "./shipment-control";

async function ShipmentControlContent({ searchParams }: { searchParams: Promise<{ awb?: string }> }) {
  await io();
  const { awb } = await searchParams;
  const normalizedAwb = (awb ?? "").replace(/\s+/g, "").toUpperCase();
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login?next=%2Fops%2Fshipments");

  const { data: profile } = await db.from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (!profile || !["ops_agent", "admin", "finance", "pricing_desk"].includes(profile.role)) {
    redirect("/ops");
  }

  const [{ data: shipments, error: shipmentError }, { data: airports, error: airportError }] = await Promise.all([
    db.from("shipments")
      .select("id,awb,rfq_id,origin_iata,destination_iata,carrier_id,flight_number,manifest_id,cargo_status,payment_status,operational_status,recipient_name,created_at,updated_at,carriers(name,code),flight_manifests(manifest_number,flight_number,status,departure_at,actual_arrival_at)")
      .order("updated_at", { ascending: false })
      .limit(300),
    db.from("airport_hubs")
      .select("iata_code,name,city,state")
      .eq("is_active", true)
      .order("iata_code"),
  ]);

  let shipmentRows = shipments ?? [];
  let awbLookupError: string | null = null;
  if (normalizedAwb && !shipmentRows.some((shipment) => shipment.awb.toUpperCase() === normalizedAwb)) {
    const { data: scannedShipment, error: scannedShipmentError } = await db.from("shipments")
      .select("id,awb,rfq_id,origin_iata,destination_iata,carrier_id,flight_number,manifest_id,cargo_status,payment_status,operational_status,recipient_name,created_at,updated_at,carriers(name,code),flight_manifests(manifest_number,flight_number,status,departure_at,actual_arrival_at)")
      .eq("awb", normalizedAwb)
      .maybeSingle();
    if (scannedShipment) {
      shipmentRows = [scannedShipment, ...shipmentRows];
    } else if (scannedShipmentError) {
      awbLookupError = scannedShipmentError.message;
    } else {
      awbLookupError = "No shipment was found for AWB " + normalizedAwb + ".";
    }
  }

  const shipmentIds = shipmentRows.map((shipment) => shipment.id);
  const { data: events, error: eventError } = shipmentIds.length
    ? await db.from("shipment_events")
        .select("id,event_no,shipment_id,event_type,event_label,event_description,public_description,location_iata,location_name,occurred_at,recorded_at,actor_name,actor_role,from_party_type,from_party_name,to_party_type,to_party_name,custody_confirmed,cargo_condition,package_count,evidence_path,signature_path,public_visible,source")
        .in("shipment_id", shipmentIds)
        .order("occurred_at", { ascending: false })
        .limit(1500)
    : { data: [], error: null };

  const loadError = shipmentError?.message ?? airportError?.message ?? eventError?.message ?? awbLookupError;
  const safeEvents = (events ?? []).map((event) => ({
    ...event,
    has_evidence: Boolean(event.evidence_path),
    has_signature: Boolean(event.signature_path),
    evidence_path: undefined,
    signature_path: undefined,
  }));

  return (
    <ShipmentControl
      shipments={shipmentRows as never[]}
      events={safeEvents as never[]}
      airports={airports ?? []}
      canRecord={profile.role === "ops_agent" || profile.role === "admin"}
      canOpenEvidence={["ops_agent", "finance", "admin"].includes(profile.role)}
      initialAwb={normalizedAwb}
      loadError={loadError}
    />
  );
}

export default function ShipmentControlPage({ searchParams }: { searchParams: Promise<{ awb?: string }> }) {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading shipment control...</div>}>
      <ShipmentControlContent searchParams={searchParams} />
    </Suspense>
  );
}
