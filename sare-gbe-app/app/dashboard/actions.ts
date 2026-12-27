"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

export async function acceptQuote(form: FormData) {
  const dbSession = await supabaseServer();
  const { data: { user } } = await dbSession.auth.getUser();
  if (!user) redirect("/customer/login");

  const id = z.string().uuid().parse(form.get("id"));
  const db = supabaseAdmin();
  const { data: quote } = await db.from("quotes").select("valid_until")
    .eq("rfq_id", id).order("created_at", { ascending: false }).limit(1).single();
  if (!quote || new Date(quote.valid_until) < new Date()) redirect("/dashboard?message=This quote has expired");

  const { data } = await db.from("rfqs").update({ status: "QUOTE_ACCEPTED" })
    .eq("id", id).eq("shipper_id", user.id).eq("status", "QUOTED").select("id");
  if (!data?.length) redirect("/dashboard?message=Could not accept this quotation");

  await db.from("audit_logs").insert({ actor_id: user.id, action: "quote_accepted", entity_id: id });
  redirect("/dashboard?message=Quotation accepted. You can now continue to payment.");
}

export async function signOutCustomer() {
  const db = await supabaseServer();
  await db.auth.signOut();
  redirect("/");
}
