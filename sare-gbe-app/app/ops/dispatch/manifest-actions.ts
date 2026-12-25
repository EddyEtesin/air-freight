"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { HUBS } from "@/lib/validations";

function back(message: string): never {
  redirect("/ops/dispatch?message=" + encodeURIComponent(message));
}

async function authorisedDispatcher() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/staff/sign-in");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["ops_agent", "admin"].includes(profile.role)) redirect("/ops");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") redirect("/staff/mfa");
  return { user, db: supabaseAdmin() };
}

export async function createFlightManifest(form: FormData) {
  const { user, db } = await authorisedDispatcher();
  const parsed = z.object({
    flight_number: z.string().trim().min(2).max(40),
    carrier_id: z.string().uuid(),
    origin_iata: z.enum(HUBS),
    destination_iata: z.enum(HUBS),
    departure_at: z.string().min(10),
    timezone_offset_minutes: z.coerce.number().int().min(-840).max(840).default(0),
    ground_handler: z.string().trim().min(2).max(100),
    payload_capacity_kg: z.coerce.number().positive().max(1000000),
  }).safeParse(Object.fromEntries(form));

  if (!parsed.success) back("Check the flight number, route, departure time, handler and payload capacity.");
  if (parsed.data.origin_iata === parsed.data.destination_iata) back("Origin and destination airports must differ.");

  const wallTimeAsUtc = new Date(parsed.data.departure_at + ":00Z");
  if (Number.isNaN(wallTimeAsUtc.getTime())) back("Enter a valid flight departure date and time.");
  const departureAt = new Date(wallTimeAsUtc.getTime() + parsed.data.timezone_offset_minutes * 60000).toISOString();

  const { data, error } = await db.rpc("create_flight_manifest", {
    p_actor: user.id,
    p_flight_number: parsed.data.flight_number,
    p_carrier_id: parsed.data.carrier_id,
    p_origin_iata: parsed.data.origin_iata,
    p_destination_iata: parsed.data.destination_iata,
    p_departure_at: departureAt,
    p_ground_handler: parsed.data.ground_handler,
    p_payload_capacity_kg: parsed.data.payload_capacity_kg,
  });
  if (error || !data) {
    console.error("Flight manifest creation failed:", error?.message);
    back(error?.message ?? "Could not create the flight manifest.");
  }
  back("Flight manifest created.");
}

export async function assignShipmentToManifest(form: FormData) {
  const { user, db } = await authorisedDispatcher();
  const parsed = z.object({ rfq_id: z.string().uuid(), manifest_id: z.string().uuid() })
    .safeParse({ rfq_id: form.get("rfq_id"), manifest_id: form.get("manifest_id") });
  if (!parsed.success) back("Choose a shipment and flight manifest.");

  const { error } = await db.rpc("assign_shipment_to_manifest", {
    p_actor: user.id,
    p_rfq: parsed.data.rfq_id,
    p_manifest: parsed.data.manifest_id,
  });
  if (error) {
    console.error("Manifest shipment assignment failed:", error.message);
    back(error.message || "Could not assign this shipment to the flight.");
  }
  back("Shipment added to the flight manifest.");
}

export async function dispatchFlightManifest(form: FormData) {
  const { user, db } = await authorisedDispatcher();
  const manifestId = z.string().uuid().safeParse(form.get("manifest_id"));
  if (!manifestId.success) back("Choose a valid flight manifest.");

  const { error } = await db.rpc("dispatch_flight_manifest", {
    p_actor: user.id,
    p_manifest: manifestId.data,
  });
  if (error) {
    console.error("Flight dispatch failed:", error.message);
    back(error.message || "Could not dispatch this flight.");
  }
  back("Flight dispatched. All assigned shipments have moved to in-transit.");
}
