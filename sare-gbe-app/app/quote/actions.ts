"use server";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { rfqSchema } from "@/lib/validations";
import { weights } from "@/lib/pricing";
import { canAccessCustomerWorkspace } from "@/lib/workspace-access.mjs";

export type SubmitRfqResult = { success: boolean; message: string };

export async function submitRfq(input: unknown): Promise<SubmitRfqResult> {
  const parsed = rfqSchema.safeParse(input);
  if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Please check your entries." };
  const request = parsed.data;

  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (!canAccessCustomerWorkspace(profile?.role)) {
      return { success: false, message: "Staff accounts cannot submit customer freight requests. Please use a customer account." };
    }
  }
  const { data, error } = await supabaseAdmin().from("rfqs").insert({
    shipper_id: user?.id ?? null,
    contact_email: request.email,
    contact_phone: request.phone,
    origin: request.origin,
    destination: request.destination,
    details: {
      items: request.items,
      pickup: !!request.pickup,
      delivery: !!request.delivery,
      insure: !!request.insure,
      pickupAddress: request.pickupAddress,
      deliveryAddress: request.deliveryAddress,
      value: request.value,
    },
    chargeable_kg: weights(request.items).chargeable,
  }).select("id").single();

  if (error) {
    console.error("RFQ submission failed:", error.message);
    return { success: false, message: "We could not save your request. Please try again." };
  }

  return { success: true, message: `Request received. Your reference is SG-RFQ-${data.id.slice(0, 8).toUpperCase()}.` };
}
