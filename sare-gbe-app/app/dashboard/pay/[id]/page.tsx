import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { startPayment, submitBankTransfer } from "./actions";

export default async function Pay({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rfq } = await supabase.from("rfqs")
    .select("id, origin, destination, status, quotes(total_kobo, valid_until)")
    .eq("id", id)
    .eq("shipper_id", user.id)
    .single();

  if (!rfq) notFound();
  if (rfq.status !== "QUOTE_ACCEPTED") {
    return <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-white p-6"><h1 className="text-xl font-bold">Payment is unavailable</h1><p className="text-sm text-slate-600">This request is not currently awaiting payment.</p><Link href="/dashboard" className="underline">Return to your shipments</Link></div>;
  }

  const quotes = Array.isArray(rfq.quotes) ? rfq.quotes : [];
  const quote = [...quotes].sort((a, b) => String(b.valid_until).localeCompare(String(a.valid_until)))[0];
  if (!quote || new Date(quote.valid_until) <= new Date()) {
    return <div className="mx-auto max-w-md space-y-3 rounded-lg border bg-white p-6"><h1 className="text-xl font-bold">Quotation expired</h1><p className="text-sm text-slate-600">Please contact the pricing team for an updated quotation.</p><Link href="/dashboard" className="underline">Return to your shipments</Link></div>;
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="rounded-lg border bg-white p-6">
        <h1 className="text-2xl font-bold">Complete payment</h1>
        <p className="mt-2 text-sm text-slate-600">{rfq.origin} to {rfq.destination}</p>
        <p className="mt-4 text-3xl font-bold">₦{(quote.total_kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}</p>
        <p className="mt-1 text-xs text-slate-500">Quotation valid until {new Date(quote.valid_until).toLocaleString("en-NG")}</p>
      </div>
      <form action={startPayment} className="space-y-3 rounded-lg border bg-white p-6">
        <input type="hidden" name="id" value={id} />
        <h2 className="font-bold">Pay securely with Paystack</h2>
        <p className="text-sm text-slate-600">Continue to Paystack to pay by the payment methods available at checkout.</p>
        <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Continue to Paystack</button>
      </form>
      <form action={submitBankTransfer} className="space-y-3 rounded-lg border bg-white p-6">
        <input type="hidden" name="id" value={id} />
        <h2 className="font-bold">Pay by bank transfer</h2>
        <p className="text-sm text-slate-600">Transfer the exact quoted amount using the bank details supplied by Sáré-gbé, then upload your payment receipt for verification.</p>
        <label className="block text-sm">Transfer receipt (PDF, JPG or PNG, max 5 MB)
          <input name="receipt" type="file" accept="application/pdf,image/jpeg,image/png" required className="mt-1 w-full rounded-md border p-3" />
        </label>
        <button className="w-full rounded-md border border-slate-300 p-3 font-semibold">Submit transfer receipt</button>
      </form>
      <p className="text-xs text-slate-500">Do not upload a receipt until the transfer has been completed. A shipment is booked only after payment has been verified.</p>
    </div>
  );
}
