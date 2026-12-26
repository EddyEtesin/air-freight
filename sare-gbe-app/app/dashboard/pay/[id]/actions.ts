"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

export async function startPayment(form: FormData) {
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user?.email) redirect("/customer/login");

  const id = z.string().uuid().parse(form.get("id"));
  const db = supabaseAdmin();
  const { data: rfq } = await db.from("rfqs").select("id")
    .eq("id", id).eq("shipper_id", user.id).eq("status", "QUOTE_ACCEPTED").single();
  const { data: quote } = await db.from("quotes").select("*")
    .eq("rfq_id", id).order("created_at", { ascending: false }).limit(1).single();
  if (!rfq || !quote || new Date(quote.valid_until) < new Date()) redirect("/dashboard?message=This quotation cannot be paid. It may have expired");

  const reference = "SG-" + crypto.randomUUID();
  const { error } = await db.from("payments").insert({
    rfq_id: id, quote_id: quote.id, method: "paystack",
    gateway_reference: reference, amount_kobo: quote.total_kobo,
  });
  if (error) redirect("/dashboard?message=Could not start payment. Please try again.");

  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: user.email, amount: quote.total_kobo, currency: "NGN", reference,
      callback_url: (process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL) + "/dashboard?message=Confirming your payment. Refresh in a moment",
    }),
  });
  const body = await res.json();
  if (!body.status) {
    console.error(body.message);
    redirect("/dashboard?message=Could not start payment. Please try again.");
  }
  redirect(body.data.authorization_url);
}

export async function submitBankTransfer(form: FormData) {
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user) redirect("/customer/login");

  const id = z.string().uuid().parse(form.get("id"));
  const receipt = form.get("receipt");
  if (!(receipt instanceof File) || receipt.size === 0) redirect("/dashboard?message=Choose a receipt file to upload");
  const allowed = ["application/pdf", "image/jpeg", "image/png"];
  if (!allowed.includes(receipt.type) || receipt.size > 8 * 1024 * 1024) redirect("/dashboard?message=Receipt must be a PDF, JPG or PNG under 8 MB");

  const db = supabaseAdmin();
  const { data: rfq } = await db.from("rfqs").select("id")
    .eq("id", id).eq("shipper_id", user.id).eq("status", "QUOTE_ACCEPTED").single();
  const { data: quote } = await db.from("quotes").select("id,valid_until")
    .eq("rfq_id", id).order("created_at", { ascending: false }).limit(1).single();
  if (!rfq || !quote || new Date(quote.valid_until) < new Date()) redirect("/dashboard?message=This quotation cannot be paid. It may have expired");

  const extension = receipt.type === "application/pdf" ? "pdf" : receipt.type === "image/png" ? "png" : "jpg";
  const path = user.id + "/" + id + "/" + crypto.randomUUID() + "." + extension;
  const { error: uploadError } = await db.storage.from("payment-receipts").upload(path, receipt, { contentType: receipt.type, upsert: false });
  if (uploadError) {
    console.error(uploadError.message);
    redirect("/dashboard?message=Could not upload the receipt. Please try again");
  }

  const { error } = await db.rpc("submit_transfer", { p_rfq: id, p_user: user.id, p_path: path });
  if (error) {
    await db.storage.from("payment-receipts").remove([path]);
    console.error(error.message);
    redirect("/dashboard?message=Could not submit the transfer for review");
  }
  redirect("/dashboard?message=Bank transfer receipt submitted for review");
}
