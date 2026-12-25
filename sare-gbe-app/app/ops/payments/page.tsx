import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { completeManualRefund, review } from "./actions";

type Params = Promise<{ message?: string }>;

async function Queue({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("payments")
    .select("*, rfqs(origin,destination)")
    .eq("method", "bank_transfer")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) return <p role="alert">Could not load the bank transfer queue.</p>;

  const { data: refunds, error: refundError } = await supabase.from("weight_adjustments")
    .select("id, rfq_id, refund_amount_kobo, refund_status, status, paystack_refund_reference, paystack_transaction_reference, rfqs(origin,destination,contact_email)")
    .in("status", ["refund_due", "refund_processing"])
    .order("created_at", { ascending: true });

  if (refundError) console.error("Weight adjustment refund queue failed:", refundError.message);

  const admin = supabaseAdmin();
  const rows = await Promise.all((data ?? []).map(async (payment) => {
    if (!payment.receipt_path) return { ...payment, url: null };
    const { data: signed } = await admin.storage.from("receipts").createSignedUrl(payment.receipt_path, 300);
    return { ...payment, url: signed?.signedUrl ?? null };
  }));

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div><h1 className="text-2xl font-bold">Bank transfers to verify</h1><p className="text-sm text-slate-600">Paystack payments are confirmed automatically by the verified webhook.</p></div>
      {message && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm">{message}</p>}
      {!rows.length && <p className="rounded-lg border bg-white p-5">No bank transfers are waiting.</p>}
      {rows.map((payment) => (
        <form key={payment.id} action={review} className="space-y-3 rounded-lg border bg-white p-5">
          <p className="font-mono text-sm">SG-RFQ-{payment.rfq_id.slice(0, 8).toUpperCase()}</p>
          <p className="text-xl font-bold">₦{(payment.amount_kobo / 100).toLocaleString("en-NG")}</p>
          <p className="text-xs text-slate-500">Submitted {new Date(payment.created_at).toLocaleString("en-NG")}</p>
          {payment.url ? <a href={payment.url} target="_blank" rel="noreferrer" className="underline">View receipt</a> : <p className="text-sm text-red-700">Receipt file is unavailable. Contact the customer before making a decision.</p>}
          <input type="hidden" name="id" value={payment.id} />
          <button name="decision" value="confirm" disabled={!payment.receipt_path} className="w-full rounded-md bg-amber-500 p-3 font-semibold disabled:opacity-50">Confirm bank transfer</button>
          <button name="decision" value="reject" className="w-full rounded-md border p-3">Reject receipt</button>
        </form>
      ))}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading payment queue...</p>}><Queue searchParams={searchParams} /></Suspense>;
}
