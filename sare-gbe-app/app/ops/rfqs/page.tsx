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
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Pricing desk</h1>
      {message && <p role="status">{message}</p>}
      {!data?.length && <p>No requests waiting.</p>}
      {data?.map((r) => (
        <form key={r.id} action={sendQuote} className="p-4 space-y-3">
          <p className="text-lg font-bold">{r.origin} to {r.destination}</p>
          <p className="font-mono text-sm">SG-RFQ-{r.id.slice(0, 8).toUpperCase()}</p>
          <p>{r.chargeable_kg} kg chargeable, {r.contact_email}, {r.contact_phone}</p>
          <p className="text-sm">
            Pickup: {r.details.pickup ? r.details.pickupAddress : "No"}. Delivery: {r.details.delivery ? r.details.deliveryAddress : "Collects at airport"}. Insurance: {r.details.insure ? `Yes, goods worth NGN ${r.details.value}` : "No"}.
          </p>
          <input type="hidden" name="id" value={r.id} />
          <div className="grid grid-cols-2 gap-2">
            {fields
              .filter(([n]) => (n !== "dispatch" || r.details.pickup || r.details.delivery) && (n !== "insurance" || r.details.insure))
              .map(([name, label]) => (
                <label key={name} className="text-sm">{label}
                  <input name={name} type="number" min="0" step="any" required
                    defaultValue={name === "hours" ? 24 : undefined} className="w-full border rounded-md p-2" />
                </label>
              ))}
          </div>
          <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Send quote</button>
        </form>
      ))}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading...</p>}><Queue searchParams={searchParams} /></Suspense>;
}