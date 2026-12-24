"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const money = z.coerce.number().min(0).max(100_000_000);
const schema = z.object({
  id: z.string().uuid(), buy: money, margin: money, fuel: money,
  handling: money, dispatch: money.default(0), insurance: money.default(0),
  hours: z.coerce.number().int().min(1).max(168),
});

export async function sendQuote(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!me || !["pricing_desk", "admin"].includes(me.role)) redirect("/dashboard");

  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/ops/rfqs?message=Check the numbers");
  const v = parsed.data;

  const { data: rfq } = await supabase.from("rfqs").select("chargeable_kg, details").eq("id", v.id).single();
  if (!rfq) redirect("/ops/rfqs?message=Request not found");

  const lines = {
    "Air freight": (v.buy + v.margin) * Number(rfq.chargeable_kg),
    "Fuel surcharge": v.fuel,
    "Terminal handling": v.handling,
    "Dispatch": rfq.details.pickup || rfq.details.delivery ? v.dispatch : 0,
    "Insurance": rfq.details.insure ? v.insurance : 0,
  };
  const subtotal = Object.values(lines).reduce((a, b) => a + b, 0);
  const vat = subtotal * 0.075;
  const total = Math.round((subtotal + vat) * 100);

  const { error } = await supabaseAdmin().rpc("send_quote", {
    p_rfq: v.id, p_actor: user.id, p_breakdown: { ...lines, "VAT (7.5%)": vat },
    p_total: total, p_buy: v.buy, p_margin: v.margin, p_hours: v.hours,
  });
  if (error) console.error(error.message);
  redirect("/ops/rfqs?message=" + (error ? "Could not send the quote" : `Quote sent: NGN ${(total / 100).toLocaleString("en-NG")}`));
}