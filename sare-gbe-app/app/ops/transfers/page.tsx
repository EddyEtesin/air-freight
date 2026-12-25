import { Suspense } from "react";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import TransfersManager from "./transfers-manager";

async function TransfersContent(){
  await io();
  const db=await supabaseServer();
  const [{data,error},{data:shipmentRows}] = await Promise.all([
    db.from("bank_transfers")
      .select("id,shipment_id,adjustment_invoice_id,transfer_ref,waybill_id,amount_ngn,receipt_path,status,review_note,created_at,adjustment_invoice:shipment_adjustment_invoices(invoice_number),shipments(awb,origin_iata,destination_iata)")
      .order("created_at",{ascending:false}),
    db.from("shipments").select("id,awb,origin_iata,destination_iata,payment_status,quoted_amount_ngn")
      .neq("payment_status","paid").order("created_at",{ascending:false}),
  ]);
  const openShipmentIds=new Set((data??[]).filter(t=>t.status==="pending_review"||t.status==="flagged").map(t=>t.shipment_id).filter(Boolean));
  const eligibleShipments=(shipmentRows??[]).filter(s=>!openShipmentIds.has(s.id));
  const storage=supabaseAdmin().storage;
  const rows=await Promise.all((data??[]).map(async row=>{
    const primary=await storage.from("payment-receipts").createSignedUrl(row.receipt_path,600);
    const legacy=primary.data?.signedUrl?null:await storage.from("receipts").createSignedUrl(row.receipt_path,600);
    return {...row,receipt_url:primary.data?.signedUrl??legacy?.data?.signedUrl??null};
  }));
  return <TransfersManager transfers={rows as never[]} eligibleShipments={eligibleShipments??[]} loadError={error?.message}/>;
}

export default function TransfersPage(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}><TransfersContent/></Suspense>;
}
