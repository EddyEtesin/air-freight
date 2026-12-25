import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { startPayment, submitBankTransfer } from "./actions";
import PaymentStatusRefresh from "../../PaymentStatusRefresh";

async function PayContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rfq } = await supabase.from("rfqs")
    .select("id, origin, destination, status, requires_weight_verification, cargo_verification_status, quotes(total_kobo, valid_until), payments(method, status, created_at)")
    .eq("id", id)
    .eq("shipper_id", user.id)
    .single();

  if (!rfq) notFound();
  if (rfq.status !== "QUOTE_ACCEPTED") {
    return <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-white p-6"><h1 className="text-xl font-bold">Payment is unavailable</h1><p className="text-sm text-slate-600">This request is not currently awaiting payment.</p><Link href="/dashboard" className="underline">Return to your shipments</Link></div>;
  }

  const payments = Array.isArray(rfq.payments) ? rfq.payments : [];
  const latestPayment = [...payments].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];

  if (rfq.requires_weight_verification && rfq.cargo_verification_status !== "awaiting_payment") {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-white p-6">
        <h1 className="text-xl font-bold">Initial payment is no longer due</h1>
        <p className="text-sm text-slate-600">
          {rfq.cargo_verification_status === "awaiting_intake"
            ? "Your initial payment has been confirmed. The airport team must verify your cargo before the airway bill can be issued."
            : "The cargo verification or payment adjustment process has already started. Check your shipment dashboard for the next step."}
        </p>
        <Link href="/dashboard" className="underline">Return to your shipments</Link>
      </div>
    );
  }

  if (latestPayment?.method === "bank_transfer" && latestPayment.status === "pending") {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-white p-6">
        <h1 className="text-xl font-bold">Bank transfer under review</h1>
        <p className="text-sm text-slate-600">Your transfer receipt has been submitted. Please wait for Finance to review it before making another payment.</p>
        <Link href="/dashboard" className="underline">Return to your shipments</Link>
      </div>
    );
  }

  const quotes = Array.isArray(rfq.quotes) ? rfq.quotes : [];
  const quote = [...quotes].sort((a, b) => String(b.valid_until).localeCompare(String(a.valid_until)))[0];
  if (!quote || new Date(quote.valid_until) <= new Date()) {
    return <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-white p-6"><h1 className="text-xl font-bold">Quotation expired</h1><p className="text-sm text-slate-600">Please contact the pricing team for an updated quotation.</p><Link href="/dashboard" className="underline">Return to your shipments</Link></div>;
  }

  if (latestPayment?.method === "paystack" && latestPayment.status === "pending") {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-white p-6">
        <h1 className="text-xl font-bold">Payment verification in progress</h1>
        <p className="text-sm text-slate-600">
          {rfq.requires_weight_verification
            ? "We are waiting for Paystack to confirm your initial payment. Please do not make another payment. Once confirmed, the airport team will verify your cargo weight and dimensions before the airway bill is issued."
            : "We are waiting for Paystack to confirm this payment. Please do not make another payment. Your shipment will be booked automatically after verification."}
        </p>
        <PaymentStatusRefresh active />
        <Link href="/dashboard" className="text-sm underline">Return to your shipments</Link>
      </div>
    );
  }

  const bankName = process.env.BANK_TRANSFER_BANK_NAME;
  const accountName = process.env.BANK_TRANSFER_ACCOUNT_NAME;
  const accountNumber = process.env.BANK_TRANSFER_ACCOUNT_NUMBER;
  const bankConfigured = Boolean(bankName && accountName && accountNumber);

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="rounded-lg border bg-white p-6">
        <h1 className="text-2xl font-bold">Complete payment</h1>
        <p className="mt-2 text-sm text-slate-600">{rfq.origin} to {rfq.destination}</p>
        <p className="mt-4 text-3xl font-bold">₦{(quote.total_kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}</p>
        <p className="mt-1 text-xs text-slate-500">Quotation valid until {new Date(quote.valid_until).toLocaleString("en-NG")}</p>
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
          This amount is based on the weight and dimensions declared. Cargo will be physically weighed and measured at the airport. You will pay any verified shortfall before the shipment proceeds, and any excess payment will be refunded.
        </p>
      </div>
      <form action={startPayment} className="space-y-3 rounded-lg border bg-white p-6">
        <input type="hidden" name="id" value={id} />
        <h2 className="font-bold">Pay securely with Paystack</h2>
        <p className="text-sm text-slate-600">Continue to Paystack to pay by the payment methods available at checkout.</p>
        <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Continue to Paystack</button>
      </form>
      {bankConfigured ? (
        <form action={submitBankTransfer} className="space-y-3 rounded-lg border bg-white p-6">
          <input type="hidden" name="id" value={id} />
          <h2 className="font-bold">Pay by bank transfer</h2>
          <div className="rounded-md bg-slate-50 p-3 text-sm">
            <p><strong>Bank:</strong> {bankName}</p>
            <p><strong>Account name:</strong> {accountName}</p>
            <p><strong>Account number:</strong> {accountNumber}</p>
            <p className="mt-2 font-semibold">Transfer exactly ₦{(quote.total_kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}.</p>
          </div>
          <label className="block text-sm">Transfer receipt (PDF, JPG or PNG, max 5 MB)
            <input name="receipt" type="file" accept="application/pdf,image/jpeg,image/png" required className="mt-1 w-full rounded-md border p-3" />
          </label>
          <button className="w-full rounded-md border border-slate-300 p-3 font-semibold">Submit transfer receipt</button>
        </form>
      ) : (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          Bank transfer is not configured yet. Please use Paystack or contact the team.
        </div>
      )}
      <p className="text-xs text-slate-500">A shipment is booked only after payment has been verified.</p>
    </div>
  );
}

export default function Pay({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p>Loading payment options...</p>}><PayContent params={params} /></Suspense>;
}
