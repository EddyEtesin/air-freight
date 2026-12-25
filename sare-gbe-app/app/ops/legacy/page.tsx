import { Suspense } from "react";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import LegacyRequestsManager from "./legacy-manager";

async function LegacyContent(){
  await io();
  const db=await supabaseServer();
  const [{data:requests,error},{data:airports}]=await Promise.all([
    db.from("legacy_requests").select("*").order("created_at",{ascending:false}),
    db.from("airport_hubs").select("iata_code,city").eq("is_active",true).order("iata_code"),
  ]);
  return <LegacyRequestsManager requests={requests??[]} airports={airports??[]} loadError={error?.message}/>;
}

export default function LegacyPage(){
  return <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading operations data...</div>}><LegacyContent/></Suspense>;
}
