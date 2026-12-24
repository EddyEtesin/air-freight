import crypto from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/admin";

const paystackEvent = z.object({
  event: z.string(),
  data: z.object({
    reference: z.string().min(1),
    amount: z.number().int().nonnegative(),
    currency: z.string(),
    status: z.string().optional(),
    paid_at: z.string().optional(),
    transaction_date: z.string().optional(),
  }),
});

export async function POST(request: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    console.error("PAYSTACK_SECRET_KEY is not configured");
    return new Response("webhook unavailable", { status: 500 });
  }

  const raw = await request.text();
  const suppliedSignature = request.headers.get("x-paystack-signature") ?? "";
  const expectedSignature = crypto
    .createHmac("sha512", secret)
    .update(raw)
    .digest("hex");

  const supplied = Buffer.from(suppliedSignature, "utf8");
  const expected = Buffer.from(expectedSignature, "utf8");
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
    return new Response("bad signature", { status: 401 });
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return new Response("invalid JSON", { status: 400 });
  }

  const parsed = paystackEvent.safeParse(decoded);
  if (!parsed.success) return new Response("invalid event", { status: 400 });

  const event = parsed.data;
  if (event.event !== "charge.success") return new Response("ignored");
  if (event.data.currency !== "NGN" || (event.data.status && event.data.status !== "success")) {
    return new Response("ignored");
  }

  const paidAtValue = event.data.paid_at ?? event.data.transaction_date;
  const paidAt = paidAtValue ? new Date(paidAtValue) : null;
  if (!paidAt || Number.isNaN(paidAt.getTime())) {
    return new Response("missing payment timestamp", { status: 400 });
  }

  const { error } = await supabaseAdmin().rpc("confirm_paystack_payment", {
    p_reference: event.data.reference,
    p_amount: event.data.amount,
    p_paid_at: paidAt.toISOString(),
  });

  if (error) {
    console.error("PAYMENT NOT BOOKED:", event.data.reference, error.message);
    return new Response("not booked", { status: 500 });
  }

  return new Response("ok");
}
