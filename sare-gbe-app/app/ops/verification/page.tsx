import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { verifyCargoWeight } from "./actions";

type Params = Promise<{ message?: string }>;
type CargoItem = { pcs: number; l: number; w: number; h: number; kg: number };

const fieldClass = "mt-1 w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm";

async function VerificationQueue({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("rfqs")
    .select("id, origin, destination, contact_email, contact_phone, chargeable_kg, estimated_actual_kg, estimated_volumetric_kg, details, quotes(total_kobo), payments(method,status)")
    .eq("requires_weight_verification", true)
    .eq("cargo_verification_status", "awaiting_intake")
    .eq("status", "QUOTE_ACCEPTED")
    .is("archived_at", null)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Cargo verification queue failed:", error.message);
    return <p role="alert">We could not load the cargo verification queue.</p>;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Airport intake</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-950">Cargo weight verification</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          These customers have paid their estimated air-freight quotation. Record the actual scale weight and package dimensions. The system will recalculate the final price and either request a balance, initiate a refund, or issue the AWB if the amount is unchanged.
        </p>
      </header>

      {message && <p role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{message}</p>}
      {!data?.length && <p className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">No paid shipments are waiting for cargo verification.</p>}

      {data?.map((rfq) => {
        const details = rfq.details as { items?: CargoItem[] };
        const items = Array.isArray(details.items) ? details.items : [];
        const quote = Array.isArray(rfq.quotes) ? rfq.quotes[0] : rfq.quotes;
        const initialPayment = Array.isArray(rfq.payments)
          ? rfq.payments.find((payment) => payment.status === "confirmed")
          : null;

        return (
          <section key={rfq.id} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{rfq.origin} <span className="text-slate-400">to</span> {rfq.destination}</h2>
                <p className="mt-1 font-mono text-xs text-slate-500">SG-RFQ-{rfq.id.slice(0, 8).toUpperCase()}</p>
                <p className="mt-1 text-sm text-slate-600">{rfq.contact_email} · {rfq.contact_phone}</p>
              </div>
              <div className="rounded-lg bg-emerald-50 px-3 py-2 text-right">
                <p className="text-xs text-emerald-800">Initial payment confirmed</p>
                <p className="text-sm font-bold text-emerald-950">{initialPayment?.method?.replaceAll("_", " ") ?? "Confirmed"}</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-center text-xs">
              <div><p className="text-slate-500">Estimated actual</p><p className="mt-1 font-semibold">{Number(rfq.estimated_actual_kg).toFixed(2)} kg</p></div>
              <div><p className="text-slate-500">Estimated volumetric</p><p className="mt-1 font-semibold">{Number(rfq.estimated_volumetric_kg).toFixed(2)} kg</p></div>
              <div><p className="text-slate-500">Estimated chargeable</p><p className="mt-1 font-semibold">{Number(rfq.chargeable_kg).toFixed(2)} kg</p></div>
            </div>

            <form action={verifyCargoWeight} className="space-y-4">
              <input type="hidden" name="id" value={rfq.id}/>
              {items.map((item, index) => (
                <div key={index} className="space-y-3 rounded-lg border border-slate-200 p-3">
                  <div>
                    <h3 className="text-sm font-semibold">Cargo entry {index + 1}</h3>
                    <p className="text-xs text-slate-500">Compare the original declaration with the physical package.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {([
                      ["pcs", "Pieces", item.pcs, 1],
                      ["l", "Length (cm)", item.l, 0.01],
                      ["w", "Width (cm)", item.w, 0.01],
                      ["h", "Height (cm)", item.h, 0.01],
                      ["kg", "Actual weight (kg)", item.kg, 0.01],
                    ] as const).map(([key, label, value, min]) => (
                      <label key={key} className="text-xs text-slate-600">{label}
                        <input
                          name={`verified_${index}_${key}`}
                          type="number"
                          min={min}
                          max={key === "pcs" ? 1000 : 10000}
                          step={key === "pcs" ? 1 : "any"}
                          defaultValue={value}
                          required
                          className={fieldClass}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button className="w-full rounded-md bg-amber-500 p-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">
                Save verified measurements and calculate final charge
              </button>
            </form>
          </section>
        );
      })}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading cargo verification queue...</p>}><VerificationQueue searchParams={searchParams}/></Suspense>;
}
