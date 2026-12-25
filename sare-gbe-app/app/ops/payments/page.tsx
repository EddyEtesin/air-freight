import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { completeManualRefund } from "./actions";
import BankTransfersWorkspace from "./BankTransfersWorkspace";


async function Queue() {
  await connection();
  const supabase = await supabaseServer();

  const [paymentsResult, refundsResult] = await Promise.all([
    supabase.from("payments")
      .select("id, rfq_id, amount_kobo, receipt_path, created_at, payment_purpose, weight_adjustment_id, gateway_reference, status, rfqs(origin,destination,shipments(awb))")
      .eq("method", "bank_transfer")
      .order("created_at", { ascending: true }),
    supabase.from("weight_adjustments")
      .select("id, rfq_id, refund_amount_kobo, refund_status, status, paystack_refund_reference, paystack_transaction_reference, rfqs(origin,destination,contact_email)")
      .in("status", ["refund_due", "refund_processing"])
      .order("created_at", { ascending: true }),
  ]);

  if (paymentsResult.error) return <p role="alert">Could not load the bank transfer queue.</p>;
  if (refundsResult.error) console.error("Weight adjustment refund queue failed:", refundsResult.error.message);

  const admin = supabaseAdmin();
  const rows = await Promise.all((paymentsResult.data ?? []).map(async (payment) => {
    const relation = Array.isArray(payment.rfqs) ? payment.rfqs[0] : payment.rfqs;
    const shipment = Array.isArray(relation?.shipments) ? relation.shipments[0] : relation?.shipments;
    const signed = payment.receipt_path
      ? await admin.storage.from("receipts").createSignedUrl(payment.receipt_path, 300)
      : { data: null };
    return {
      id: payment.id,
      rfq_id: payment.rfq_id,
      amount_kobo: payment.amount_kobo,
      receipt_path: payment.receipt_path,
      created_at: payment.created_at,
      payment_purpose: payment.payment_purpose,
      status: payment.status,
      reference: payment.gateway_reference,
      origin: relation?.origin ?? null,
      destination: relation?.destination ?? null,
      awb: shipment?.awb ?? null,
      url: signed.data?.signedUrl ?? null,
    };
  }));

  return (
    <div className="space-y-7">
      <BankTransfersWorkspace rows={rows}/>
      <section className="space-y-3 border-t border-slate-200 pt-6">
        <div>
          <h2 className="text-lg font-semibold">Weight adjustment refunds</h2>
          <p className="mt-1 text-sm text-slate-600">When verified cargo costs less than the amount initially paid, the difference is refunded before the AWB is issued.</p>
        </div>
        {!refundsResult.data?.length && <p className="rounded-lg border bg-white p-5 text-sm text-slate-600">No weight adjustment refunds need attention.</p>}
        {refundsResult.data?.map((refund) => {
          const route = Array.isArray(refund.rfqs) ? refund.rfqs[0] : refund.rfqs;
          const paystackRefund = Boolean(refund.paystack_transaction_reference);
          return (
            <div key={refund.id} className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-sm">SG-RFQ-{refund.rfq_id.slice(0, 8).toUpperCase()}</p>
                  <p className="mt-1 text-sm text-slate-600">{route?.origin ?? ""} to {route?.destination ?? ""} · {route?.contact_email ?? ""}</p>
                </div>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold capitalize text-amber-900">{refund.refund_status.replaceAll("_", " ")}</span>
              </div>
              <p className="text-xl font-bold">₦{(Number(refund.refund_amount_kobo) / 100).toLocaleString("en-NG")}</p>
              {paystackRefund ? (
                <div className="space-y-1 text-sm leading-5 text-slate-600">
                  <p>This refund was submitted to Paystack. Current status: {refund.refund_status.replaceAll("_", " ")}.</p>
                  <p>If it is marked failed or needs attention, review it in your Paystack Dashboard. The AWB will only be issued after Paystack reports the refund as processed.</p>
                  {refund.paystack_refund_reference && <p className="font-mono text-xs">Refund reference: {refund.paystack_refund_reference}</p>}
                </div>
              ) : (
                <form action={completeManualRefund} className="space-y-2">
                  <input type="hidden" name="id" value={refund.id}/>
                  <label className="block text-sm">Bank refund transaction reference
                    <input name="reference" required minLength={5} maxLength={100} className="mt-1 w-full rounded-md border border-slate-300 p-2.5 text-sm" placeholder="Enter the completed transfer reference"/>
                  </label>
                  <p className="text-xs text-slate-500">Only submit this after Finance has actually sent the refund to the customer.</p>
                  <button className="w-full rounded-md bg-amber-500 p-3 text-sm font-semibold">Confirm refund sent and issue AWB</button>
                </form>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<p>Loading finance queue...</p>}><Queue /></Suspense>;
}
