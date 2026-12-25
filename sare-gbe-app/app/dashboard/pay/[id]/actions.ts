"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { interpretPaystackVerification } from "@/lib/paystack-verify.mjs";
import { canAccessCustomerWorkspace } from "@/lib/workspace-access.mjs";

const idSchema = z.string().uuid();

export async function startPayment(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) redirect("/login");
  const { data: customerProfile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!canAccessCustomerWorkspace(customerProfile?.role)) redirect("/ops?message=Use a customer account for payments.");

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
      "You have returned from Paystack. Check your payment status on the shipment dashboard before trying again.",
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

const paymentReferenceSchema = z.string()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9.=\-]+$/);

export async function verifyPaystackPayment(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: customerProfile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!canAccessCustomerWorkspace(customerProfile?.role)) redirect("/ops?message=Use a customer account to verify payments.");

  const parsedReference = paymentReferenceSchema.safeParse(form.get("reference"));
  if (!parsedReference.success) {
    redirect("/dashboard?message=Invalid payment reference");
  }

  const reference = parsedReference.data;
  const db = supabaseAdmin();
  const { data: payment, error: paymentError } = await db.from("payments")
    .select("rfq_id, method, status, amount_kobo, payment_purpose")
    .eq("gateway_reference", reference)
    .eq("method", "paystack")
    .maybeSingle();

  if (paymentError || !payment) {
    console.error("Could not find Paystack payment for verification:", paymentError?.message);
    redirect("/dashboard?message=We could not find this payment attempt");
  }

  const { data: ownedRfq, error: ownershipError } = await supabase.from("rfqs")
    .select("id, requires_weight_verification, cargo_verification_status")
    .eq("id", payment.rfq_id)
    .eq("shipper_id", user.id)
    .maybeSingle();

  if (ownershipError || !ownedRfq) {
    redirect("/dashboard?message=You are not authorised to verify this payment");
  }

  if (payment.status === "confirmed") {
    if (payment.payment_purpose === "weight_adjustment") {
      redirect("/dashboard?message=The adjustment payment is confirmed. Your airway bill is being finalised.");
    }
    redirect(ownedRfq.requires_weight_verification
      ? "/dashboard?message=Initial payment is confirmed. Your cargo is awaiting physical weight and dimension verification."
      : "/dashboard?message=Payment is confirmed. Your shipment has been booked.");
  }
  if (payment.status === "rejected") {
    redirect("/dashboard?message=This payment attempt has already been rejected. You can try again.");
  }
  if (payment.status !== "pending") {
    redirect("/dashboard?message=This payment is not awaiting verification");
  }

  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    redirect("/dashboard?message=Payment verification is not configured");
  }

  let response: Response;
  try {
    response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${secret}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch (error) {
    console.error("Paystack transaction verification request failed:", error);
    redirect("/dashboard?message=Paystack could not be reached. Your payment remains pending. Please check again shortly.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    console.error("Paystack verification API returned an HTTP error:", response.status);
    redirect("/dashboard?message=Paystack could not verify this payment yet. Your payment remains pending.");
  }

  const verification = interpretPaystackVerification(payload, {
    reference,
    amountKobo: Number(payment.amount_kobo),
  });

  if (verification.outcome === "invalid") {
    console.error("Paystack verification response failed validation:", reference, verification.reason);
    redirect("/dashboard?message=We could not safely verify this payment. It remains pending.");
  }

  if (verification.outcome === "success") {
    const { error } = await db.rpc("confirm_paystack_payment", {
      p_reference: reference,
      p_amount: verification.amount,
      p_paid_at: verification.paidAt,
    });

    if (error) {
      console.error("Verified Paystack payment could not be booked:", reference, error.message);
      redirect("/dashboard?message=Paystack confirms payment, but booking could not be completed. Please contact support.");
    }

    redirect(payment.payment_purpose === "weight_adjustment"
      ? "/dashboard?message=The additional payment is confirmed. Your airway bill is being finalised."
      : ownedRfq.requires_weight_verification
        ? "/dashboard?message=Initial payment verified. Your cargo is awaiting physical weight and dimension verification."
        : "/dashboard?message=Payment verified successfully. Your shipment has been booked.");
  }

  if (verification.outcome === "failed") {
    const { data: rejectedPayment, error: rejectError } = await db.from("payments")
      .update({ status: "rejected", authorization_url: null })
      .eq("gateway_reference", reference)
      .eq("method", "paystack")
      .eq("status", "pending")
      .select("rfq_id")
      .maybeSingle();

    if (rejectError) {
      console.error("Could not record verified Paystack failure:", reference, rejectError.message);
      redirect("/dashboard?message=Paystack reports a failed payment, but we could not update its status. Please contact support.");
    }

    if (!rejectedPayment) {
      const { data: latestPayment } = await db.from("payments")
        .select("status")
        .eq("gateway_reference", reference)
        .maybeSingle();

      if (latestPayment?.status === "confirmed") {
        redirect(ownedRfq.requires_weight_verification
          ? "/dashboard?message=Payment is confirmed. Your cargo is awaiting physical verification."
          : "/dashboard?message=Payment is already confirmed. Your shipment has been booked.");
      }
      if (latestPayment?.status !== "rejected") {
        redirect("/dashboard?message=Payment status changed while we were checking. Please refresh your dashboard.");
      }
    }

    console.info("Paystack payment verified as unsuccessful:", {
      reference,
      status: verification.status,
      gatewayResponse: verification.gatewayResponse,
    });
    redirect("/dashboard?message=Paystack confirms this payment did not complete. You can now try again.");
  }

  if (verification.outcome === "pending") {
    redirect("/dashboard?message=Paystack still reports this payment as pending. Do not pay again yet. Check again shortly.");
  }

  if (verification.outcome === "review") {
    redirect("/dashboard?message=Paystack reports that this payment was reversed. Please contact support before trying again.");
  }

  redirect("/dashboard?message=Paystack returned an unrecognised payment status. Please contact support before retrying.");
}

function validReceipt(file: File) {
  return file.size > 0 && file.size <= 5 * 1024 * 1024
    && ["application/pdf", "image/jpeg", "image/png"].includes(file.type);
}

export async function submitBankTransfer(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: customerProfile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!canAccessCustomerWorkspace(customerProfile?.role)) redirect("/ops?message=Use a customer account for bank transfers.");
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


export async function startWeightAdjustmentPayment(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!canAccessCustomerWorkspace(profile?.role)) redirect("/ops?message=Use a customer account for payments.");

  const adjustmentId = idSchema.safeParse(form.get("id"));
  if (!adjustmentId.success) redirect("/dashboard?message=Invalid weight adjustment reference");

  const appUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!appUrl || !secret) redirect("/dashboard?message=Payment service is not configured");

  const db = supabaseAdmin();
  const requestedReference = `SG-ADJ-${crypto.randomUUID()}`;
  const { data: reservation, error: reserveError } = await db.rpc("reserve_weight_adjustment_payment", {
    p_adjustment: adjustmentId.data,
    p_user: user.id,
    p_reference: requestedReference,
  });

  const payment = Array.isArray(reservation) ? reservation[0] : reservation;
  if (reserveError || !payment) {
    console.error("Could not reserve weight adjustment payment:", reserveError?.message);
    redirect("/dashboard?message=" + encodeURIComponent(reserveError?.message ?? "Could not start adjustment payment"));
  }
  if (payment.authorization_url) redirect(payment.authorization_url);
  if (payment.reference !== requestedReference) {
    redirect("/dashboard?message=An adjustment payment is already being checked. Please refresh shortly.");
  }

  let response: Response;
  try {
    const callbackUrl = new URL("/dashboard", appUrl);
    callbackUrl.searchParams.set("message", "You have returned from Paystack. Check your dashboard for the adjustment payment status.");
    response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: user.email,
        amount: payment.amount_kobo,
        currency: "NGN",
        reference: payment.reference,
        callback_url: callbackUrl.toString(),
        metadata: { payment_purpose: "weight_adjustment", adjustment_reference: adjustmentId.data },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    console.error("Weight adjustment payment initialisation outcome is unknown:", error);
    redirect("/dashboard?message=We could not confirm whether Paystack received the adjustment request. Check your dashboard before retrying.");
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
    console.error("Paystack adjustment initialisation failed:", body.message ?? response.statusText);
    await db.from("payments").update({ status: "rejected" })
      .eq("gateway_reference", payment.reference).eq("status", "pending");
    redirect("/dashboard?message=Could not start the adjustment payment. Please try again.");
  }

  const { error: updateError } = await db.from("payments").update({ authorization_url: checkoutUrl })
    .eq("gateway_reference", payment.reference).eq("status", "pending");
  if (updateError) console.error("Could not save adjustment checkout URL:", updateError.message);
  redirect(checkoutUrl!);
}

export async function submitWeightAdjustmentBankTransfer(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!canAccessCustomerWorkspace(profile?.role)) redirect("/ops?message=Use a customer account for bank transfers.");

  if (!process.env.BANK_TRANSFER_BANK_NAME || !process.env.BANK_TRANSFER_ACCOUNT_NAME || !process.env.BANK_TRANSFER_ACCOUNT_NUMBER) {
    redirect("/dashboard?message=Bank transfer is not configured. Please use Paystack.");
  }

  const adjustmentId = idSchema.safeParse(form.get("id"));
  const receipt = form.get("receipt");
  if (!adjustmentId.success || !(receipt instanceof File) || !validReceipt(receipt)) {
    redirect("/dashboard?message=Choose a PDF, JPG or PNG receipt under 5 MB");
  }

  const { data: adjustment } = await supabaseAdmin().from("weight_adjustments")
    .select("id, rfq_id")
    .eq("id", adjustmentId.data)
    .eq("status", "balance_due")
    .single();
  if (!adjustment) redirect("/dashboard?message=This weight adjustment is no longer awaiting payment.");

  const { data: ownedRfq } = await supabase.from("rfqs")
    .select("id")
    .eq("id", adjustment.rfq_id)
    .eq("shipper_id", user.id)
    .single();
  if (!ownedRfq) redirect("/dashboard?message=You are not authorised to submit this adjustment payment.");

  const bytes = Buffer.from(await receipt.arrayBuffer());
  const isPdf = bytes.subarray(0, 5).toString() === "%PDF-";
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!(isPdf || isJpeg || isPng)) redirect("/dashboard?message=The selected file does not match its file type");

  const extension = isPdf ? "pdf" : isPng ? "png" : "jpg";
  const mimeType = isPdf ? "application/pdf" : isPng ? "image/png" : "image/jpeg";
  const path = `${user.id}/${adjustment.rfq_id}/${crypto.randomUUID()}.${extension}`;
  const db = supabaseAdmin();
  const { error: uploadError } = await db.storage.from("receipts").upload(path, bytes, {
    contentType: mimeType,
    upsert: false,
  });
  if (uploadError) {
    console.error("Weight adjustment receipt upload failed:", uploadError.message);
    redirect("/dashboard?message=Could not upload the receipt");
  }

  const { error } = await db.rpc("submit_weight_adjustment_transfer", {
    p_adjustment: adjustment.id,
    p_user: user.id,
    p_path: path,
  });
  if (error) {
    await db.storage.from("receipts").remove([path]);
    console.error("Weight adjustment bank transfer submission failed:", error.message);
    redirect("/dashboard?message=Could not submit the adjustment receipt. Please try again.");
  }

  redirect("/dashboard?message=Adjustment bank transfer receipt submitted for verification.");
}
