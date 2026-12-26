import { Suspense } from "react";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import DispatchManager from "./dispatch-manager";

async function DispatchContent(){
  await io();
  const db=await supabaseServer();
  const [{data:flights,error},{data:cargo},{data:carriers},{data:airports}]=await Promise.all([
    db.from("flight_manifests").select("id,manifest_number,carrier_id,flight_number,origin_iata,destination_iata,departure_at,ground_handler,payload_capacity_kg,status,actual_arrival_at,arrival_note,carriers(name,code),manifest_items(id,shipment_id,shipments(id,awb,verified_chargeable_weight_kg,declared_chargeable_weight_kg,cargo_status,payment_status))").order("departure_at",{ascending:true}),
    db.from("shipments").select("id,awb,origin_iata,destination_iata,verified_chargeable_weight_kg,declared_chargeable_weight_kg,cargo_status,payment_status").eq("cargo_status","verified").eq("payment_status","paid").is("manifest_id",null).order("created_at",{ascending:true}),
    db.from("carriers").select("id,name,code").eq("is_active",true).order("name"),
    db.from("airport_hubs").select("iata_code,city").eq("is_active",true).order("iata_code"),
  ]);
  const shipmentIds=(flights??[]).flatMap((flight)=>((flight.manifest_items??[]) as {shipment_id:string}[]).map((item)=>item.shipment_id));
  const {data:handoverEvents}=shipmentIds.length
    ? await db.from("shipment_events").select("shipment_id").in("shipment_id",shipmentIds).eq("event_type","handover_to_airline").eq("custody_confirmed",true)
    : {data:[]};
  const airlineHandoverShipmentIds=[...new Set((handoverEvents??[]).map((event)=>event.shipment_id))];
  return <DispatchManager flights={(flights??[]) as never[]} cargo={cargo??[]} carriers={carriers??[]} airports={airports??[]} airlineHandoverShipmentIds={airlineHandoverShipmentIds} loadError={error?.message}/>;
}

export default function DispatchPage(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}><DispatchContent/></Suspense>;
}
