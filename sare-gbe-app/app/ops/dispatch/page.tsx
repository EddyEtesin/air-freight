import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { updateShipment } from "./actions";

type Params = Promise<{ message?: string }>;
const nextStatus: Record<string, string> = {
  PAID_AND_BOOKED: "RECEIVED_TERMINAL",
  RECEIVED_TERMINAL: "SCREENED_MANIFESTED",
  SCREENED_MANIFESTED: "DEPARTED_ORIGIN",
  DEPARTED_ORIGIN: "ARRIVED_DESTINATION",
  ARRIVED_DESTINATION: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};
const label = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());

async function Queue({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("rfqs")
    .select("id, origin, destination, status, shipments(awb, flight_number)")
    .in("status", Object.keys(nextStatus))
    .order("created_at", { ascending: true });

  if (error) return <p role="alert">Could not load dispatch queue.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div><h1 className="text-2xl font-bold">Dispatch and shipment handling</h1><p className="text-sm text-slate-600">Record each operational milestone in sequence.</p></div>
      {message && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm">{message}</p>}
      {!data?.length && <p className="rounded-lg border bg-white p-5">No shipments are waiting for an operational update.</p>}
      {data?.map((row) => {
        const shipment = Array.isArray(row.shipments) ? row.shipments[0] : row.shipments;
        const following = nextStatus[row.status];
        return (
          <form key={row.id} action={updateShipment} className="space-y-3 rounded-lg border bg-white p-5">
            <div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-bold">{row.origin} to {row.destination}</h2><p className="font-mono text-xs text-slate-500">{shipment?.awb ?? "AWB pending"}</p></div><span className="text-sm font-semibold">{label(row.status)}</span></div>
            {shipment?.flight_number && <p className="text-sm">Flight: {shipment.flight_number}</p>}
            <input type="hidden" name="id" value={row.id} />
            <label className="block text-sm">Next milestone
              <select name="status" defaultValue={following} className="mt-1 w-full rounded-md border p-3">
                <option value={following}>{label(following)}</option>
              </select>
            </label>
            <label className="block text-sm">Flight number (where applicable)
              <input name="flight_number" maxLength={40} className="mt-1 w-full rounded-md border p-3" />
            </label>
            {following === "DELIVERED" && <>
              <label className="block text-sm">Recipient name
                <input name="recipient_name" required maxLength={120} className="mt-1 w-full rounded-md border p-3" />
              </label>
              <label className="block text-sm">Proof of delivery (PDF, JPG or PNG, max 5 MB)
                <input name="proof" type="file" accept="application/pdf,image/jpeg,image/png" required className="mt-1 w-full rounded-md border p-3" />
              </label>
            </>}
            <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Record milestone</button>
          </form>
        );
      })}
    </div>
  );
}

export default function Dispatch({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading dispatch queue...</p>}><Queue searchParams={searchParams} /></Suspense>;
}
