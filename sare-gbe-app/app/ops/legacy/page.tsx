import { supabaseServer } from "@/lib/supabase";
import LegacyRequestsManager from "./legacy-manager";

export const dynamic="force-dynamic";

export default async function LegacyPage(){
  const db=await supabaseServer();
  const [{data:requests,error},{data:airports}]=await Promise.all([
    db.from("legacy_requests").select("*").order("created_at",{ascending:false}),
    db.from("airport_hubs").select("iata_code,city").eq("is_active",true).order("iata_code"),
  ]);
  return <LegacyRequestsManager requests={requests??[]} airports={airports??[]} loadError={error?.message}/>;
}
