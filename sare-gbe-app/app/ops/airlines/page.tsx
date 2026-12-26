import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { supabaseServer } from "@/lib/supabase";
import AirlineManager from "./airline-manager";

async function AirlineManagementContent() {
  await io();
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk", "admin"].includes(profile.role)) redirect("/ops");

  const [
    { data: carriers, error: carrierError },
    { data: airports, error: airportError },
    { data: contacts, error: contactError },
    { data: tariffs, error: tariffError },
    { data: documents, error: documentError },
  ] = await Promise.all([
    db.from("carriers")
      .select("id,code,name,carrier_type,is_active,legal_name,iata_airline_code,icao_code,country_code,website_url,cargo_account_reference,contract_reference,settlement_terms,commercial_notes")
      .eq("carrier_type", "airline")
      .order("name"),
    db.from("airport_hubs")
      .select("iata_code,name,city,state")
      .eq("is_active", true)
      .order("iata_code"),
    db.from("carrier_contacts")
      .select("id,carrier_id,contact_type,contact_name,job_title,email,phone,station_iata,notes,is_primary")
      .eq("is_active", true)
      .order("contact_name"),
    db.from("carrier_tariffs")
      .select("id,carrier_id,tariff_name,rate_reference,origin_iata,destination_iata,commodity,service_level,rate_type,currency,minimum_charge,vat_included,effective_from,effective_to,status,source_reference,approval_note,carrier_tariff_brackets(id,rate_class,min_weight_kg,max_weight_kg,pricing_method,flat_fee,base_fee,per_kg_fee,minimum_charge,notes),carrier_surcharges(id,code,name,calculation_basis,amount,currency,minimum_amount,maximum_amount,is_mandatory,conditions)")
      .order("created_at", { ascending: false }),
    db.from("carrier_documents")
      .select("id,carrier_id,tariff_id,document_type,document_name,original_file_name,file_size_bytes,source_reference,received_on,effective_from,effective_to,verification_status,verification_note,notes,carriers(name,code)")
      .order("created_at", { ascending: false }),
  ]);

  const loadError = carrierError?.message ?? airportError?.message ?? contactError?.message
    ?? tariffError?.message ?? documentError?.message;

  return (
    <AirlineManager
      carriers={(carriers ?? []) as never[]}
      airports={airports ?? []}
      contacts={(contacts ?? []) as never[]}
      tariffs={(tariffs ?? []) as never[]}
      documents={(documents ?? []) as never[]}
      isAdmin={profile.role === "admin"}
      loadError={loadError}
    />
  );
}

export default function AirlineManagementPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading airline commercial records...</div>}>
      <AirlineManagementContent />
    </Suspense>
  );
}
