"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const money = z.coerce.number().min(0).max(100_000_000);
const schema = z.object({
  id: z.string().uuid(),
  buy: money.positive(),
  margin: money,
  fuel: money,
  handling: money,
  dispatch: money.default(0),
  insurance: money.default(0),
  hours: z.coerce.number().int().min(1).max(168),
});

export async function sendQuote(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["pricing_desk", "admin"].includes(profile.role)) redirect("/staff/sign-in");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") redirect("/staff/mfa");

  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/ops/rfqs?message=Check the pricing values");
  const values = parsed.data;

  const { data: rfq, error: rfqError } = await supabase.from("rfqs")
    .select("id, status, chargeable_kg, details")
    .eq("id", values.id)
    .eq("status", "RFQ_SUBMITTED")
    .is("archived_at", null)
    .single();
  if (rfqError || !rfq) redirect("/ops/rfqs?message=Request is no longer awaiting a quote");

  const details = rfq.details as { pickup?: boolean; delivery?: boolean; insure?: boolean };
  const lines = {
    "Air freight": (values.buy + values.margin) * Number(rfq.chargeable_kg),
    "Fuel surcharge": values.fuel,
    "Terminal handling": values.handling,
    "Dispatch": details.pickup || details.delivery ? values.dispatch : 0,
    "Insurance": details.insure ? values.insurance : 0,
  };
  const subtotal = Object.values(lines).reduce((sum, amount) => sum + amount, 0);
  const vat = subtotal * 0.075;
  const total = Math.round((subtotal + vat) * 100);

  if (!Number.isSafeInteger(total) || total <= 0) {
    redirect("/ops/rfqs?message=The quotation total must be greater than zero");
  }

  const { error } = await supabaseAdmin().rpc("send_quote", {
    p_rfq: values.id,
    p_actor: user.id,
    p_breakdown: { ...lines, "VAT (7.5%)": vat },
    p_total: total,
    p_buy: values.buy,
    p_margin: values.margin,
    p_hours: values.hours,
  });

  if (error) console.error("Quote creation failed:", error.message);
  redirect("/ops/rfqs?message=" + (error ? "Could not send the quote. Refresh and try again." : `Quote sent: NGN ${(total / 100).toLocaleString("en-NG")}`));
}
