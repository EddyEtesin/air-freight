import Link from "next/link";
import { ArrowRight, ClipboardList, HelpCircle, Search } from "lucide-react";

export const metadata = { title: "Contact" };

export default function ContactPage() {
  return <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
    <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-700">Contact and support</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#0B132B] sm:text-5xl">How can we help with your shipment?</h1>
    <p className="mt-5 max-w-2xl text-base leading-8 text-slate-600">For a new air-freight request, start with a quotation. For an existing booking, use your AWB to view the latest customer-facing shipment updates.</p>
    <div className="mt-9 grid gap-4 sm:grid-cols-2">
      <Link href="/quote" className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-amber-400"><ClipboardList className="text-amber-600" size={22}/><h2 className="mt-4 font-bold text-slate-900">New shipment request</h2><p className="mt-2 text-sm leading-6 text-slate-600">Create a customer account or sign in to request an air-freight quotation.</p><span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-amber-800">Request a quote <ArrowRight size={15}/></span></Link>
      <Link href="/track" className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-amber-400"><Search className="text-amber-600" size={22}/><h2 className="mt-4 font-bold text-slate-900">Existing shipment</h2><p className="mt-2 text-sm leading-6 text-slate-600">Enter the AWB reference to check the published shipment status and events.</p><span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-amber-800">Track shipment <ArrowRight size={15}/></span></Link>
    </div>
    <p className="mt-8 flex gap-2 text-sm text-slate-500"><HelpCircle size={17} className="shrink-0"/> Please use the customer portal for requests and shipment records so that updates remain linked to your booking.</p>
  </main>;
}
