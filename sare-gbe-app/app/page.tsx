import Link from "next/link";
import { ArrowRight, Boxes, Clock3, MapPin, PackageCheck, Plane, ShieldCheck } from "lucide-react";

const services = [
  { icon: Plane, title: "Air freight", text: "Move cargo between supported Nigerian hubs with a clear quotation before booking." },
  { icon: Boxes, title: "Cargo handling", text: "Tell us what you are shipping, how it is packed and where it needs to go." },
  { icon: PackageCheck, title: "Shipment updates", text: "Follow your request from quotation and payment through dispatch and delivery." },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-7xl space-y-20 pb-16">
      <section className="grid items-center gap-10 rounded-2xl bg-slate-950 px-6 py-16 text-white sm:px-12 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-400">Air freight, made straightforward</p>
          <h1 className="max-w-2xl text-4xl font-bold leading-tight text-white sm:text-6xl">Move your cargo with confidence.</h1>
          <p className="max-w-xl text-lg leading-8 text-slate-300">Request an air-freight quotation, review the charges and keep track of your shipment through one service.</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/quote" className="inline-flex items-center gap-2 rounded-md bg-amber-400 px-5 py-3 font-semibold text-slate-950">Request a quote <ArrowRight size={18} /></Link>
            <Link href="/login" className="rounded-md border border-slate-600 px-5 py-3 font-semibold">Customer login</Link>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-700 bg-slate-900 p-6">
          <div className="flex items-center gap-3 text-amber-400"><Plane size={28} /><span className="font-semibold">Sáré-gbé Express</span></div>
          <div className="my-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div><p className="text-xs uppercase text-slate-400">Origin</p><p className="text-3xl font-bold">LOS</p><p className="text-sm text-slate-400">Lagos</p></div>
            <ArrowRight className="text-amber-400" />
            <div className="text-right"><p className="text-xs uppercase text-slate-400">Destination</p><p className="text-3xl font-bold">ABV</p><p className="text-sm text-slate-400">Abuja</p></div>
          </div>
          <div className="border-t border-slate-700 pt-4 text-sm text-slate-300"><MapPin className="mr-2 inline text-amber-400" size={16} /> Select from available freight hubs when requesting a quote.</div>
        </div>
      </section>
      <section className="space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-sm font-semibold uppercase tracking-widest text-amber-700">Our service</p>
          <h2 className="text-3xl font-bold">A clearer process for moving cargo</h2>
          <p className="text-slate-600">Start with the shipment details. Our team reviews the request and prepares a quotation for your approval.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {services.map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-xl border border-slate-200 bg-white p-6">
              <Icon className="mb-4 text-amber-600" size={28} />
              <h3 className="mb-2 text-lg font-bold">{title}</h3>
              <p className="text-sm leading-6 text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="grid gap-6 rounded-xl border border-slate-200 bg-white p-8 md:grid-cols-3">
        <div><ShieldCheck className="mb-3 text-amber-600" /><h3 className="font-bold">Clear quotations</h3><p className="mt-2 text-sm text-slate-600">Review the quotation breakdown before accepting.</p></div>
        <div><Clock3 className="mb-3 text-amber-600" /><h3 className="font-bold">Defined milestones</h3><p className="mt-2 text-sm text-slate-600">See shipment progress as operational updates are recorded.</p></div>
        <div><PackageCheck className="mb-3 text-amber-600" /><h3 className="font-bold">Shipment records</h3><p className="mt-2 text-sm text-slate-600">Keep your requests, payments and airway bill details together.</p></div>
      </section>
    </div>
  );
}
