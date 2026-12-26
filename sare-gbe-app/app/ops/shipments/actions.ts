"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const eventTypes = [
  "cargo_received_origin",
  "handover_to_airline",
  "cargo_received_destination",
  "ready_for_collection",
  "out_for_delivery",
  "delivery_attempt_failed",
  "shipment_exception",
  "exception_resolved",
  "delivered",
] as const;

const allowedMimeTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

async function authorisedOperations() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." as const };

  const { data: profile } = await db.from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (!profile || !["ops_agent", "admin"].includes(profile.role)) {
    return { error: "Only operations staff can record shipment events." as const };
  }

  return { db, user, role: profile.role };
}

function fileExtension(file: File) {
  if (file.type === "application/pdf") return "pdf";
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/jpeg") return "jpg";
  return "file";
}

export async function recordShipmentEvent(formData: FormData) {
  const parsed = z.object({
    shipment_id: z.string().uuid(),
    event_type: z.enum(eventTypes),
    location_iata: z.string().trim().max(3).optional().default(""),
    location_name: z.string().trim().min(2).max(160),
    occurred_at: z.string().optional().default(""),
    event_description: z.string().trim().max(1500).optional().default(""),
    public_description: z.string().trim().max(500).optional().default(""),
    from_party_type: z.string().trim().max(50).optional().default(""),
    from_party_name: z.string().trim().max(160).optional().default(""),
    to_party_type: z.string().trim().max(50).optional().default(""),
    to_party_name: z.string().trim().max(160).optional().default(""),
    custody_confirmed: z.enum(["true", "false"]).optional().default("false"),
    delivery_method: z.enum(["delivery", "customer_collection"]).optional().default("delivery"),
    cargo_condition: z.string().trim().max(20).optional().default(""),
    package_count: z.string().trim().max(8).optional().default(""),
  }).safeParse({
    shipment_id: formData.get("shipment_id"),
    event_type: formData.get("event_type"),
    location_iata: formData.get("location_iata") ?? "",
    location_name: formData.get("location_name"),
    occurred_at: formData.get("occurred_at") ?? "",
    event_description: formData.get("event_description") ?? "",
    public_description: formData.get("public_description") ?? "",
    from_party_type: formData.get("from_party_type") ?? "",
    from_party_name: formData.get("from_party_name") ?? "",
    to_party_type: formData.get("to_party_type") ?? "",
    to_party_name: formData.get("to_party_name") ?? "",
    custody_confirmed: formData.get("custody_confirmed") === "on" ? "true" : "false",
    delivery_method: formData.get("delivery_method") ?? "delivery",
    cargo_condition: formData.get("cargo_condition") ?? "",
    package_count: formData.get("package_count") ?? "",
  });

  if (!parsed.success) {
    return { error: "Check the event details and required fields." };
  }

  const requiresReceiptDetails = ["cargo_received_origin", "cargo_received_destination"].includes(parsed.data.event_type);
  const packageCount = parsed.data.package_count ? Number(parsed.data.package_count) : null;
  const allowedConditions = ["good", "damaged", "wet", "tampered", "incomplete", "other", "not_checked"];
  if (requiresReceiptDetails && (
    packageCount === null ||
    !Number.isSafeInteger(packageCount) ||
    packageCount <= 0 ||
    packageCount > 1000000
  )) {
    return { error: "Enter a valid positive package count." };
  }
  if (requiresReceiptDetails && !allowedConditions.includes(parsed.data.cargo_condition)) {
    return { error: "Select the cargo condition at receipt." };
  }

  const evidence = formData.get("evidence");
  const signature = formData.get("signature");
  const evidenceFile = evidence instanceof File && evidence.size > 0 ? evidence : null;
  const signatureFile = signature instanceof File && signature.size > 0 ? signature : null;

  for (const file of [evidenceFile, signatureFile]) {
    if (!file) continue;
    if (!allowedMimeTypes.has(file.type) || file.size > 15 * 1024 * 1024) {
      return { error: "Evidence must be a PDF, JPG, PNG or WebP file under 15 MB." };
    }
  }

  if (parsed.data.event_type === "delivered" && !evidenceFile) {
    return { error: "Upload proof of delivery before completing this shipment." };
  }

  const ctx = await authorisedOperations();
  if ("error" in ctx) return { error: ctx.error };

  const occurredAt = parsed.data.occurred_at
    ? new Date(parsed.data.occurred_at)
    : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    return { error: "Enter a valid event date and time." };
  }

  const storage = supabaseAdmin().storage.from("shipment-evidence");
  const uploadedPaths: string[] = [];
  let evidencePath: string | null = null;
  let signaturePath: string | null = null;

  try {
    if (evidenceFile) {
      evidencePath = parsed.data.shipment_id + "/" + crypto.randomUUID() + "." + fileExtension(evidenceFile);
      const { error } = await storage.upload(evidencePath, evidenceFile, {
        contentType: evidenceFile.type,
        upsert: false,
      });
      if (error) throw new Error(error.message);
      uploadedPaths.push(evidencePath);
    }

    if (signatureFile) {
      signaturePath = parsed.data.shipment_id + "/" + crypto.randomUUID() + "." + fileExtension(signatureFile);
      const { error } = await storage.upload(signaturePath, signatureFile, {
        contentType: signatureFile.type,
        upsert: false,
      });
      if (error) throw new Error(error.message);
      uploadedPaths.push(signaturePath);
    }

    const { data, error } = await ctx.db.rpc("record_shipment_event", {
      p_shipment_id: parsed.data.shipment_id,
      p_event_type: parsed.data.event_type,
      p_location_iata: parsed.data.location_iata || null,
      p_location_name: parsed.data.location_name,
      p_occurred_at: occurredAt.toISOString(),
      p_event_description: parsed.data.event_description || null,
      p_public_description: parsed.data.public_description || null,
      p_from_party_type: parsed.data.from_party_type || null,
      p_from_party_name: parsed.data.from_party_name || null,
      p_to_party_type: parsed.data.to_party_type || null,
      p_to_party_name: parsed.data.to_party_name || null,
      p_custody_confirmed: parsed.data.custody_confirmed === "true",
      p_evidence_path: evidencePath,
      p_signature_path: signaturePath,
      p_delivery_method: parsed.data.delivery_method,
      p_cargo_condition: requiresReceiptDetails ? parsed.data.cargo_condition : null,
      p_package_count: requiresReceiptDetails ? packageCount : null,
    });

    if (error) {
      if (uploadedPaths.length) await storage.remove(uploadedPaths);
      return { error: error.message };
    }

    revalidatePath("/ops/shipments");
    revalidatePath("/ops/verification");
    revalidatePath("/ops/dispatch");
    revalidatePath("/ops");
    revalidatePath("/dashboard");
    return { success: true, eventId: String(data) };
  } catch (error) {
    if (uploadedPaths.length) await storage.remove(uploadedPaths);
    return { error: error instanceof Error ? error.message : "Could not save shipment event." };
  }
}

export async function getShipmentEvidenceUrl(eventId: string, kind: "evidence" | "signature" = "evidence") {
  if (!z.string().uuid().safeParse(eventId).success) {
    return { error: "Invalid shipment event." };
  }

  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Your session has expired." };

  const { data: profile } = await db.from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (!profile || !["ops_agent", "finance", "admin"].includes(profile.role)) {
    return { error: "You do not have permission to open shipment evidence." };
  }

  const { data: event } = await db.from("shipment_events")
    .select("evidence_path,signature_path")
    .eq("id", eventId)
    .maybeSingle();

  const path = kind === "signature" ? event?.signature_path : event?.evidence_path;
  if (!path) return { error: "No file is attached to this event." };

  const { data, error } = await supabaseAdmin().storage
    .from("shipment-evidence")
    .createSignedUrl(path, 120);

  if (error || !data?.signedUrl) {
    return { error: error?.message ?? "Could not open shipment evidence." };
  }
  return { url: data.signedUrl };
}
