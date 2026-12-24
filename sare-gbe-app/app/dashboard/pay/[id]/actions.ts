"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const idSchema = z.string().uuid();

export async function startPayment(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) redirect("/login");

  const parsedId = idSchema.safeParse(form.get("id"));
  if (!parsedId.success) redirect("/dashboard?message=Invalid shipment reference");

  const appUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!appUrl || !secret) redirect("/dashboard?message=Payment service is not configured");

  const db = supabaseAdmin();
  const requestedReference = `SG-${crypto.randomUUID()}`;
  const { data: reservation, error: reserveError } = await db.rpc("reserve_paystack_payment", {
    p_rfq: parsedId.data,
    p_user: user.id,
    p_reference: requestedReference,
  });

  const payment = Array.isArray(reservation) ? reservation[0] : reservation;
  if (reserveError || !payment) {
    console.error("Could not reserve Paystack payment:", reserveError?.message);
    redirect("/dashboard?message=" + encodeURIComponent(reserveError?.message ?? "Could not start payment"));
  }

  if (payment.authorization_url) redirect(payment.authorization_url);

  // If this RPC returned an older pending reference, its original checkout
  // initialisation may still be in flight or may have reached Paystack even if
  // our request timed out. Do not initialise it again and risk a duplicate charge.
  if (payment.reference !== requestedReference) {
    redirect(
      "/dashboard?message=" +
      encodeURIComponent(`Payment attempt ${payment.reference} is still being checked. Please refresh your dashboard shortly. Do not start another payment yet.`),
    );
  }

  let response: Response;
  try {
    const callbackUrl = new URL("/dashboard", appUrl);
    callbackUrl.searchParams.set(
      "message",
      "You have returned from Paystack. We are verifying your payment. Please do not start another payment.",
    );

    response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: user.email,
        amount: payment.amount_kobo,
        currency: "NGN",
        reference: payment.reference,
        callback_url: callbackUrl.toString(),
      }),
      cache: "no-store",
    });
  } catch (error) {
    // The request outcome is unknown. Keep the payment pending so a late
    // successful Paystack webhook can still confirm it.
    console.error("Paystack initialisation outcome is unknown:", error);
    redirect(
      "/dashboard?message=" +
      encodeURIComponent(`We could not confirm whether Paystack received the request. Reference: ${payment.reference}. Please check your dashboard before trying again.`),
    );
  }

  let body: { status?: boolean; message?: string; data?: { authorization_url?: string } };
  try { body = await response.json(); } catch { body = {}; }

  const checkoutUrl = body.data?.authorization_url;
  let validCheckout = false;
  try {
    const url = new URL(checkoutUrl ?? "");
    validCheckout = url.protocol === "https:" && url.hostname === "checkout.paystack.com";
  } catch { validCheckout = false; }

  if (!response.ok || !body.status || !validCheckout) {
    console.error("Paystack initialisation failed:", body.message ?? response.statusText);
    await db.from("payments").update({ status: "rejected" })
      .eq("gateway_reference", payment.reference).eq("status", "pending");
    redirect("/dashboard?message=Could not start payment. Please try again");
  }

  const { error: updateError } = await db.from("payments")
    .update({ authorization_url: checkoutUrl })
    .eq("gateway_reference", payment.reference)
    .eq("status", "pending");
  if (updateError) console.error("Could not save Paystack checkout URL:", updateError.message);

  redirect(checkoutUrl!);
}

function validReceipt(file: File) {
  return file.size > 0 && file.size <= 5 * 1024 * 1024
    && ["application/pdf", "image/jpeg", "image/png"].includes(file.type);
}

export async function submitBankTransfer(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!process.env.BANK_TRANSFER_BANK_NAME || !process.env.BANK_TRANSFER_ACCOUNT_NAME || !process.env.BANK_TRANSFER_ACCOUNT_NUMBER) {
    redirect("/dashboard?message=Bank transfer is not configured. Please use Paystack.");
  }

  const parsedId = idSchema.safeParse(form.get("id"));
  const receipt = form.get("receipt");
  if (!parsedId.success || !(receipt instanceof File) || !validReceipt(receipt)) {
    redirect("/dashboard?message=Choose a PDF, JPG or PNG receipt under 5 MB");
  }

  const id = parsedId.data;
  const bytes = Buffer.from(await receipt.arrayBuffer());
  const isPdf = bytes.subarray(0, 5).toString() === "%PDF-";
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!(isPdf || isJpeg || isPng)) redirect("/dashboard?message=The selected file does not match its file type");

  const { data: ownedRfq } = await supabase.from("rfqs")
    .select("id")
    .eq("id", id)
    .eq("shipper_id", user.id)
    .eq("status", "QUOTE_ACCEPTED")
    .single();
  if (!ownedRfq) redirect("/dashboard?message=This request is not awaiting payment");

  const extension = isPdf ? "pdf" : isPng ? "png" : "jpg";
  const mimeType = isPdf ? "application/pdf" : isPng ? "image/png" : "image/jpeg";
  const path = `${user.id}/${id}/${crypto.randomUUID()}.${extension}`;
  const db = supabaseAdmin();

  const { error: uploadError } = await db.storage.from("receipts").upload(
    path, bytes, { contentType: mimeType, upsert: false },
  );
  if (uploadError) {
    console.error("Receipt upload failed:", uploadError.message);
    redirect("/dashboard?message=Could not upload the receipt");
  }

  const { error } = await db.rpc("submit_transfer", { p_rfq: id, p_user: user.id, p_path: path });
  if (error) {
    await db.storage.from("receipts").remove([path]);
    console.error("Bank transfer submission failed:", error.message);
    redirect("/dashboard?message=" + encodeURIComponent(error.message));
  }

  redirect("/dashboard?message=Bank transfer receipt submitted for verification");
}
