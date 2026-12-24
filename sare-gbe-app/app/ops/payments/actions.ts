"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

export async function review(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!me || !["finance", "admin"].includes(me.role)) redirect("/dashboard");

  const id = z.string().uuid().parse(form.get("id"));
  const db = supabaseAdmin();
  const { data: p } = await db.from("payments").select("*").eq("id", id).eq("status", "pending").single();
  if (!p) redirect("/ops/payments?message=Payment already handled");

  if (form.get("decision") === "confirm") {
    const { data: awb, error } = await db.rpc("confirm_payment", {
      p_reference: p.gateway_reference, p_amount: p.amount_kobo, p_actor: user.id,
    });
    if (error) console.error(error.message);
    redirect("/ops/payments?message=" + (error ? "Could not confirm" : `AWB issued: ${awb}`));
  }

  const { data: rejected } = await db.from("payments").update({ status: "rejected" })
    .eq("id", id).eq("status", "pending").select("id");
  if (rejected?.length) {
    await db.from("rfqs").update({ status: "QUOTE_ACCEPTED" }).eq("id", p.rfq_id).eq("status", "PAYMENT_VERIFYING");
    await db.from("audit_logs").insert({ actor_id: user.id, action: "payment_rejected", entity_id: p.rfq_id });
  }
  redirect("/ops/payments?message=Receipt rejected");
}