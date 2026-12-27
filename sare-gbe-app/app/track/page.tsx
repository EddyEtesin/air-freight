import Link from "next/link";
import { Search, PackageCheck, MapPin, Clock3, ArrowRight } from "lucide-react";
import { supabaseServer } from "@/lib/supabase";

export const instant = false;

export const metadata = { title: "Track a shipment" };

type TrackingEvent = { label?: string; description?: string | null; location_name?: string | null; location_iata?: string | null; occurred_at?: string };
type TrackingResult = { found?: boolean; awb?: string; origin_iata?: string; destination_iata?: string; status?: string; current_location?: string | null; delivered_at?: string | null; events?: TrackingEvent[] };

function labelStatus(value?: string) {
  return (value ?? "status unavailable").replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}
function dateTime(value?: string) {
  if (!value) return "Time not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time not recorded" : new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

async function Tracking({ awb }: { awb: string }) {
  const db = await supabaseServer();
  const { data, error } = await db.rpc("get_public_shipment_tracking", { p_awb: awb });
  if (error) return <p role="status" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">Shipment tracking is temporarily unavailable. Please try again.</p>;
  const result = data as TrackingResult | null;
  if (!result?.found) return <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No shipment was found for <strong className="font-mono text-slate-900">{awb}</strong>. Check the AWB and try again.</p>;
  const events = [...(result.events ?? [])].sort((a,b) => new Date(b.occurred_at ?? 0).getTime() - new Date(a.occurred_at ?? 0).getTime());
  return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="bg-[#0B132B] p-5 text-white sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-amber-400">Shipment reference</p><h2 className="mt-2 font-mono text-xl font-bold sm:text-2xl">{result.awb}</h2></div><span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-amber-300">{labelStatus(result.status)}</span></div>
      <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3"><div><p className="font-mono text-2xl font-bold">{result.origin_iata ?? "—"}</p><p className="text-xs text-slate-400">Origin</p></div><ArrowRight className="text-amber-400" size={20}/><div className="text-right"><p className="font-mono text-2xl font-bold">{result.destination_iata ?? "—"}</p><p className="text-xs text-slate-400">Destination</p></div></div>
    </div>
    <div className="grid gap-3 border-b border-slate-100 p-5 sm:grid-cols-2 sm:p-6">
      <div className="flex gap-3"><MapPin className="mt-0.5 text-amber-600" size={18}/><div><p className="text-xs text-slate-500">Last published location</p><p className="mt-1 text-sm font-semibold text-slate-900">{result.current_location || "Not yet available"}</p></div></div>
      <div className="flex gap-3"><PackageCheck className="mt-0.5 text-amber-600" size={18}/><div><p className="text-xs text-slate-500">Current status</p><p className="mt-1 text-sm font-semibold text-slate-900">{labelStatus(result.status)}</p></div></div>
    </div>
    <div className="p-5 sm:p-6"><h3 className="font-bold text-slate-900">Shipment history</h3>
      {!events.length ? <p className="mt-4 text-sm text-slate-500">No public shipment events have been recorded yet.</p> : <ol className="mt-5 space-y-5">{events.map((event,index)=><li key={event.occurred_at + String(index)} className="relative flex gap-3"><span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700"><Clock3 size={15}/></span><div className="min-w-0 flex-1 border-b border-slate-100 pb-5 last:border-0"><p className="font-semibold text-slate-900">{event.label || "Shipment update"}</p>{event.description && <p className="mt-1 text-sm leading-6 text-slate-600">{event.description}</p>}<p className="mt-2 text-xs text-slate-500">{[event.location_name,event.location_iata].filter(Boolean).join(" · ") || "Location not supplied"}</p><p className="mt-1 text-xs text-slate-400">{dateTime(event.occurred_at)}</p></div></li>)}</ol>}
    </div>
  </section>;
}

export default async function TrackPage({searchParams}:{searchParams:Promise<{awb?:string}>}) {
  const params = await searchParams;
  const awb = (params.awb ?? "").trim().slice(0,40);
  return <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
    <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-700">Public shipment tracking</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#0B132B] sm:text-4xl">Track your shipment.</h1>
    <p className="mt-3 text-sm leading-6 text-slate-600">Enter the AWB reference provided when your shipment was booked.</p>
    <form method="get" className="mt-6 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm min-[480px]:flex-row">
      <label className="sr-only" htmlFor="awb">Air waybill reference</label>
      <input id="awb" name="awb" defaultValue={awb} maxLength={40} required placeholder="Enter AWB, for example SG-12345678" className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"/>
      <button className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-[#0B132B]"><Search size={16}/> Track</button>
    </form>
    {awb && <div className="mt-6"><Tracking awb={awb}/></div>}
    <p className="mt-6 text-sm text-slate-500">Need to arrange a new shipment? <Link href="/quote" className="font-semibold text-amber-800 underline underline-offset-4">Request a quote</Link>.</p>
  </main>;
}
