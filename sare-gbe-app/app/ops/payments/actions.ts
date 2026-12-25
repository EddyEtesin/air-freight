"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const inputSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["confirm", "reject"]),
});

export async function review(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!me || !["finance", "admin"].includes(me.role)) redirect("/staff/sign-in");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") redirect("/staff/mfa");

  const input = inputSchema.safeParse({
    id: form.get("id"),
    decision: form.get("decision"),
  });
  if (!input.success) redirect("/ops/payments?message=Invalid payment decision");

  const db = supabaseAdmin();
  const { data: payment } = await db.from("payments")
    .select("id, method, status, rfq_id, gateway_reference, amount_kobo")
    .eq("id", input.data.id)
    .single();

  if (!payment || payment.method !== "bank_transfer" || payment.status !== "pending") {
    redirect("/ops/payments?message=This bank transfer is no longer pending");
  }

  if (input.data.decision === "confirm") {
    const { data: awb, error } = await db.rpc("confirm_payment_with_audit_actor", {
      p_reference: payment.gateway_reference,
      p_amount: payment.amount_kobo,
      p_actor: user.id,
    });
    if (error) {
      console.error("Bank transfer confirmation failed:", error.message);
      redirect("/ops/payments?message=Could not confirm the transfer");
    }
    redirect("/ops/payments?message=" + encodeURIComponent(
      awb
        ? `Payment confirmed. AWB: ${awb}`
        : "Initial payment confirmed. The shipment is awaiting physical cargo verification.",
    ));
  }

  const { error } = await db.rpc("reject_bank_transfer_with_audit_actor", {
    p_payment: payment.id,
    p_actor: user.id,
  });
  if (error) {
    console.error("Bank transfer rejection failed:", error.message);
    redirect("/ops/payments?message=Could not reject the transfer");
  }

  redirect("/ops/payments?message=Bank transfer rejected");
}


export async function completeManualRefund(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/staff/sign-in");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["finance", "admin"].includes(profile.role)) redirect("/ops");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") redirect("/staff/mfa");

  const parsed = z.object({
    id: z.string().uuid(),
    reference: z.string().trim().min(5).max(100),
  }).safeParse({ id: form.get("id"), reference: form.get("reference") });
  if (!parsed.success) redirect("/ops/payments?message=Enter the bank refund transaction reference.");

  const { data: awb, error } = await supabaseAdmin().rpc("complete_manual_weight_adjustment_refund", {
    p_adjustment: parsed.data.id,
    p_actor: user.id,
    p_reference: parsed.data.reference,
  });
  if (error) {
    console.error("Manual weight adjustment refund confirmation failed:", error.message);
    redirect("/ops/payments?message=" + encodeURIComponent("Could not confirm the manual refund. Check that the refund was sent and that it is a bank-transfer adjustment."));
  }

  redirect("/ops/payments?message=" + encodeURIComponent(`Refund recorded. Cargo adjustment settled and AWB issued: ${awb}`));
}
