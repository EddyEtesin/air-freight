"use server";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { rfqSchema } from "@/lib/validations";
import { weights } from "@/lib/pricing";

export async function submitRfq(input: unknown) {
  const parsed = rfqSchema.safeParse(input);
  if (!parsed.success) return "Check your entries. Origin and destination must differ, and the phone needs +234 and 10 digits.";
  const r = parsed.data;

  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  const { data, error } = await supabaseAdmin().from("rfqs").insert({
    shipper_id: user?.id ?? null,
    contact_email: r.email,
    contact_phone: r.phone,
    origin: r.origin,
    destination: r.destination,
    details: { items: r.items, pickup: !!r.pickup, delivery: !!r.delivery, insure: !!r.insure,
    pickupAddress: r.pickupAddress, deliveryAddress: r.deliveryAddress, value: r.value },
    chargeable_kg: weights(r.items).chargeable,
  }).select("id").single();

  if (error) {
    console.error(error.message);
    return "We could not save your request. Please try again.";
  }
  return `Request sent. Your reference is SG-RFQ-${data.id.slice(0, 8).toUpperCase()}.`;
}