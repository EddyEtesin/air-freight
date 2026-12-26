"use server";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { rfqSchema } from "@/lib/validations";
import { weights } from "@/lib/pricing";

export async function submitRfq(input: unknown) {
  const parsed = rfqSchema.safeParse(input);
  if (!parsed.success) return "Check your entries. Origin and destination must differ, and the phone needs +234 and 10 digits.";
  const r = parsed.data;

  const sessionDb = await supabaseServer();
  const { data: { user } } = await sessionDb.auth.getUser();
  if (!user) return "Please sign in to your customer account before submitting a request. Your cargo details have not been saved.";

  const { data, error } = await supabaseAdmin().from("rfqs").insert({
    shipper_id: user.id,
    contact_email: r.email,
    contact_phone: r.phone,
    origin: r.origin,
    destination: r.destination,
    details: {
      items: r.items, pickup: !!r.pickup, delivery: !!r.delivery, insure: !!r.insure,
      pickupAddress: r.pickupAddress, deliveryAddress: r.deliveryAddress, value: r.value
    },
    chargeable_kg: weights(r.items).chargeable,
  }).select("id").single();

  if (error) {
    console.error(error.message);
    return "We could not save your request. Please try again.";
  }

  const { data: quote, error: quoteError } = await sessionDb.rpc("create_customer_rfq_quote", { p_rfq_id: data.id });
  if (quoteError) {
    console.error(quoteError.message);
    return "Your request was saved, but the automatic quotation could not be calculated. Please contact Sáré-gbé support with reference SG-RFQ-" + data.id.slice(0, 8).toUpperCase() + ".";
  }
  if (quote?.quoted) {
    return "Your request and quotation are ready. Reference SG-RFQ-" + data.id.slice(0, 8).toUpperCase() + ". Open My shipments to review the price and accept it.";
  }
  return "Your request was saved as SG-RFQ-" + data.id.slice(0, 8).toUpperCase() + ". An active Sáré-gbé selling rate card is not yet configured for this route, so an instant quotation is unavailable.";
}
