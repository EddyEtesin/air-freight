import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { ArrowRight, Box, CircleUserRound, Plus } from "lucide-react";
import { supabaseServer } from "@/lib/supabase";
import { acceptQuote, signOutCustomer } from "./actions";
import Countdown from "./Countdown";

type Params = Promise<{ message?: string }>;
type Quote = { id: string; breakdown: Record<string, number>; total_kobo: number; valid_until: string; created_at: string };
type CustomerRequest = {
  id: string;
  origin: string;
  destination: string;
  status: string;
  quotes: Quote[] | null;
  shipments: { awb: string } | { awb: string }[] | null;
};
function getShipment(value: CustomerRequest["shipments"]) {
  return Array.isArray(value) ? value[0] : value;
}
const naira = (value: number) => "₦" + value.toLocaleString("en-NG", { maximumFractionDigits: 2 });
const readable = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());

async function List({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  const { data } = await db.from("rfqs").select("*, quotes(*), shipments(awb)")
    .eq("shipper_id", user!.id).order("created_at", { ascending: false });

  const requests = (data ?? []) as unknown as CustomerRequest[];
  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Customer workspace</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-[#0B132B]">My shipments</h1><p className="mt-2 text-sm text-slate-500">View your requests, quotations, payments and booking references.</p></div>
      <div className="flex flex-wrap gap-2"><Link href="/dashboard/profile" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"><CircleUserRound size={15}/> Profile</Link><Link href="/quote" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-amber-500 px-3 text-xs font-bold text-[#0B132B]"><Plus size={15}/> New request</Link><form action={signOutCustomer}><button className="min-h-10 rounded-lg px-3 text-xs font-semibold text-slate-500 hover:bg-slate-100">Sign out</button></form></div>
    </div>
    {message && <p role="status" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{message}</p>}
    <div className="mt-7 grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Total requests</p><p className="mt-2 text-2xl font-bold text-[#0B132B]">{requests.length}</p></div>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Awaiting payment</p><p className="mt-2 text-2xl font-bold text-[#0B132B]">{requests.filter((r)=>r.status === "QUOTE_ACCEPTED").length}</p></div>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Booked shipments</p><p className="mt-2 text-2xl font-bold text-[#0B132B]">{requests.filter((r)=>!!getShipment(r.shipments)).length}</p></div>
    </div>
    <div className="mt-7 flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-slate-900">Your requests</h2><Link href="/track" className="text-xs font-semibold text-amber-800 underline underline-offset-4">Public tracking</Link></div>
    <div className="mt-3 space-y-3">
      {!requests.length && <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center"><span className="mx-auto grid size-12 place-items-center rounded-xl bg-amber-50 text-amber-700"><Box size={22}/></span><h3 className="mt-4 font-bold text-slate-900">No shipment requests yet</h3><p className="mt-2 text-sm text-slate-500">Create your first air-freight request to get started.</p><Link href="/quote" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0B132B]">Request a quote <ArrowRight size={15}/></Link></div>}
      {requests.map((r) => {
        const quoteList = (r.quotes ?? []) as Quote[];
        const quote = quoteList.sort((a,b)=>b.created_at.localeCompare(a.created_at))[0];
        const shipment = getShipment(r.shipments);
        return <article key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div><p className="text-lg font-bold text-slate-900">{r.origin} <span className="text-slate-400">to</span> {r.destination}</p><p className="mt-1 font-mono text-xs text-slate-500">SG-RFQ-{r.id.slice(0,8).toUpperCase()}</p></div>
            <span className="w-fit rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">{readable(r.status)}</span>
          </div>
          {shipment?.awb && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-3"><div><p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Air waybill</p><p className="mt-1 font-mono text-sm font-bold text-emerald-950">{shipment.awb}</p></div><Link href={"/track?awb=" + encodeURIComponent(shipment.awb)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-3 text-xs font-bold text-emerald-800">Track <ArrowRight size={13}/></Link></div>}
          {quote && <div className="mt-4 rounded-xl border border-slate-100 p-3 sm:p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-slate-600">Quotation breakdown</p><p className="text-lg font-bold text-[#0B132B]">{naira(quote.total_kobo / 100)}</p></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{Object.entries(quote.breakdown ?? {}).map(([label,value])=><p key={label} className="flex justify-between gap-3 text-xs text-slate-600"><span>{label}</span><span className="font-semibold tabular-nums text-slate-800">{naira(Number(value))}</span></p>)}</div><p className="mt-3 text-[11px] text-slate-400">Valid until {new Date(quote.valid_until).toLocaleString("en-NG")}</p></div>}
          {!quote && r.status === "RFQ_SUBMITTED" && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">An instant quotation is not available yet for this route. A Sáré-gbé selling rate card must be active before the system can price it.</p>}
          {r.status === "QUOTED" && quote && <form action={acceptQuote} className="mt-4 space-y-3"><Countdown until={quote.valid_until}/><input type="hidden" name="id" value={r.id}/><button className="min-h-11 w-full rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0B132B]">Accept quotation</button></form>}
          {r.status === "QUOTE_ACCEPTED" && <Link href={"/dashboard/pay/" + r.id} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0B132B]">Continue to payment <ArrowRight size={15}/></Link>}
          {["PAID_AND_BOOKED","RECEIVED_TERMINAL","SCREENED_MANIFESTED","DEPARTED_ORIGIN","ARRIVED_DESTINATION","OUT_FOR_DELIVERY","DELIVERED"].includes(r.status) && !shipment?.awb && <p className="mt-3 text-xs text-slate-500">Your booking is being updated. Refresh this page for the latest details.</p>}
        </article>;
      })}
    </div>
  </main>;
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<main className="mx-auto max-w-6xl px-4 py-12 text-sm text-slate-500">Loading your shipments…</main>}><List searchParams={searchParams} /></Suspense>;
}
