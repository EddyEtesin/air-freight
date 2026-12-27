import Link from "next/link";
import { ArrowRight, ClipboardList, CreditCard, PackageCheck, PlaneTakeoff } from "lucide-react";

export const metadata = { title: "How it works" };

const steps = [
  { icon: ClipboardList, title: "Create your request", body: "Sign in to your customer account, choose the origin and destination airports, and enter the number of packages, dimensions and actual weight." },
  { icon: CreditCard, title: "Review your quotation", body: "The system calculates chargeable weight and applies the active Sáré-gbé selling rate card for the selected route. You can review the breakdown and validity before accepting." },
  { icon: PackageCheck, title: "Accept and pay", body: "Accept the quote and complete payment through the available payment options. A booking reference is created after successful payment confirmation." },
  { icon: PlaneTakeoff, title: "Follow shipment progress", body: "Use the AWB reference on the tracking page to view customer-facing updates as the cargo moves through the handling process." },
];

export default function HowItWorksPage() {
  return <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
    <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-700">How it works</p>
    <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight text-[#0B132B] sm:text-5xl">Four steps through your air-freight booking.</h1>
    <div className="mt-10 space-y-4">{steps.map(({icon:Icon,title,body},i)=><article key={title} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:gap-6 sm:p-6"><span className="grid size-12 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><Icon size={21}/></span><div><p className="text-xs font-bold text-amber-700">STEP 0{i+1}</p><h2 className="mt-1 text-lg font-bold text-slate-900">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{body}</p></div></article>)}</div>
    <Link href="/quote" className="mt-9 inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-[#0B132B]">Start a quote <ArrowRight size={16}/></Link>
  </main>;
}
