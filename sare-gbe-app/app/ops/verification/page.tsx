import { Suspense } from "react";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import CargoVerificationManager from "./verification-manager";

async function VerificationContent(){
  await io();
  const db=await supabaseServer();
  const [{data:shipments,error},{data:{user}},{data:carriers}]=await Promise.all([
    db.from("shipments").select("id,awb,origin_iata,destination_iata,carrier_id,declared_weight_kg,declared_length_cm,declared_width_cm,declared_height_cm,declared_chargeable_weight_kg,verified_weight_kg,verified_length_cm,verified_width_cm,verified_height_cm,verified_chargeable_weight_kg,cargo_status,payment_status,adjustment_amount_ngn,shipment_adjustment_invoices(id,invoice_number,amount_ngn,status,bank_transfers(id,status,transfer_ref)),carriers(name,code)")
      .in("cargo_status",["awaiting_verification","held"]).order("created_at",{ascending:true}),
    db.auth.getUser(),
    db.from("carriers").select("id,name,code").eq("is_active",true).order("name"),
  ]);
  const shipmentIds=(shipments??[]).map((shipment)=>shipment.id);
  const {data:originReceipts}=shipmentIds.length
    ? await db.from("shipment_events").select("shipment_id").in("shipment_id",shipmentIds).eq("event_type","cargo_received_origin")
    : {data:[]};
  const {data:profile}=user?await db.from("profiles").select("role").eq("id",user.id).single():{data:null};
  return <CargoVerificationManager shipments={(shipments??[]) as never[]} carriers={carriers??[]} originReceiptShipmentIds={[...new Set((originReceipts??[]).map((event)=>event.shipment_id))]} canSettle={profile?.role==="finance"||profile?.role==="admin"} canVerify={profile?.role==="ops_agent"||profile?.role==="admin"} loadError={error?.message}/>;
}

export default function VerificationPage(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}><VerificationContent/></Suspense>;
}
