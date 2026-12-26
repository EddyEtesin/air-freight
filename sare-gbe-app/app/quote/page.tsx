"use client";
import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2, Weight } from "lucide-react";
import { HUBS } from "@/lib/validations";
import { weights, type Item } from "@/lib/pricing";
import { submitRfq } from "./actions";

const input = "min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const empty: Item = { pcs: 1, l: 0, w: 0, h: 0, kg: 0 };
const fields = [["pcs", "Pieces"], ["l", "Length (cm)"], ["w", "Width (cm)"], ["h", "Height (cm)"], ["kg", "Actual weight (kg)"]] as const;

function Option({ name, label, field, hint, type = "text" }: { name: string; label: string; field: string; hint: string; type?: string }) {
  const [on, setOn] = useState(false);
  return <div className="rounded-xl border border-slate-200 p-3">
    <label className="flex min-h-7 items-start gap-2 text-sm font-medium text-slate-700"><input className="mt-0.5 size-4 accent-amber-500" type="checkbox" name={name} checked={on} onChange={(event) => setOn(event.target.checked)} />{label}</label>
    {on && <input name={field} type={type} required placeholder={hint} className={input + " mt-2"} />}
  </div>;
}

export default function Quote() {
  const [items, setItems] = useState<Item[]>([{ ...empty }]);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const calculated = weights(items);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    start(async () => setMessage(await submitRfq({ ...form, items })));
  }

  return <main className="mx-auto max-w-4xl px-4 py-9 sm:px-6 sm:py-14">
    <div className="mb-6"><Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={15}/> Home</Link><p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-amber-700">Air freight quotation</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-[#0B132B] sm:text-4xl">Tell us about your cargo.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">Enter the route and package measurements. The customer tariff is applied automatically where an active rate card is configured.</p></div>
    <form onSubmit={send} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <section><h2 className="font-bold text-slate-900">Route</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(["origin", "destination"] as const).map((name, index) => <label key={name} className="block text-xs font-semibold capitalize text-slate-700">{name}<select name={name} className={input + " mt-1"} defaultValue={HUBS[index]}>{HUBS.map((hub) => <option key={hub} value={hub}>{hub}</option>)}</select></label>)}
      </div></section>

      <section className="border-t border-slate-100 pt-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Cargo measurements</h2><p className="mt-1 text-xs leading-5 text-slate-500">Add each package type as a separate line.</p></div><span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"><Weight size={14}/>{calculated.chargeable} kg chargeable</span></div>
        <div className="mt-4 space-y-3">
          {items.map((item, index) => <div key={index} className="rounded-xl border border-slate-200 p-3 sm:p-4">
            <div className="mb-3 flex items-center justify-between"><p className="text-xs font-bold text-slate-700">Package group {index + 1}</p>{items.length > 1 && <button type="button" aria-label={"Remove package group " + (index + 1)} onClick={() => setItems(items.filter((_, i) => i !== index))} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"><Trash2 size={13}/> Remove</button>}</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{fields.map(([key, label]) => <label key={key} className="block text-[11px] font-semibold leading-4 text-slate-600">{label}<input type="number" min="0" step="any" inputMode="decimal" required className={input + " mt-1"} value={item[key] || ""} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, [key]: Number(event.target.value) } : row))}/></label>)}</div>
          </div>)}
        </div>
        <button type="button" onClick={() => setItems((current) => current.length < 20 ? [...current, { ...empty }] : current)} disabled={items.length >= 20} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:border-amber-400 disabled:opacity-40"><Plus size={15}/> Add package group</button>
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center"><div><p className="text-[10px] text-slate-500">Actual weight</p><p className="mt-1 text-sm font-bold text-slate-900">{calculated.gross.toFixed(2)} kg</p></div><div><p className="text-[10px] text-slate-500">Volumetric</p><p className="mt-1 text-sm font-bold text-slate-900">{calculated.volumetric.toFixed(2)} kg*</p></div><div><p className="text-[10px] text-slate-500">Chargeable</p><p className="mt-1 text-sm font-bold text-amber-800">{calculated.chargeable} kg</p></div></div>
        <p className="mt-2 text-[11px] leading-5 text-slate-400">*The final volumetric weight is calculated using the applicable carrier divisor in the tariff settings.</p>
      </section>

      <section className="border-t border-slate-100 pt-5"><h2 className="font-bold text-slate-900">Optional services</h2><div className="mt-3 grid gap-2 sm:grid-cols-3"><Option name="pickup" label="Pickup from my address" field="pickupAddress" hint="Pickup address"/><Option name="delivery" label="Delivery to recipient" field="deliveryAddress" hint="Delivery address"/><Option name="insure" label="Insure the cargo" field="value" hint="Declared goods value in NGN" type="number"/></div></section>

      <section className="border-t border-slate-100 pt-5"><h2 className="font-bold text-slate-900">Your contact details</h2><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-slate-700">Email address<input className={input + " mt-1"} name="email" type="email" autoComplete="email" required/></label><label className="block text-xs font-semibold text-slate-700">Phone number<input className={input + " mt-1"} name="phone" type="tel" inputMode="tel" placeholder="+2348012345678" autoComplete="tel" required/></label></div></section>
      <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">You need a customer account to save requests, accept quotations and manage payments. <Link href="/customer/login?next=/quote" className="font-semibold text-amber-800 underline underline-offset-4">Sign in</Link> or <Link href="/customer/register" className="font-semibold text-amber-800 underline underline-offset-4">create an account</Link>.</div>
      <button disabled={pending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-[#0B132B] transition hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60">{pending ? "Submitting request..." : "Submit and calculate quotation"}{!pending && <ArrowRight size={16}/>}</button>
      {message && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">{message} <Link href="/dashboard" className="font-bold underline underline-offset-4">Open My shipments</Link></p>}
    </form>
  </main>;
}
