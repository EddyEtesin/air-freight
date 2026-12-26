"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const countryCode = z.string().trim().regex(/^[A-Za-z]{2}$/);
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function staffContext(allowedRoles: string[] = ["pricing_desk", "admin"]) {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." as const };
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !allowedRoles.includes(profile.role)) {
    return { error: "You do not have permission to manage airline commercial records." as const };
  }
  return { db, user, role: profile.role };
}

export async function saveCarrierProfile(input: unknown) {
  const parsed = z.object({
    carrier_id: z.string().uuid(),
    legal_name: z.string().trim().max(180).optional().default(""),
    iata_airline_code: z.string().trim().max(3).optional().default(""),
    icao_code: z.string().trim().max(4).optional().default(""),
    country_code: countryCode,
    website_url: z.string().trim().max(250).optional().default(""),
    cargo_account_reference: z.string().trim().max(120).optional().default(""),
    contract_reference: z.string().trim().max(120).optional().default(""),
    settlement_terms: z.string().trim().max(500).optional().default(""),
    commercial_notes: z.string().trim().max(2000).optional().default(""),
  }).safeParse(input);
  if (!parsed.success) return { error: "Check the airline profile details. Country code must be two letters." };

  const ctx = await staffContext();
  if ("error" in ctx) return { error: ctx.error };

  const { error } = await ctx.db.rpc("save_carrier_profile", {
    p_carrier_id: parsed.data.carrier_id,
    p_legal_name: parsed.data.legal_name,
    p_iata_airline_code: parsed.data.iata_airline_code,
    p_icao_code: parsed.data.icao_code,
    p_country_code: parsed.data.country_code.toUpperCase(),
    p_website_url: parsed.data.website_url,
    p_cargo_account_reference: parsed.data.cargo_account_reference,
    p_contract_reference: parsed.data.contract_reference,
    p_settlement_terms: parsed.data.settlement_terms,
    p_commercial_notes: parsed.data.commercial_notes,
  });
  if (error) return { error: error.message };
  revalidatePath("/ops/airlines");
  revalidatePath("/ops/tariffs");
  return { success: true };
}

export async function saveCarrierContact(input: unknown) {
  const parsed = z.object({
    contact_id: z.string().uuid().nullable().optional(),
    carrier_id: z.string().uuid(),
    contact_type: z.enum(["sales", "cargo_operations", "station_operations", "accounts", "claims", "other"]),
    contact_name: z.string().trim().min(2).max(140),
    job_title: z.string().trim().max(120).optional().default(""),
    email: z.string().trim().max(180).optional().default(""),
    phone: z.string().trim().max(60).optional().default(""),
    station_iata: z.string().trim().max(3).optional().default(""),
    notes: z.string().trim().max(1000).optional().default(""),
    is_primary: z.boolean().default(false),
  }).safeParse(input);
  if (!parsed.success) return { error: "Enter a valid airline contact name and contact type." };

  const ctx = await staffContext();
  if ("error" in ctx) return { error: ctx.error };

  const { error } = await ctx.db.rpc("save_carrier_contact", {
    p_contact_id: parsed.data.contact_id ?? null,
    p_carrier_id: parsed.data.carrier_id,
    p_contact_type: parsed.data.contact_type,
    p_contact_name: parsed.data.contact_name,
    p_job_title: parsed.data.job_title,
    p_email: parsed.data.email,
    p_phone: parsed.data.phone,
    p_station_iata: parsed.data.station_iata,
    p_notes: parsed.data.notes,
    p_is_primary: parsed.data.is_primary,
  });
  if (error) return { error: error.message };
  revalidatePath("/ops/airlines");
  return { success: true };
}

const bracketSchema = z.object({
  rate_class: z.string().trim().min(1).max(12),
  min_weight_kg: z.number().min(0),
  max_weight_kg: z.number().positive().nullable(),
  pricing_method: z.enum(["flat_fee", "base_plus_per_kg", "straight_per_kg"]),
  flat_fee: z.number().min(0),
  base_fee: z.number().min(0),
  per_kg_fee: z.number().min(0),
  minimum_charge: z.number().min(0),
  notes: z.string().max(500).optional().default(""),
});

const surchargeSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(140),
  calculation_basis: z.enum([
    "fixed_per_shipment",
    "per_chargeable_kg",
    "per_piece",
    "percentage_of_freight",
    "percentage_of_declared_value",
  ]),
  amount: z.number().min(0),
  minimum_amount: z.number().min(0).nullable(),
  maximum_amount: z.number().min(0).nullable(),
  is_mandatory: z.boolean(),
  conditions: z.string().max(800).optional().default(""),
  effective_from: dateString.nullable(),
  effective_to: dateString.nullable(),
});

export async function createCarrierTariff(input: unknown) {
  const parsed = z.object({
    carrier_id: z.string().uuid(),
    tariff_name: z.string().trim().min(3).max(160),
    rate_reference: z.string().trim().max(120).optional().default(""),
    origin_iata: z.string().trim().length(3),
    destination_iata: z.string().trim().length(3),
    commodity: z.enum(["general", "perishable", "valuable", "dangerous_goods", "other"]),
    service_level: z.enum(["standard", "priority", "express", "charter", "other"]),
    rate_type: z.enum(["contract", "spot", "promotional", "one_off"]),
    currency: z.enum(["NGN", "USD", "EUR", "GBP"]),
    minimum_charge: z.number().min(0),
    vat_included: z.boolean().nullable(),
    effective_from: dateString,
    effective_to: dateString.nullable(),
    source_reference: z.string().trim().max(180).optional().default(""),
    brackets: z.array(bracketSchema).min(1).max(40),
    surcharges: z.array(surchargeSchema).max(40).default([]),
  }).safeParse(input);
  if (!parsed.success) return { error: "Check the tariff details and provide at least one valid weight bracket." };
  if (parsed.data.origin_iata.toUpperCase() === parsed.data.destination_iata.toUpperCase()) {
    return { error: "Origin and destination must be different airports." };
  }
  for (const bracket of parsed.data.brackets) {
    if (bracket.max_weight_kg !== null && bracket.max_weight_kg <= bracket.min_weight_kg) {
      return { error: "Each weight bracket's maximum must be greater than its minimum." };
    }
  }
  for (const surcharge of parsed.data.surcharges) {
    if (surcharge.minimum_amount !== null && surcharge.maximum_amount !== null
      && surcharge.maximum_amount < surcharge.minimum_amount) {
      return { error: "A surcharge maximum cannot be lower than its minimum." };
    }
    if (surcharge.effective_from && surcharge.effective_to
      && surcharge.effective_to < surcharge.effective_from) {
      return { error: "A surcharge end date cannot precede its start date." };
    }
  }

  const ctx = await staffContext();
  if ("error" in ctx) return { error: ctx.error };

  const payload = {
    ...parsed.data,
    origin_iata: parsed.data.origin_iata.toUpperCase(),
    destination_iata: parsed.data.destination_iata.toUpperCase(),
  };
  const { data, error } = await ctx.db.rpc("create_carrier_tariff", { p_payload: payload });
  if (error) return { error: error.message };
  revalidatePath("/ops/airlines");
  return { success: true, tariffId: data as string };
}

export async function setCarrierTariffStatus(tariffId: string, status: "pending_approval" | "approved" | "rejected", note = "") {
  if (!z.string().uuid().safeParse(tariffId).success) return { error: "Invalid tariff record." };
  if (!["pending_approval", "approved", "rejected"].includes(status)) return { error: "Invalid tariff status." };

  const ctx = await staffContext(status === "pending_approval" ? ["pricing_desk", "admin"] : ["admin"]);
  if ("error" in ctx) return { error: ctx.error };

  const { error } = await ctx.db.rpc("set_carrier_tariff_status", {
    p_tariff_id: tariffId,
    p_status: status,
    p_note: note,
  });
  if (error) return { error: error.message };
  revalidatePath("/ops/airlines");
  return { success: true };
}

const allowedMimeTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export async function uploadCarrierDocument(formData: FormData) {
  const parsed = z.object({
    carrier_id: z.string().uuid(),
    tariff_id: z.string().uuid().optional().or(z.literal("")),
    document_type: z.enum([
      "tariff_sheet", "contract", "cargo_acceptance_guide", "flight_schedule",
      "surcharge_sheet", "conditions_of_carriage", "claims_policy",
      "invoice", "sample_air_waybill", "other",
    ]),
    document_name: z.string().trim().min(2).max(160),
    source_reference: z.string().trim().max(180).optional().default(""),
    received_on: dateString,
    effective_from: dateString.optional().or(z.literal("")),
    effective_to: dateString.optional().or(z.literal("")),
    notes: z.string().trim().max(1000).optional().default(""),
  }).safeParse({
    carrier_id: formData.get("carrier_id"),
    tariff_id: formData.get("tariff_id") ?? "",
    document_type: formData.get("document_type"),
    document_name: formData.get("document_name"),
    source_reference: formData.get("source_reference") ?? "",
    received_on: formData.get("received_on"),
    effective_from: formData.get("effective_from") ?? "",
    effective_to: formData.get("effective_to") ?? "",
    notes: formData.get("notes") ?? "",
  });
  if (!parsed.success) return { error: "Check the document details and dates." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an airline source document to upload." };
  if (!allowedMimeTypes.has(file.type) || file.size > 20 * 1024 * 1024) {
    return { error: "Use a PDF, JPG, PNG, Excel, CSV or Word document no larger than 20 MB." };
  }
  if (parsed.data.effective_from && parsed.data.effective_to
    && parsed.data.effective_to < parsed.data.effective_from) {
    return { error: "The document end date cannot precede its start date." };
  }

  const ctx = await staffContext();
  if ("error" in ctx) return { error: ctx.error };

  if (parsed.data.tariff_id) {
    const { data: tariff } = await ctx.db.from("carrier_tariffs").select("id,carrier_id")
      .eq("id", parsed.data.tariff_id).maybeSingle();
    if (!tariff || tariff.carrier_id !== parsed.data.carrier_id) {
      return { error: "The selected tariff does not belong to this airline." };
    }
  }

  const extension = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() ?? "file" : "file";
  const safeExtension = /^[a-z0-9]{1,8}$/.test(extension) ? extension : "file";
  const storagePath = parsed.data.carrier_id + "/" + crypto.randomUUID() + "." + safeExtension;
  const admin = supabaseAdmin();
  const storage = admin.storage.from("carrier-documents");
  const { error: uploadError } = await storage.upload(storagePath, file, {
    contentType: file.type,
    upsert: false,
  });
  if (uploadError) return { error: uploadError.message };

  const { error: insertError } = await admin.from("carrier_documents").insert({
    carrier_id: parsed.data.carrier_id,
    tariff_id: parsed.data.tariff_id || null,
    document_type: parsed.data.document_type,
    document_name: parsed.data.document_name,
    original_file_name: file.name,
    mime_type: file.type,
    file_size_bytes: file.size,
    storage_path: storagePath,
    source_reference: parsed.data.source_reference || null,
    received_on: parsed.data.received_on,
    effective_from: parsed.data.effective_from || null,
    effective_to: parsed.data.effective_to || null,
    verification_status: "pending",
    notes: parsed.data.notes || null,
    uploaded_by: ctx.user.id,
  });
  if (insertError) {
    await storage.remove([storagePath]);
    return { error: insertError.message };
  }

  revalidatePath("/ops/airlines");
  return { success: true };
}

export async function setCarrierDocumentStatus(documentId: string, status: "verified" | "rejected", note = "") {
  if (!z.string().uuid().safeParse(documentId).success) return { error: "Invalid document." };
  if (!["verified", "rejected"].includes(status)) return { error: "Invalid document review status." };

  const ctx = await staffContext(["admin"]);
  if ("error" in ctx) return { error: ctx.error };

  const { error } = await ctx.db.rpc("set_carrier_document_status", {
    p_document_id: documentId,
    p_status: status,
    p_note: note,
  });
  if (error) return { error: error.message };
  revalidatePath("/ops/airlines");
  return { success: true };
}

export async function getCarrierDocumentUrl(documentId: string) {
  if (!z.string().uuid().safeParse(documentId).success) return { error: "Invalid document." };
  const ctx = await staffContext(["pricing_desk", "finance", "admin"]);
  if ("error" in ctx) return { error: ctx.error };

  const { data: document } = await ctx.db.from("carrier_documents")
    .select("storage_path")
    .eq("id", documentId)
    .maybeSingle();
  if (!document) return { error: "Airline document not found." };

  const { data, error } = await supabaseAdmin().storage.from("carrier-documents")
    .createSignedUrl(document.storage_path, 120);
  if (error || !data?.signedUrl) return { error: error?.message ?? "Could not open the document." };
  return { url: data.signedUrl };
}
