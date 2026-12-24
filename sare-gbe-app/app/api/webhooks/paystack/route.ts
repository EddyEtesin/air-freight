import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/admin";

export async function POST(request: Request) {
  const raw = await request.text();
  const expected = Buffer.from(crypto.createHmac("sha512", process.env.PAYSTACK_SECRET_KEY!).update(raw).digest("hex"));
  const given = Buffer.from(request.headers.get("x-paystack-signature") ?? "");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return new Response("bad signature", { status: 401 });
  }

  const event = JSON.parse(raw);
  if (event.event !== "charge.success" || event.data.currency !== "NGN") return new Response("ignored");

  const { error } = await supabaseAdmin().rpc("confirm_payment", {
    p_reference: event.data.reference, p_amount: event.data.amount,
  });
  if (error) {
    console.error("PAYMENT NOT BOOKED:", event.data.reference, error.message);
    return new Response("not booked", { status: 500 });
  }
  return new Response("ok");
}