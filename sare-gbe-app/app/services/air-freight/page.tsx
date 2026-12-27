import Link from "next/link";
import { ArrowRight, Boxes, Calculator, MapPin, ShieldCheck } from "lucide-react";

export const metadata = { title: "Air freight services" };

export default function AirFreightPage() {
  return <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
    <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-700">Our service</p>
    <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight text-[#0B132B] sm:text-5xl">Air freight for your cargo.</h1>
    <p className="mt-6 max-w-3xl text-base leading-8 text-slate-600">Request an air-freight quotation for supported airport routes. Provide your cargo details, review the applicable selling tariff and follow the booking after payment.</p>
    <div className="mt-10 grid gap-4 sm:grid-cols-2">
      {[{icon:MapPin,title:"Airport routes",body:"Select your origin and destination from the supported airport hubs."},{icon:Calculator,title:"Tariff-based quotations",body:"Chargeable weight uses the higher of actual and volumetric weight, with the configured carrier divisor and route rate card."},{icon:Boxes,title:"Cargo details",body:"Record package count, dimensions, actual weight and optional handling services."},{icon:ShieldCheck,title:"Booking and tracking",body:"Accept a valid quotation, complete payment and follow customer-visible shipment milestones."}].map(({icon:Icon,title,body})=><article key={title} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"><Icon className="text-amber-600" size={22}/><h2 className="mt-4 font-bold text-slate-900">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{body}</p></article>)}
    </div>
    <Link href="/quote" className="mt-9 inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-[#0B132B]">Request a quote <ArrowRight size={16}/></Link>
  </main>;
}
