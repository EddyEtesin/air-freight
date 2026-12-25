"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { HUBS } from "@/lib/validations";
import { createInstantQuote, type InstantQuoteResult } from "./actions";

type Item = { pcs: number; l: number; w: number; h: number; kg: number };
type SuccessfulQuote = Extract<InstantQuoteResult, { success: true }>;

const emptyItem: Item = { pcs: 1, l: 0, w: 0, h: 0, kg: 0 };
const box = "w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm";
const fields = [
  ["pcs", "Pieces"],
  ["l", "Length (cm)"],
  ["w", "Width (cm)"],
  ["h", "Height (cm)"],
  ["kg", "Actual weight (kg)"],
] as const;
const naira = (value: number) =>
  "₦" + value.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function ServiceOption({
  name,
  label,
  field,
  placeholder,
  type = "text",
}: {
  name: string;
  label: string;
  field?: string;
  placeholder?: string;
  type?: "text" | "number";
}) {
  const [checked, setChecked] = useState(false);
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input type="checkbox" name={name} checked={checked} onChange={(event) => setChecked(event.target.checked)} />
        {label}
      </label>
      {checked && field && (
        <input
          name={field}
          type={type}
          required
          min={type === "number" ? "0.01" : undefined}
          step={type === "number" ? "0.01" : undefined}
          placeholder={placeholder}
          className={box}
        />
      )}
    </div>
  );
}

export default function Quote() {
  const [items, setItems] = useState<Item[]>([{ ...emptyItem }]);
  const [result, setResult] = useState<SuccessfulQuote | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function updateItem(index: number, key: keyof Item, value: number) {
    setItems((current) => current.map((item, itemIndex) =>
      itemIndex === index ? { ...item, [key]: value } : item,
    ));
  }

  function requestQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const input = { ...Object.fromEntries(formData.entries()), items };
    setMessage("");
    setResult(null);

    startTransition(async () => {
      const response = await createInstantQuote(input);
      if (!response.success) {
        setMessage(response.message);
        return;
      }
      setResult(response);
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-5 sm:p-7">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Sáré-gbé Express · Air freight</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-950">Get an instant air-freight quotation</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter your route and cargo details. The system will calculate the quotation using the active carrier tariff.
        </p>
      </div>

      {message && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">{message}</p>}

      <form onSubmit={requestQuote} className="space-y-5">
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold">1. Air-freight route</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">Origin airport
              <select name="origin" required className={box + " mt-1"} defaultValue={HUBS[0]}>
                {HUBS.map((hub) => <option key={hub} value={hub}>{hub}</option>)}
              </select>
            </label>
            <label className="block text-sm">Destination airport
              <select name="destination" required className={box + " mt-1"} defaultValue={HUBS[1]}>
                {HUBS.map((hub) => <option key={hub} value={hub}>{hub}</option>)}
              </select>
            </label>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">2. Cargo details</h2>
            <span className="text-xs text-slate-500">{items.length} of 20 cargo entries</span>
          </div>

          {items.map((item, index) => (
            <div key={index} className="space-y-3 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Cargo entry {index + 1}</p>
                <button
                  type="button"
                  disabled={items.length === 1}
                  onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  className="text-xs font-semibold text-red-700 underline disabled:opacity-40"
                >
                  Remove
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {fields.map(([key, label]) => (
                  <label key={key} className="text-xs text-slate-600">
                    {label}
                    <input
                      type="number"
                      min={key === "pcs" ? 1 : 0.01}
                      max={key === "pcs" ? 1000 : 10000}
                      step={key === "pcs" ? 1 : "any"}
                      required
                      className={box + " mt-1"}
                      value={item[key]}
                      onChange={(event) => updateItem(index, key, Number(event.target.value))}
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500">Enter total actual weight for this cargo entry. Dimensions are applied to each piece.</p>
            </div>
          ))}

          <button
            type="button"
            disabled={items.length >= 20}
            onClick={() => setItems((current) => [...current, { ...emptyItem }])}
            className="text-sm font-semibold text-amber-800 underline disabled:opacity-40"
          >
            Add another cargo entry
          </button>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold">3. Additional services</h2>
          <p className="text-xs text-slate-500">Select any services you require. Availability and charges depend on the route.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <ServiceOption name="pickup" label="Pickup from my address" field="pickupAddress" placeholder="Full pickup address" />
            <ServiceOption name="delivery" label="Deliver to recipient's address" field="deliveryAddress" placeholder="Full delivery address" />
            <ServiceOption name="insure" label="Insure my cargo" field="value" placeholder="Declared value in naira" type="number" />
            <ServiceOption name="fragile" label="Fragile cargo handling" />
            <ServiceOption name="perishable" label="Perishable cargo handling" />
            <ServiceOption name="lithium_battery" label="Cargo containing lithium batteries" />
          </div>
        </section>

        <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 sm:p-5">
          <h2 className="font-semibold sm:col-span-2">4. Contact details</h2>
          <label className="text-sm">Email address
            <input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" className={box + " mt-1"} />
          </label>
          <label className="text-sm">Phone number
            <input name="phone" required pattern="\+234[0-9]{10}" placeholder="+2348031234567" className={box + " mt-1"} />
          </label>
        </section>

        <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
          <h2 className="font-semibold text-amber-950">Important: Weight and measurement verification</h2>
          <p className="text-sm leading-6 text-amber-950">
            This quotation is based on the weight and dimensions you provide. Our airport team will physically weigh and measure your cargo when it is received.
            If the verified charge is higher, you will need to pay the difference before the shipment proceeds. If it is lower, the excess amount you paid will be refunded. If it is unchanged, no adjustment is needed.
          </p>
          <label className="flex items-start gap-2 text-sm leading-5 text-amber-950">
            <input type="checkbox" name="policyAccepted" required className="mt-1" />
            <span>I have read and accept the weight and measurement verification and price adjustment policy.</span>
          </label>
        </section>

        <p className="text-xs leading-5 text-slate-500">
          Your quotation is calculated from the current configured air-freight tariff. A quotation does not confirm a booking until payment is verified.
        </p>

        <button disabled={pending} className="w-full rounded-md bg-amber-500 p-3 font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60">
          {pending ? "Calculating your quotation..." : "Calculate my quotation"}
        </button>
      </form>

      {result && (
        <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-5 shadow-sm" aria-live="polite">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Instant quotation ready</p>
            <h2 className="mt-1 text-xl font-bold text-slate-950">Your air-freight quotation</h2>
            <p className="mt-1 font-mono text-xs text-slate-500">{result.reference}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-center sm:grid-cols-4">
            <div><p className="text-xs text-slate-500">Actual</p><p className="mt-1 font-semibold tabular-nums">{result.actualKg.toFixed(2)} kg</p></div>
            <div><p className="text-xs text-slate-500">Volumetric</p><p className="mt-1 font-semibold tabular-nums">{result.volumetricKg.toFixed(2)} kg</p></div>
            <div><p className="text-xs text-slate-500">Chargeable</p><p className="mt-1 font-semibold tabular-nums">{result.chargeableKg.toFixed(2)} kg</p></div>
            <div><p className="text-xs text-slate-500">Weight tier</p><p className="mt-1 font-semibold">{result.weightBracketName}</p></div>
          </div>

          <div className="space-y-2">
            {Object.entries(result.breakdown).map(([label, amount]) => (
              <p key={label} className="flex justify-between gap-4 text-sm text-slate-700">
                <span>{label}</span>
                <span className="tabular-nums">{naira(Number(amount))}</span>
              </p>
            ))}
            <p className="flex justify-between border-t border-slate-200 pt-3 text-lg font-bold text-slate-950">
              <span>Total payable</span><span className="tabular-nums">{naira(result.totalNaira)}</span>
            </p>
          </div>

          <p className="text-xs text-slate-500">Valid until {new Date(result.validUntil).toLocaleString("en-NG")}. Final charges remain subject to physical weight and dimension verification as accepted above.</p>

          {result.customerLinked ? (
            <Link href="/dashboard" className="block w-full rounded-md bg-slate-950 p-3 text-center text-sm font-semibold text-white hover:bg-slate-800">
              View quotation and proceed to payment
            </Link>
          ) : (
            <div className="space-y-2 rounded-lg bg-slate-50 p-4">
              <p className="text-sm text-slate-700">Your quotation has been saved. Sign in or create a customer account using the same email address to access it and proceed to payment.</p>
              <Link href="/login" className="block rounded-md bg-slate-950 p-3 text-center text-sm font-semibold text-white hover:bg-slate-800">Sign in or create customer account</Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
