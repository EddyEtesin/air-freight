"use client";
import { useState, useTransition, type FormEvent } from "react";
import { HUBS } from "@/lib/validations";
import { weights, type Item } from "@/lib/pricing";
import { submitRfq } from "./actions";

const box = "w-full border rounded-md p-2";
const empty: Item = { pcs: 1, l: 0, w: 0, h: 0, kg: 0 };
const fields = [["pcs", "Pieces"], ["l", "Length cm"], ["w", "Width cm"], ["h", "Height cm"], ["kg", "Total kg"]] as const;

function Option({ name, label, field, hint, type = "text" }: { name: string; label: string; field: string; hint: string; type?: string }) {
  const [on, setOn] = useState(false);
  return (
    <div>
      <label className="flex gap-2"><input type="checkbox" name={name} checked={on} onChange={(e) => setOn(e.target.checked)} />{label}</label>
      {on && <input name={field} type={type} required placeholder={hint} className={box} />}
    </div>
  );
}

export default function Quote() {
  const [items, setItems] = useState<Item[]>([empty]);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const w = weights(items);

  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    start(async () => setMessage(await submitRfq({ ...form, items })));
  }

  return (
    <form onSubmit={send} className="max-w-xl mx-auto p-4 space-y-3">
      <h1 className="text-2xl font-bold">Request a quote</h1>
      {(["origin", "destination"] as const).map((name, n) => (
        <label key={name} className="block capitalize">{name}
          <select name={name} className={box} defaultValue={HUBS[n]}>
            {HUBS.map((h) => <option key={h}>{h}</option>)}
          </select>
        </label>
      ))}
      {items.map((item, n) => (
        <div key={n} className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {fields.map(([key, label]) => (
            <label key={key} className="text-sm">{label}
              <input type="number" min="0" step="any" className={box} value={item[key] || ""}
                onChange={(e) => setItems(items.map((x, j) => (j === n ? { ...x, [key]: Number(e.target.value) } : x)))} />
            </label>
          ))}
        </div>
      ))}
      <button type="button" className="underline" onClick={() => setItems([...items, empty])}>Add another item</button>
      <p>Chargeable weight: <b>{w.chargeable} kg</b></p>
      <Option name="pickup" label="Pick up from my address" field="pickupAddress" hint="Pickup address" />
      <Option name="delivery" label="Deliver to the recipient" field="deliveryAddress" hint="Delivery address" />
      <Option name="insure" label="Insure my cargo" field="value" hint="Value of goods in naira" type="number" />
      <input name="email" type="email" required placeholder="Email" className={box} />
      <input name="phone" required placeholder="+2348031234567" className={box} />
      <p className="text-sm">Payment is required before your cargo is put on a flight.</p>
      <button disabled={pending} className="w-full rounded-md bg-amber-500 text-slate-900 p-3 font-semibold disabled:opacity-50">
        {pending ? "Sending..." : "Send request"}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}