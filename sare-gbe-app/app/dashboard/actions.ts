"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { canAccessCustomerWorkspace } from "@/lib/workspace-access.mjs";

export async function acceptQuote(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: customerProfile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!canAccessCustomerWorkspace(customerProfile?.role)) redirect("/ops?message=Use a customer account for shipment requests.");

  const parsedId = z.string().uuid().safeParse(form.get("id"));
  if (!parsedId.success) redirect("/dashboard?message=Invalid quotation reference");

  const id = parsedId.data;
  const db = supabaseAdmin();
  const { data: rfq } = await db.from("rfqs").select("id, status, archived_at, weight_adjustment_policy_accepted_at, weight_adjustment_policy_version")
    .eq("id", id).eq("shipper_id", user.id).is("archived_at", null).single();
  if (!rfq || rfq.status !== "QUOTED") redirect("/dashboard?message=This quotation is no longer available");
  if (!rfq.weight_adjustment_policy_accepted_at || rfq.weight_adjustment_policy_version !== "weight-adjustment-v1") {
    redirect("/dashboard?message=Please return to the quotation form and accept the weight verification policy before paying.");
  }

  const { data: quote } = await db.from("quotes").select("valid_until")
    .eq("rfq_id", id).order("created_at", { ascending: false }).limit(1).single();
  if (!quote || new Date(quote.valid_until) <= new Date()) {
    redirect("/dashboard?message=This quotation has expired");
  }

  const { data, error } = await db.from("rfqs").update({ status: "QUOTE_ACCEPTED" })
    .eq("id", id).eq("shipper_id", user.id).eq("status", "QUOTED").is("archived_at", null).select("id");

  if (error || !data?.length) {
    console.error("Quote acceptance failed:", error?.message);
    redirect("/dashboard?message=Could not accept this quotation");
  }

  await db.from("audit_logs").insert({ actor_id: user.id, action: "quote_accepted", entity_id: id });
  redirect("/dashboard?message=Quotation accepted. You can now choose a payment method.");
}

export async function archiveRequest(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: customerProfile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!canAccessCustomerWorkspace(customerProfile?.role)) redirect("/ops?message=Use a customer account for shipment requests.");

  const parsedId = z.string().uuid().safeParse(form.get("id"));
  if (!parsedId.success) {
    redirect("/dashboard?message=Invalid request reference");
  }

  const { error } = await supabase.rpc("archive_own_rfq", {
    p_rfq: parsedId.data,
  });

  if (error) {
    console.error("Customer request archive failed:", error.message);
    redirect(
      "/dashboard?message=" +
      encodeURIComponent(error.message.includes("payment must be resolved")
        ? "This request cannot be removed while a payment is awaiting verification."
        : error.message.includes("booked shipment")
          ? "A booked shipment cannot be removed."
          : "This request could not be removed. Please refresh and try again."),
    );
  }

  redirect("/dashboard?message=Request removed from your active list.");
}
