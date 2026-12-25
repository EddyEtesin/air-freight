import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { startWeightAdjustmentPayment, submitWeightAdjustmentBankTransfer, verifyPaystackPayment } from "../../pay/[id]/actions";
import PaymentStatusRefresh from "../../PaymentStatusRefresh";

async function AdjustmentPayment({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: adjustment, error } = await supabase.from("weight_adjustments")
    .select("id, rfq_id, estimated_total_kobo, actual_total_kobo, adjustment_kobo, status, refund_status, rfqs(origin,destination)")
    .eq("id", id)
    .single();
  if (error || !adjustment) notFound();

  const { data: ownership } = await supabase.from("rfqs")
    .select("id")
    .eq("id", adjustment.rfq_id)
    .eq("shipper_id", user.id)
    .maybeSingle();
  if (!ownership) notFound();

  const { data: adjustmentPayments } = await supabase.from("payments")
    .select("method,status,created_at,gateway_reference")
    .eq("weight_adjustment_id", adjustment.id)
    .order("created_at", { ascending: false });
  const latestPayment = adjustmentPayments?.[0];

  if (latestPayment?.status === "pending" && latestPayment.method === "paystack") {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold">Adjustment payment verification in progress</h1>
        <p className="text-sm text-slate-600">We are waiting for Paystack to confirm the additional payment. Please do not make another payment.</p>
        <PaymentStatusRefresh active />
        {latestPayment.gateway_reference && (
          <form action={verifyPaystackPayment}>
            <input type="hidden" name="reference" value={latestPayment.gateway_reference}/>
            <button className="w-full rounded-md border border-amber-300 p-3 text-sm font-semibold">Check payment status with Paystack</button>
          </form>
        )}
        <Link href="/dashboard" className="text-sm underline">Return to my shipments</Link>
      </div>
    );
  }

  if (latestPayment?.status === "pending" && latestPayment.method === "bank_transfer") {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold">Adjustment bank transfer under review</h1>
        <p className="text-sm text-slate-600">Your receipt has been submitted. Please wait for Finance to verify the transfer before making another payment.</p>
        <Link href="/dashboard" className="text-sm underline">Return to my shipments</Link>
      </div>
    );
  }

  if (adjustment.status !== "balance_due" || Number(adjustment.adjustment_kobo) <= 0) {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold">No additional payment is due</h1>
        <p className="text-sm text-slate-600">This weight adjustment is no longer awaiting payment.</p>
        <Link href="/dashboard" className="text-sm underline">Return to your shipments</Link>
      </div>
    );
  }

  const bankName = process.env.BANK_TRANSFER_BANK_NAME;
  const accountName = process.env.BANK_TRANSFER_ACCOUNT_NAME;
  const accountNumber = process.env.BANK_TRANSFER_ACCOUNT_NUMBER;
  const bankConfigured = Boolean(bankName && accountName && accountNumber);
  const route = Array.isArray(adjustment.rfqs) ? adjustment.rfqs[0] : adjustment.rfqs;

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Verified cargo adjustment</p>
        <h1 className="text-2xl font-bold">Additional payment required</h1>
        <p className="text-sm text-slate-600">{route?.origin ?? ""} to {route?.destination ?? ""}</p>
        <div className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
          <p className="flex justify-between gap-4"><span>Original estimate paid</span><strong>₦{(Number(adjustment.estimated_total_kobo) / 100).toLocaleString("en-NG")}</strong></p>
          <p className="flex justify-between gap-4"><span>Final verified charge</span><strong>₦{(Number(adjustment.actual_total_kobo) / 100).toLocaleString("en-NG")}</strong></p>
          <p className="flex justify-between gap-4 border-t border-slate-200 pt-3 font-bold"><span>Balance to pay</span><span>₦{(Number(adjustment.adjustment_kobo) / 100).toLocaleString("en-NG")}</span></p>
        </div>
        <p className="text-xs leading-5 text-slate-500">Airport staff have completed the physical measurement. The airway bill will be issued after the outstanding balance is confirmed.</p>
      </section>

      <form action={startWeightAdjustmentPayment} className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
        <input type="hidden" name="id" value={adjustment.id}/>
        <h2 className="font-semibold">Pay securely with Paystack</h2>
        <p className="text-sm text-slate-600">Pay only the verified difference shown above.</p>
        <button className="w-full rounded-md bg-amber-500 p-3 font-semibold text-slate-950">Pay adjustment with Paystack</button>
      </form>

      {bankConfigured ? (
        <form action={submitWeightAdjustmentBankTransfer} className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <input type="hidden" name="id" value={adjustment.id}/>
          <h2 className="font-semibold">Pay by bank transfer</h2>
          <div className="rounded-md bg-slate-50 p-3 text-sm">
            <p><strong>Bank:</strong> {bankName}</p>
            <p><strong>Account name:</strong> {accountName}</p>
            <p><strong>Account number:</strong> {accountNumber}</p>
            <p className="mt-2 font-semibold">Transfer exactly ₦{(Number(adjustment.adjustment_kobo) / 100).toLocaleString("en-NG")}.</p>
          </div>
          <label className="block text-sm">Transfer receipt (PDF, JPG or PNG, max 5 MB)
            <input name="receipt" type="file" accept="application/pdf,image/jpeg,image/png" required className="mt-1 w-full rounded-md border p-3"/>
          </label>
          <button className="w-full rounded-md border border-slate-300 p-3 font-semibold">Submit adjustment receipt</button>
        </form>
      ) : (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Bank transfer is not configured. Please use Paystack.</p>
      )}

      <Link href="/dashboard" className="block text-center text-sm underline">Return to my shipments</Link>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading adjustment details...</p>}><AdjustmentPayment params={params}/></Suspense>;
}
