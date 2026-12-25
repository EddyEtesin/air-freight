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

const refundEvent = z.object({
  refund_reference: z.string().nullable().optional(),
  transaction_reference: z.string().min(1),
  amount: z.union([z.string(), z.number()]),
  currency: z.string().optional(),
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

  const refundStatuses: Record<string, string> = {
    "refund.pending": "pending",
    "refund.processing": "processing",
    "refund.processed": "processed",
    "refund.failed": "failed",
    "refund.needs-attention": "needs_attention",
  };

  const refundStatus = refundStatuses[envelope.data.event];
  if (refundStatus) {
    const parsedRefund = refundEvent.safeParse(envelope.data.data);
    if (!parsedRefund.success) return new Response("invalid refund event", { status: 400 });
    const refund = parsedRefund.data;
    const amount = Number(refund.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || (refund.currency && refund.currency !== "NGN")) {
      return new Response("invalid refund amount or currency", { status: 400 });
    }

    const { error } = await supabaseAdmin().rpc("update_weight_adjustment_refund_status", {
      p_refund_reference: refund.refund_reference ?? null,
      p_transaction_reference: refund.transaction_reference,
      p_status: refundStatus,
      p_amount_kobo: amount,
    });
    if (error) {
      console.error("Could not update Paystack weight adjustment refund:", refund.refund_reference, error.message);
      return new Response("refund update failed", { status: 500 });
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
