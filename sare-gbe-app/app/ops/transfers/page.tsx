import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import TransfersManager from "./transfers-manager";

export const dynamic="force-dynamic";

export default async function TransfersPage(){
  const db=await supabaseServer();
  const {data,error}=await db.from("bank_transfers")
    .select("id,transfer_ref,waybill_id,amount_ngn,receipt_path,status,review_note,created_at,shipments(awb,origin_iata,destination_iata)")
    .order("created_at",{ascending:false});
  const rows=await Promise.all((data??[]).map(async row=>{
    const result=await supabaseAdmin().storage.from("payment-receipts").createSignedUrl(row.receipt_path,600);
    return {...row,receipt_url:result.data?.signedUrl??null};
  }));
  return <TransfersManager transfers={rows as never[]} loadError={error?.message}/>;
}
