import Link from "next/link";
import { ArrowRight, Plane, ShieldCheck, Users } from "lucide-react";

export const metadata = { title: "About Sáré-gbé" };

export default function AboutPage() {
  return <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
    <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-700">About Sáré-gbé</p>
    <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight text-[#0B132B] sm:text-5xl">A more organised way to move air cargo.</h1>
    <p className="mt-6 max-w-3xl text-base leading-8 text-slate-600">Sáré-gbé Express is an air-freight service and operations platform. It brings quotation requests, payment, shipment records and cargo updates into one connected customer journey.</p>
    <div className="mt-10 grid gap-4 sm:grid-cols-3">
      {[{icon:Plane,title:"Air freight focus",body:"A service experience built around airport-to-airport cargo movement."},{icon:ShieldCheck,title:"Clear records",body:"Quotation details, payment references and shipment milestones stay connected."},{icon:Users,title:"Customer access",body:"Customers can manage requests and follow shipment progress from their own devices."}].map(({icon:Icon,title,body})=><article key={title} className="rounded-2xl border border-slate-200 bg-white p-5"><Icon className="text-amber-600" size={22}/><h2 className="mt-4 font-bold text-slate-900">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{body}</p></article>)}
    </div>
    <Link href="/quote" className="mt-9 inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-[#0B132B]">Request a quotation <ArrowRight size={16}/></Link>
  </main>;
}
