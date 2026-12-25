import { Suspense } from "react";
import { startPayment,submitBankTransfer } from "./actions";

async function Pay({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  return <div className="mx-auto grid max-w-3xl gap-5 py-6 md:grid-cols-2">
    <form action={startPayment} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Online payment</p><h1 className="mt-2 text-xl font-bold">Pay with Paystack</h1><p className="mt-2 text-sm leading-6 text-slate-500">Continue to Paystack to pay by card, bank transfer or USSD.</p></div>
      <input type="hidden" name="id" value={id}/>
      <button className="w-full rounded-lg bg-amber-500 p-3 text-sm font-semibold text-[#0B132B] hover:bg-amber-600">Continue to Paystack</button>
    </form>
    <form action={submitBankTransfer} encType="multipart/form-data" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-amber-600">Manual reconciliation</p><h2 className="mt-2 text-xl font-bold">Upload bank transfer receipt</h2><p className="mt-2 text-sm leading-6 text-slate-500">After transferring the exact quoted amount, upload your bank receipt for finance verification.</p></div>
      <input type="hidden" name="id" value={id}/>
      <label className="block text-xs font-semibold text-slate-600">Receipt file<input required name="receipt" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="mt-2 block w-full rounded-lg border border-slate-200 p-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold"/></label>
      <p className="text-[11px] leading-5 text-slate-400">PDF, JPG or PNG. Maximum file size 8 MB. Your receipt is stored in a private bucket.</p>
      <button className="w-full rounded-lg border border-slate-300 p-3 text-sm font-semibold text-slate-800 hover:border-slate-400">Submit receipt for review</button>
    </form>
  </div>;
}

export default function Page({params}:{params:Promise<{id:string}>}){
  return <Suspense><Pay params={params}/></Suspense>;
}
