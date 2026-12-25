import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { sendQuote } from "./actions";

const fields = [["buy", "Airline buy rate per kg"], ["margin", "Margin per kg"], ["fuel", "Fuel surcharge"], ["handling", "Terminal handling"], ["dispatch", "Dispatch"], ["insurance", "Insurance"], ["hours", "Valid for (hours)"]];
type Params = Promise<{ message?: string }>;

async function Queue({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("rfqs").select("*").eq("status", "RFQ_SUBMITTED").is("archived_at", null).order("created_at");

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Customer requests</p>
        <h1 className="mt-1 text-2xl font-bold">Pricing desk</h1>
        <p className="mt-1 text-sm text-slate-600">New customer requests are now quoted automatically from configured tariffs. This queue is retained for older requests that were submitted before instant quotations were enabled.</p>
      </div>
      {message && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">{message}</p>}
      {!data?.length && <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No requests are waiting for pricing.</p>}
      {data?.map((r) => (
        <form key={r.id} action={sendQuote} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div><p className="text-lg font-bold">{r.origin} <span className="text-slate-400">to</span> {r.destination}</p><p className="mt-1 text-xs text-slate-500">Submitted freight request</p></div>
          <p className="font-mono text-sm">SG-RFQ-{r.id.slice(0, 8).toUpperCase()}</p>
          <div className="grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2"><p><span className="text-slate-500">Chargeable weight</span><br /><strong>{r.chargeable_kg} kg</strong></p><p><span className="text-slate-500">Customer email</span><br /><strong>{r.contact_email}</strong></p><p><span className="text-slate-500">Phone</span><br /><strong>{r.contact_phone}</strong></p></div>
          <p className="text-sm leading-relaxed text-slate-700">
            Pickup: {r.details.pickup ? r.details.pickupAddress : "No"}. Delivery: {r.details.delivery ? r.details.deliveryAddress : "Collects at airport"}. Insurance: {r.details.insure ? `Yes, goods worth NGN ${r.details.value}` : "No"}.
          </p>
          <input type="hidden" name="id" value={r.id} />
          <div className="grid grid-cols-2 gap-2">
            {fields
              .filter(([n]) => (n !== "dispatch" || r.details.pickup || r.details.delivery) && (n !== "insurance" || r.details.insure))
              .map(([name, label]) => (
                <label key={name} className="text-sm">{label}
                  <input name={name} type="number" min="0" step="any" required
                    defaultValue={name === "hours" ? 24 : undefined} className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-100" />
                </label>
              ))}
          </div>
          <button className="w-full rounded-md bg-amber-500 p-3 font-semibold text-slate-950 transition hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">Send quotation to customer</button>
        </form>
      ))}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading...</p>}><Queue searchParams={searchParams} /></Suspense>;
}