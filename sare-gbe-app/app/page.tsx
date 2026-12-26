import Link from "next/link";
import { ArrowRight, CheckCircle2, ClipboardList, PackageCheck, Plane, ShieldCheck, Waypoints } from "lucide-react";

const steps = [
  { icon: ClipboardList, title: "Request a quote", body: "Enter your route and cargo measurements to receive a tariff-based quotation." },
  { icon: ShieldCheck, title: "Confirm and pay", body: "Review the price, accept the quote and complete payment securely." },
  { icon: PackageCheck, title: "Follow your cargo", body: "Use your shipment reference to follow each published handling milestone." },
];

export default function Home() {
  return (
    <main className="overflow-hidden bg-[#F8FAFC]">
      <section className="relative isolate">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_80%_15%,rgba(109,40,217,0.13),transparent_32%),linear-gradient(135deg,#F8F7FC_15%,#F1ECF9_100%)]" />
        <div className="mx-auto grid min-h-[610px] max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#DDD6FE] bg-[#F3E8FF] px-3 py-1.5 text-xs font-semibold text-[#5B21B6]">
              <span className="size-2 rounded-full bg-[#6D28D9]" /> Air freight, with a clearer journey
            </div>
            <h1 className="mt-6 max-w-2xl text-4xl font-bold leading-[1.08] tracking-tight text-[#0B132B] sm:text-5xl lg:text-6xl">
              Move your cargo by air with <span className="text-amber-600">confidence.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
              Request an air-freight quotation, make payment and follow your shipment from booking through delivery in one straightforward place.
            </p>
            <div className="mt-8 flex flex-col gap-3 min-[420px]:flex-row">
              <Link href="/quote" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-[#0B132B] shadow-sm transition hover:bg-amber-400">
                Request a quote <ArrowRight size={17} />
              </Link>
              <Link href="/track" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:border-slate-400">
                Track a shipment
              </Link>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-slate-200 pt-6 text-sm text-slate-600">
              <span className="inline-flex items-center gap-2"><CheckCircle2 size={16} className="text-emerald-600" /> Clear quotations</span>
              <span className="inline-flex items-center gap-2"><CheckCircle2 size={16} className="text-emerald-600" /> Secure payment</span>
              <span className="inline-flex items-center gap-2"><CheckCircle2 size={16} className="text-emerald-600" /> Shipment updates</span>
            </div>
          </div>

          <div className="mx-auto w-full max-w-xl">
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-300/40 sm:p-6">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-5">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-2xl bg-[#0B132B] text-amber-400"><Plane size={21} /></span>
                  <div><p className="font-bold text-slate-900">Sáré-gbé Express</p><p className="text-xs text-slate-500">Air freight workspace</p></div>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">Customer access</span>
              </div>
              <div className="mt-5 rounded-2xl bg-[#0B132B] p-5 text-white sm:p-6">
                <p className="text-xs font-semibold uppercase tracking-[.16em] text-amber-400">One connected journey</p>
                <div className="mt-6 grid grid-cols-3 items-center gap-2">
                  <div><p className="font-mono text-2xl font-bold">LOS</p><p className="mt-1 text-xs text-slate-400">Origin</p></div>
                  <div className="flex items-center justify-center"><span className="h-px w-full bg-slate-600" /><Plane className="mx-2 shrink-0 text-amber-400" size={22} /><span className="h-px w-full bg-slate-600" /></div>
                  <div className="text-right"><p className="font-mono text-2xl font-bold">ABV</p><p className="mt-1 text-xs text-slate-400">Destination</p></div>
                </div>
                <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center gap-3"><Waypoints size={18} className="text-amber-400" /><p className="text-sm font-semibold">Shipment milestones</p></div>
                  <div className="mt-4 grid grid-cols-4 gap-2 text-center text-[10px] text-slate-300">
                    {["Booked", "Received", "In transit", "Delivered"].map((step, i) => <div key={step}><span className={"mx-auto mb-2 block size-2.5 rounded-full " + (i === 0 ? "bg-amber-400" : "bg-slate-600")} /><span>{step}</span></div>)}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Link href="/quote" className="rounded-xl border border-slate-200 p-4 transition hover:border-amber-400">
                  <ClipboardList className="text-amber-600" size={19} /><p className="mt-3 text-sm font-semibold text-slate-900">Get a quotation</p><p className="mt-1 text-xs leading-5 text-slate-500">Price your cargo using configured routes.</p>
                </Link>
                <Link href="/track" className="rounded-xl border border-slate-200 p-4 transition hover:border-amber-400">
                  <PackageCheck className="text-amber-600" size={19} /><p className="mt-3 text-sm font-semibold text-slate-900">Track a shipment</p><p className="mt-1 text-xs leading-5 text-slate-500">View published shipment updates.</p>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[.18em] text-amber-700">A simple process</p><h2 className="mt-3 text-3xl font-bold tracking-tight text-[#0B132B] sm:text-4xl">From quotation to delivery.</h2><p className="mt-3 text-sm leading-7 text-slate-600">The customer portal keeps the information and next steps together throughout your air-freight booking.</p></div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {steps.map(({ icon: Icon, title, body }, index) => <div key={title} className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-6"><span className="grid size-11 place-items-center rounded-xl bg-amber-100 text-amber-800"><Icon size={20} /></span><p className="mt-5 text-xs font-semibold text-amber-700">0{index + 1}</p><h3 className="mt-1 text-lg font-bold text-slate-900">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{body}</p></div>)}
          </div>
        </div>
      </section>
      <footer className="bg-[#0B132B] px-4 py-8 text-center text-xs text-slate-400">Sáré-gbé Express · Air freight services</footer>
    </main>
  );
}
