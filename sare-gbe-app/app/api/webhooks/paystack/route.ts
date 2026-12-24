import { z } from "zod";
import { supabaseAdmin } from "@/lib/admin";
import { verifyPaystackWebhookSignature } from "@/lib/paystack-webhook.mjs";

const eventEnvelope = z.object({
  event: z.string(),
  data: z.unknown().optional(),
});

const paymentReferenceEvent = z.object({
  reference: z.string().min(1),
});

const successfulCharge = z.object({
  reference: z.string().min(1),
  amount: z.number().int().nonnegative(),
  currency: z.string(),
  status: z.string().optional(),
  paid_at: z.string().optional(),
  transaction_date: z.string().optional(),
});

export async function POST(request: Request) {
  const raw = await request.text();
  const verification = verifyPaystackWebhookSignature(raw, request.headers, {
    webhookSecret: process.env.PAYSTACK_WEBHOOK_SECRET,
    apiSecret: process.env.PAYSTACK_SECRET_KEY,
  });

  if (!verification.valid) {
    if (verification.reason === "missing_webhook_secret" || verification.reason === "missing_api_secret") {
      console.error("Paystack webhook verification is not configured:", verification.reason);
      return new Response("webhook verification unavailable", { status: 500 });
    }
    return new Response("bad signature", { status: 401 });
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return new Response("invalid JSON", { status: 400 });
  }

  const envelope = eventEnvelope.safeParse(decoded);
  if (!envelope.success) return new Response("invalid event", { status: 400 });

  // Paystack's endpoint ping is a signed connectivity check and has no payment reference.
  if (envelope.data.event === "ping") return new Response("ok");

  if (envelope.data.event === "charge.failed") {
    const failed = paymentReferenceEvent.safeParse(envelope.data.data);
    if (!failed.success) return new Response("invalid failed-charge event", { status: 400 });

    const { error } = await supabaseAdmin().from("payments")
      .update({ status: "rejected", authorization_url: null })
      .eq("gateway_reference", failed.data.reference)
      .eq("method", "paystack")
      .eq("status", "pending");

    if (error) {
      console.error("Could not record failed Paystack payment:", failed.data.reference, error.message);
      return new Response("payment update failed", { status: 500 });
    }

    return new Response("ok");
  }

  if (envelope.data.event !== "charge.success") return new Response("ignored");

  const parsed = successfulCharge.safeParse(envelope.data.data);
  if (!parsed.success) return new Response("invalid successful-charge event", { status: 400 });

  const event = parsed.data;
  if (event.currency !== "NGN" || (event.status && event.status !== "success")) {
    return new Response("ignored");
  }

  const paidAtValue = event.paid_at ?? event.transaction_date;
  const paidAt = paidAtValue ? new Date(paidAtValue) : null;
  if (!paidAt || Number.isNaN(paidAt.getTime())) {
    return new Response("missing payment timestamp", { status: 400 });
  }

  const { error } = await supabaseAdmin().rpc("confirm_paystack_payment", {
    p_reference: event.reference,
    p_amount: event.amount,
    p_paid_at: paidAt.toISOString(),
  });

  if (error) {
    console.error("PAYMENT NOT BOOKED:", event.reference, error.message);
    return new Response("not booked", { status: 500 });
  }

  return new Response("ok");
}
