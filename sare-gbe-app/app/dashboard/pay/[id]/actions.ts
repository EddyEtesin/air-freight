"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

export async function startPayment(form: FormData) {
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user?.email) redirect("/login");

  const id = z.string().uuid().parse(form.get("id"));
  const db = supabaseAdmin();
  const { data: rfq } = await db.from("rfqs").select("id")
    .eq("id", id).eq("shipper_id", user.id).eq("status", "QUOTE_ACCEPTED").single();
  const { data: quote } = await db.from("quotes").select("*")
    .eq("rfq_id", id).order("created_at", { ascending: false }).limit(1).single();
  if (!rfq || !quote || new Date(quote.valid_until) < new Date()) {
    redirect("/dashboard?message=This quote cannot be paid. It may have expired");
  }

  const reference = `SG-${crypto.randomUUID()}`;
  const { error } = await db.from("payments").insert({
    rfq_id: id, quote_id: quote.id, method: "paystack",
    gateway_reference: reference, amount_kobo: quote.total_kobo,
  });
  if (error) redirect("/dashboard?message=Could not start payment");

  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: user.email, amount: quote.total_kobo, currency: "NGN", reference,
      callback_url: `${process.env.APP_URL}/dashboard?message=Confirming your payment. Refresh in a moment`,
    }),
  });
  const body = await res.json();
  if (!body.status) {
    console.error(body.message);
    redirect("/dashboard?message=Could not start payment");
  }
  redirect(body.data.authorization_url);
}