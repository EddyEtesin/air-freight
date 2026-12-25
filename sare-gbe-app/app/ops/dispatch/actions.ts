"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const schema = z.object({
  id: z.string().uuid(),
  status: z.enum(["RECEIVED_TERMINAL", "SCREENED_MANIFESTED", "DEPARTED_ORIGIN", "ARRIVED_DESTINATION", "OUT_FOR_DELIVERY", "DELIVERED"]),
  flight_number: z.string().trim().max(40).optional(),
  recipient_name: z.string().trim().max(120).optional(),
});

function validReceipt(file: File) {
  return file.size > 0 && file.size <= 5 * 1024 * 1024
    && ["application/pdf", "image/jpeg", "image/png"].includes(file.type);
}

export async function updateShipment(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["ops_agent", "admin"].includes(profile.role)) redirect("/staff/sign-in");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") redirect("/staff/mfa");

  const parsed = schema.safeParse({
    id: form.get("id"),
    status: form.get("status"),
    flight_number: form.get("flight_number") || "",
    recipient_name: form.get("recipient_name") || "",
  });
  if (!parsed.success) redirect("/ops/dispatch?message=Check the shipment details");

  const { id, status, flight_number, recipient_name } = parsed.data;
  const db = supabaseAdmin();
  const { data: rfq } = await db.from("rfqs").select("id, status").eq("id", id).single();
  if (!rfq) redirect("/ops/dispatch?message=Shipment not found");

  let podPath: string | null = null;
  let uploaded = false;
  if (status === "DELIVERED") {
    const receipt = form.get("proof");
    if (!(receipt instanceof File) || !validReceipt(receipt) || !recipient_name) {
      redirect("/ops/dispatch?message=Delivery requires a recipient name and a PDF, JPG or PNG proof under 5 MB");
    }
    const bytes = Buffer.from(await receipt.arrayBuffer());
    const isPdf = bytes.subarray(0, 5).toString() === "%PDF-";
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (!(isPdf || isJpeg || isPng)) redirect("/ops/dispatch?message=The selected proof file is invalid");

    const extension = isPdf ? "pdf" : isPng ? "png" : "jpg";
    const mimeType = isPdf ? "application/pdf" : isPng ? "image/png" : "image/jpeg";
    podPath = `${id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await db.storage.from("proof-of-delivery").upload(
      podPath, bytes, { contentType: mimeType, upsert: false },
    );
    if (uploadError) {
      console.error("Proof of delivery upload failed:", uploadError.message);
      redirect("/ops/dispatch?message=Could not upload proof of delivery");
    }
    uploaded = true;
  }

  const { error } = await db.rpc("update_shipment_status_with_audit_actor", {
    p_rfq: id,
    p_actor: user.id,
    p_status: status,
    p_flight_number: flight_number || null,
    p_recipient_name: recipient_name || null,
    p_pod_path: podPath,
  });

  if (error) {
    if (uploaded && podPath) await db.storage.from("proof-of-delivery").remove([podPath]);
    console.error("Shipment update failed:", error.message);
    redirect("/ops/dispatch?message=" + encodeURIComponent(error.message));
  }

  redirect("/ops/dispatch?message=Shipment updated");
}
