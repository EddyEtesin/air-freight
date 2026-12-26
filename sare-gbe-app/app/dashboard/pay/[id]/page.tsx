import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, CreditCard, FileUp } from "lucide-react";
import { startPayment, submitBankTransfer } from "./actions";

async function Pay({params}:{params:Promise<{id:string}>}) {
  const {id} = await params;
  return <main className="mx-auto max-w-4xl px-4 py-9 sm:px-6 sm:py-12">
    <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={15}/> My shipments</Link>
    <div className="mt-5"><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Complete your booking</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-[#0B132B]">Choose a payment method.</h1><p className="mt-2 text-sm leading-6 text-slate-500">Use the payment option that works best for you. Your shipment is booked after payment confirmation.</p></div>
    <div className="mt-7 grid gap-4 md:grid-cols-2">
      <form action={startPayment} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><span className="grid size-11 place-items-center rounded-xl bg-amber-50 text-amber-800"><CreditCard size={21}/></span><p className="mt-5 text-xs font-bold uppercase tracking-wider text-amber-700">Online payment</p><h2 className="mt-1 text-xl font-bold text-slate-900">Pay with Paystack</h2><p className="mt-2 flex-1 text-sm leading-6 text-slate-500">Continue to Paystack to pay by card, bank transfer or USSD.</p><input type="hidden" name="id" value={id}/><button className="mt-6 min-h-12 w-full rounded-xl bg-amber-500 text-sm font-bold text-[#0B132B] hover:bg-amber-400">Continue to payment</button></form>
      <form action={submitBankTransfer} encType="multipart/form-data" className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><span className="grid size-11 place-items-center rounded-xl bg-slate-100 text-slate-700"><FileUp size={21}/></span><p className="mt-5 text-xs font-bold uppercase tracking-wider text-slate-500">Manual reconciliation</p><h2 className="mt-1 text-xl font-bold text-slate-900">Upload transfer receipt</h2><p className="mt-2 text-sm leading-6 text-slate-500">After transferring the exact quoted amount, upload your receipt for finance verification.</p><input type="hidden" name="id" value={id}/><label className="mt-5 block text-xs font-semibold text-slate-600">Receipt file<input required name="receipt" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="mt-2 block w-full rounded-lg border border-slate-200 p-2 text-xs file:mr-2 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold"/></label><p className="mt-2 text-[11px] leading-5 text-slate-400">PDF, JPG or PNG. Maximum file size 8 MB. Your receipt is stored in a private bucket.</p><button className="mt-5 min-h-12 w-full rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 hover:border-slate-400">Submit receipt for review</button></form>
    </div>
  </main>;
}
export default function Page({params}:{params:Promise<{id:string}>}) { return <Suspense fallback={<p className="p-8 text-sm text-slate-500">Loading payment options…</p>}><Pay params={params}/></Suspense>; }
