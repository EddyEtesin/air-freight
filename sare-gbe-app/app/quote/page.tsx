"use client";

import { useState, useTransition, type FormEvent } from "react";
import { HUBS } from "@/lib/validations";
import { weights, type Item } from "@/lib/pricing";
import { submitRfq } from "./actions";

const box = "w-full rounded-md border p-2";
const empty: Item = { pcs: 1, l: 0, w: 0, h: 0, kg: 0 };
const fields = [["pcs", "Pieces"], ["l", "Length cm"], ["w", "Width cm"], ["h", "Height cm"], ["kg", "Total kg"]] as const;
const MAX_ITEMS = 20;

function Option({ name, label, field, hint, type = "text" }: { name: string; label: string; field: string; hint: string; type?: string }) {
  const [on, setOn] = useState(false);
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name={name} checked={on} onChange={(event) => setOn(event.target.checked)} />
        {label}
      </label>
      {on && <input name={field} type={type} required placeholder={hint} className={box} min={type === "number" ? 1 : undefined} />}
    </div>
  );
}

export default function Quote() {
  const [items, setItems] = useState<Item[]>([empty]);
  const [formVersion, setFormVersion] = useState(0);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [pending, start] = useTransition();
  const weight = weights(items);

  function updateItem(index: number, key: keyof Item, value: number) {
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item,
      ),
    );
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setMessage("");
    setSuccess(false);

    start(async () => {
      const result = await submitRfq({ ...form, items });
      setMessage(result.message);
      setSuccess(result.success);

      if (result.success) {
        // Reset all native inputs and child Option checkbox state by remounting
        // the form, while keeping the confirmation message outside the form.
        setItems([{ ...empty }]);
        setFormVersion((current) => current + 1);
      }
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-5 sm:p-7">
      {message && (
        <p
          role={success ? "status" : "alert"}
          aria-live="polite"
          className={success
            ? "rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900"
            : "rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"}
        >
          {message}
        </p>
      )}

      <form key={formVersion} onSubmit={send} className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Request an air-freight quotation</h1>
          <p className="mt-1 text-sm text-slate-600">
            Enter your route and cargo details. Our pricing team will review your request.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {(["origin", "destination"] as const).map((name, index) => (
            <label key={name} className="block text-sm capitalize">
              {name}
              <select name={name} className={box + " mt-1"} defaultValue={HUBS[index]}>
                {HUBS.map((hub) => <option key={hub} value={hub}>{hub}</option>)}
              </select>
            </label>
          ))}
        </div>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">Cargo details</h2>
            <p className="text-xs text-slate-500">{items.length} of {MAX_ITEMS} items</p>
          </div>

          {items.map((item, index) => (
            <div key={index} className="space-y-2 rounded-md border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Cargo item {index + 1}</p>
                <button
                  type="button"
                  disabled={items.length === 1}
                  onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                  className="text-sm text-red-700 underline disabled:opacity-40"
                >
                  Remove
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {fields.map(([key, label]) => (
                  <label key={key} className="text-xs">
                    {label}
                    <input
                      type="number"
                      min={key === "pcs" ? 1 : 0.01}
                      step={key === "pcs" ? 1 : "any"}
                      max={key === "pcs" ? 1000 : 10000}
                      required
                      className={box + " mt-1"}
                      value={item[key]}
                      onChange={(event) => updateItem(index, key, Number(event.target.value))}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}

          <button
            type="button"
            disabled={items.length >= MAX_ITEMS}
            onClick={() => setItems((current) => [...current, { ...empty }])}
            className="text-sm font-semibold text-amber-800 underline disabled:opacity-40"
          >
            Add another cargo item
          </button>

          <div className="grid gap-2 rounded-md bg-slate-50 p-4 text-sm sm:grid-cols-3">
            <p>Gross weight: <strong>{weight.gross.toFixed(2)} kg</strong></p>
            <p>Volumetric weight: <strong>{weight.volumetric.toFixed(2)} kg</strong></p>
            <p>Chargeable weight: <strong>{weight.chargeable} kg</strong></p>
          </div>
        </section>

        <section className="space-y-3 border-t pt-4">
          <h2 className="font-bold">Additional services</h2>
          <Option name="pickup" label="Pick up cargo from my address" field="pickupAddress" hint="Full pickup address" />
          <Option name="delivery" label="Deliver cargo to the recipient" field="deliveryAddress" hint="Full delivery address" />
          <Option name="insure" label="Request cargo insurance" field="value" hint="Declared value of goods in naira" type="number" />
        </section>

        <section className="grid gap-3 border-t pt-4 sm:grid-cols-2">
          <label className="text-sm">
            Email address
            <input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" className={box + " mt-1"} />
          </label>
          <label className="text-sm">
            Phone number
            <input name="phone" required pattern="\\+234[0-9]{10}" placeholder="+2348031234567" className={box + " mt-1"} />
          </label>
        </section>

        <p className="text-xs text-slate-500">
          Payment is required before cargo is booked on a flight. Submitting this form does not guarantee a booking or a particular flight date.
        </p>

        <button
          disabled={pending || weight.chargeable <= 0}
          className="w-full rounded-md bg-amber-500 p-3 font-semibold text-slate-950 disabled:opacity-50"
        >
          {pending ? "Sending request..." : "Send quotation request"}
        </button>
      </form>
    </div>
  );
}
