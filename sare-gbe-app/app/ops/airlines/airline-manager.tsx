"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  BadgeCheck, Building2, CirclePlus, ClipboardList, FileText, Plane, ShieldCheck, UploadCloud,
} from "lucide-react";
import {
  createCarrierTariff, getCarrierDocumentUrl, saveCarrierContact, saveCarrierProfile,
  setCarrierDocumentStatus, setCarrierTariffStatus, uploadCarrierDocument,
} from "./actions";

type Carrier = {
  id: string; code: string; name: string; carrier_type: string; is_active: boolean;
  legal_name: string | null; iata_airline_code: string | null; icao_code: string | null;
  country_code: string; website_url: string | null; cargo_account_reference: string | null;
  contract_reference: string | null; settlement_terms: string | null; commercial_notes: string | null;
};
type Airport = { iata_code: string; name: string; city: string; state: string | null };
type Contact = {
  id: string; carrier_id: string; contact_type: string; contact_name: string;
  job_title: string | null; email: string | null; phone: string | null;
  station_iata: string | null; notes: string | null; is_primary: boolean;
};
type Bracket = {
  id: string; rate_class: string; min_weight_kg: number; max_weight_kg: number | null;
  pricing_method: string; flat_fee: number; base_fee: number; per_kg_fee: number;
  minimum_charge: number; notes: string | null;
};
type Surcharge = {
  id: string; code: string; name: string; calculation_basis: string; amount: number;
  currency: string; minimum_amount: number | null; maximum_amount: number | null;
  is_mandatory: boolean; conditions: string | null;
};
type Tariff = {
  id: string; carrier_id: string; tariff_name: string; rate_reference: string | null;
  origin_iata: string; destination_iata: string; commodity: string; service_level: string;
  rate_type: string; currency: string; minimum_charge: number; vat_included: boolean | null;
  effective_from: string; effective_to: string | null; status: string;
  source_reference: string | null; approval_note: string | null;
  carrier_tariff_brackets: Bracket[]; carrier_surcharges: Surcharge[];
};
type Document = {
  id: string; carrier_id: string; tariff_id: string | null; document_type: string;
  document_name: string; original_file_name: string; file_size_bytes: number;
  source_reference: string | null; received_on: string; effective_from: string | null;
  effective_to: string | null; verification_status: string; verification_note: string | null; notes: string | null;
  carriers: { name: string; code: string } | null;
};
type Props = {
  carriers: Carrier[]; airports: Airport[]; contacts: Contact[]; tariffs: Tariff[];
  documents: Document[]; isAdmin: boolean; loadError?: string;
};

type BracketDraft = {
  rate_class: string; min_weight_kg: string; max_weight_kg: string;
  pricing_method: "straight_per_kg" | "flat_fee" | "base_plus_per_kg";
  flat_fee: string; base_fee: string; per_kg_fee: string; minimum_charge: string; notes: string;
};
type SurchargeDraft = {
  code: string; name: string;
  calculation_basis: "fixed_per_shipment" | "per_chargeable_kg" | "per_piece" | "percentage_of_freight" | "percentage_of_declared_value";
  amount: string; minimum_amount: string; maximum_amount: string; is_mandatory: boolean; conditions: string;
};

const inputClass = "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const labelClass = "block text-xs font-semibold text-slate-600";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B132B] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50";
const subtleButton = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const tabs = [
  { id: "airlines", label: "Airline profiles", icon: Building2 },
  { id: "tariffs", label: "Buy-rate tariffs", icon: ClipboardList },
  { id: "documents", label: "Source documents", icon: FileText },
] as const;
type TabId = (typeof tabs)[number]["id"];

const contactLabels: Record<string, string> = {
  sales: "Cargo sales",
  cargo_operations: "Cargo operations",
  station_operations: "Station operations",
  accounts: "Accounts and settlement",
  claims: "Claims",
  other: "Other",
};
const documentLabels: Record<string, string> = {
  tariff_sheet: "Commercial tariff sheet",
  contract: "Contract or agreement",
  cargo_acceptance_guide: "Cargo acceptance guide",
  flight_schedule: "Flight schedule",
  surcharge_sheet: "Surcharge sheet",
  conditions_of_carriage: "Conditions of carriage",
  claims_policy: "Claims policy",
  invoice: "Invoice",
  sample_air_waybill: "Sample air waybill",
  other: "Other",
};
const statusClass = (status: string) =>
  status === "approved" || status === "verified"
    ? "bg-emerald-50 text-emerald-700"
    : status === "rejected"
      ? "bg-red-50 text-red-700"
      : status === "pending_approval" || status === "pending"
        ? "bg-amber-50 text-amber-800"
        : "bg-slate-100 text-slate-600";
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(amount ?? 0));
const today = () => new Date().toISOString().slice(0, 10);

function Status({ value }: { value: string }) {
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold " + statusClass(value)}>{value.replaceAll("_", " ")}</span>;
}
function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={labelClass + " " + className}>{label}{children}</label>;
}

export default function AirlineManager({ carriers, airports, contacts, tariffs, documents, isAdmin, loadError }: Props) {
  const [tab, setTab] = useState<TabId>("airlines");
  const [busy, startTransition] = useTransition();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function showResult(result: { error?: string; success?: boolean }, successText: string) {
    if (result.error) {
      setError(result.error ?? "Could not open the document.");
      setNotice("");
      return false;
    }
    setError("");
    setNotice(successText);
    return true;
  }

  function submitProfile(event: FormEvent<HTMLFormElement>, carrierId: string) {
    event.preventDefault();
    const data: Record<string, unknown> = Object.fromEntries(new FormData(event.currentTarget).entries());
    data.carrier_id = carrierId;
    startTransition(async () => {
      const result = await saveCarrierProfile(data);
      if (showResult(result, "Airline profile saved.")) window.location.reload();
    });
  }

  function submitContact(event: FormEvent<HTMLFormElement>, carrierId: string) {
    event.preventDefault();
    const data: Record<string, unknown> = Object.fromEntries(new FormData(event.currentTarget).entries());
    data.carrier_id = carrierId;
    data.is_primary = data.is_primary === "on";
    startTransition(async () => {
      const result = await saveCarrierContact(data);
      if (showResult(result, "Airline contact saved.")) window.location.reload();
    });
  }

  function submitTariff(event: FormEvent<HTMLFormElement>, payload: Record<string, unknown>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await createCarrierTariff(payload);
      if (showResult(result, "Draft airline tariff created. Upload its source document before submitting it for approval.")) {
        window.location.reload();
      }
    });
  }

  function changeTariffStatus(id: string, status: "pending_approval" | "approved" | "rejected", note = "") {
    startTransition(async () => {
      const result = await setCarrierTariffStatus(id, status, note);
      if (showResult(result, "Tariff status updated.")) window.location.reload();
    });
  }

  function reviewDocument(id: string, status: "verified" | "rejected") {
    const note = status === "rejected" ? "Document rejected after administrative review." : "";
    startTransition(async () => {
      const result = await setCarrierDocumentStatus(id, status, note);
      if (showResult(result, "Document review saved.")) window.location.reload();
    });
  }

  function openDocument(id: string) {
    startTransition(async () => {
      const result = await getCarrierDocumentUrl(id);
      if ("error" in result) {
        setError(result.error ?? "Could not open the document.");
        return;
      }
      window.location.assign(result.url);
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-amber-700">Commercial operations</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">Airline commercial management</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            Maintain airline relationships, record supplier buy rates and retain the source documents behind every commercial figure.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          <ShieldCheck size={15} className="text-emerald-600" /> Private staff workspace
        </div>
      </div>

      {loadError && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">Could not load airline records: {loadError}</div>}
      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Registered airlines</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{carriers.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Buy-rate tariffs</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{tariffs.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Approved tariffs</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{tariffs.filter((t) => t.status === "approved").length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Source documents</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{documents.length}</p>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className={"inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold transition " +
              (tab === id ? "border-amber-500 text-slate-950" : "border-transparent text-slate-500 hover:text-slate-900")}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === "airlines" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-950">Registered airline profiles</h2>
              <p className="mt-1 text-xs text-slate-500">Complete the commercial and operational contact details for each airline.</p>
            </div>
          </div>
          {carriers.map((carrier) => {
            const carrierContacts = contacts.filter((c) => c.carrier_id === carrier.id);
            return (
              <article key={carrier.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-700"><Plane size={18} /></span>
                    <div>
                      <h3 className="font-bold text-slate-950">{carrier.name}</h3>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">{carrier.code} · {carrier.iata_airline_code || "IATA code not recorded"} · {carrier.icao_code || "ICAO code not recorded"}</p>
                    </div>
                  </div>
                  <Status value={carrier.is_active ? "active" : "inactive"} />
                </div>
                <div className="grid gap-5 p-5 xl:grid-cols-[1.15fr_.85fr]">
                  <form onSubmit={(event) => submitProfile(event, carrier.id)} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Legal airline name"><input name="legal_name" defaultValue={carrier.legal_name ?? carrier.name} className={inputClass} placeholder="Full registered name" /></Field>
                      <Field label="Country code"><input required name="country_code" defaultValue={carrier.country_code || "NG"} className={inputClass} maxLength={2} placeholder="NG" /></Field>
                      <Field label="IATA airline code"><input name="iata_airline_code" defaultValue={carrier.iata_airline_code ?? ""} className={inputClass} maxLength={3} placeholder="Official airline designator" /></Field>
                      <Field label="ICAO airline code"><input name="icao_code" defaultValue={carrier.icao_code ?? ""} className={inputClass} maxLength={4} placeholder="Four-letter code" /></Field>
                      <Field label="Website"><input name="website_url" defaultValue={carrier.website_url ?? ""} className={inputClass} placeholder="https://" /></Field>
                      <Field label="Cargo account reference"><input name="cargo_account_reference" defaultValue={carrier.cargo_account_reference ?? ""} className={inputClass} placeholder="Your account number with the airline" /></Field>
                      <Field label="Contract reference"><input name="contract_reference" defaultValue={carrier.contract_reference ?? ""} className={inputClass} placeholder="Agreement or contract ID" /></Field>
                      <Field label="Settlement terms"><input name="settlement_terms" defaultValue={carrier.settlement_terms ?? ""} className={inputClass} placeholder="Prepaid, weekly invoice, credit terms..." /></Field>
                    </div>
                    <Field label="Commercial notes"><textarea name="commercial_notes" defaultValue={carrier.commercial_notes ?? ""} rows={3} className={inputClass} placeholder="Commercial contacts, account conditions and notes..." /></Field>
                    <button disabled={busy} className={buttonClass}>Save airline profile</button>
                  </form>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900">Airline contacts</h4>
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{carrierContacts.length} saved</span>
                    </div>
                    <div className="space-y-2">
                      {carrierContacts.map((contact) => (
                        <div key={contact.id} className="rounded-xl border border-slate-100 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-slate-900">{contact.contact_name}</p>
                              <p className="mt-0.5 text-[10px] text-amber-700">{contactLabels[contact.contact_type] ?? contact.contact_type}{contact.is_primary ? " · Primary" : ""}</p>
                            </div>
                            {contact.station_iata && <span className="rounded bg-slate-100 px-2 py-1 font-mono text-[10px]">{contact.station_iata}</span>}
                          </div>
                          <p className="mt-2 text-[11px] text-slate-600">{contact.job_title || "Role not specified"}</p>
                          <p className="mt-1 text-[11px] text-slate-500">{contact.email || "No email"} {contact.phone ? " · " + contact.phone : ""}</p>
                        </div>
                      ))}
                      {!carrierContacts.length && <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-400">No airline contacts have been recorded.</p>}
                    </div>
                    <details className="rounded-xl border border-slate-200 p-3">
                      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-slate-700"><CirclePlus size={14} /> Add contact</summary>
                      <form onSubmit={(event) => submitContact(event, carrier.id)} className="mt-3 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Contact type">
                            <select name="contact_type" className={inputClass}>
                              {Object.entries(contactLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                          </Field>
                          <Field label="Contact name"><input required name="contact_name" className={inputClass} placeholder="Full name" /></Field>
                          <Field label="Job title"><input name="job_title" className={inputClass} placeholder="Cargo sales manager" /></Field>
                          <Field label="Station IATA code"><select name="station_iata" className={inputClass}><option value="">Not station-specific</option>{airports.map((a) => <option key={a.iata_code} value={a.iata_code}>{a.iata_code} · {a.city}</option>)}</select></Field>
                          <Field label="Email"><input name="email" type="email" className={inputClass} placeholder="name@airline.com" /></Field>
                          <Field label="Phone"><input name="phone" className={inputClass} placeholder="+234..." /></Field>
                        </div>
                        <Field label="Notes"><input name="notes" className={inputClass} placeholder="Office hours, escalation contact..." /></Field>
                        <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" name="is_primary" className="accent-amber-500" /> Primary contact for this contact type</label>
                        <button disabled={busy} className={buttonClass}>Save contact</button>
                      </form>
                    </details>
                  </div>
                </div>
              </article>
            );
          })}
          {!carriers.length && <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">No airline carriers have been registered. Add an airline in Tariff Manager → Carriers first.</div>}
        </section>
      )}

      {tab === "tariffs" && (
        <section className="space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-950">Airline buy-rate tariffs</h2>
            <p className="mt-1 text-xs text-slate-500">These are supplier costs from the airline. They do not set customer selling prices or modify the existing retail rate cards.</p>
          </div>
          <TariffForm carriers={carriers} airports={airports} busy={busy} onSubmit={submitTariff} />
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Recorded tariffs</h3>
            {tariffs.map((tariff) => {
              const carrier = carriers.find((c) => c.id === tariff.carrier_id);
              const commercialDocuments = documents.filter((d) => d.carrier_id === tariff.carrier_id && (!d.tariff_id || d.tariff_id === tariff.id) && ["tariff_sheet", "contract", "surcharge_sheet"].includes(d.document_type));
              const docCount = commercialDocuments.length;
              return (
                <article key={tariff.id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wide text-slate-400">{carrier?.code ?? "AIRLINE"} · {tariff.rate_type} · {tariff.commodity.replaceAll("_", " ")}</p>
                      <h4 className="mt-1 text-sm font-bold text-slate-950">{tariff.tariff_name}</h4>
                      <p className="mt-1 text-xs text-slate-500">{carrier?.name ?? "Unknown airline"} · {tariff.origin_iata} → {tariff.destination_iata} · {tariff.service_level}</p>
                    </div>
                    <Status value={tariff.status} />
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-4">
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">Currency</p><p className="mt-1 text-sm font-semibold">{tariff.currency}</p></div>
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">Minimum charge</p><p className="mt-1 text-sm font-semibold">{money(Number(tariff.minimum_charge), tariff.currency)}</p></div>
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">Effective from</p><p className="mt-1 text-sm font-semibold">{tariff.effective_from}</p></div>
                    <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">Source documents</p><p className="mt-1 text-sm font-semibold">{docCount}</p></div>
                  </div>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead className="text-[10px] uppercase tracking-wide text-slate-400"><tr><th className="py-2 pr-3">Class</th><th className="py-2 pr-3">Weight from</th><th className="py-2 pr-3">Weight to</th><th className="py-2 pr-3">Pricing method</th><th className="py-2 pr-3">Rate / amount</th><th className="py-2">Minimum</th></tr></thead>
                      <tbody className="divide-y divide-slate-100">{tariff.carrier_tariff_brackets.map((b) => <tr key={b.id}><td className="py-2 pr-3 font-semibold">{b.rate_class}</td><td className="py-2 pr-3">{b.min_weight_kg} kg</td><td className="py-2 pr-3">{b.max_weight_kg ?? "No limit"}</td><td className="py-2 pr-3">{b.pricing_method.replaceAll("_", " ")}</td><td className="py-2 pr-3">{b.pricing_method === "flat_fee" ? money(b.flat_fee, tariff.currency) : b.pricing_method === "base_plus_per_kg" ? money(b.base_fee, tariff.currency) + " + " + money(b.per_kg_fee, tariff.currency) + " / kg" : money(b.per_kg_fee, tariff.currency) + " / kg"}</td><td className="py-2">{money(b.minimum_charge, tariff.currency)}</td></tr>)}</tbody>
                    </table>
                  </div>
                  {tariff.carrier_surcharges.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{tariff.carrier_surcharges.map((s) => <span key={s.id} className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-900">{s.name} · {money(s.amount, tariff.currency)} · {s.calculation_basis.replaceAll("_", " ")}</span>)}</div>}
                  {tariff.approval_note && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Review note: {tariff.approval_note}</p>}
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {tariff.status === "draft" || tariff.status === "rejected" ? <button disabled={busy || docCount === 0} onClick={() => changeTariffStatus(tariff.id, "pending_approval")} className={buttonClass}>Submit for approval</button> : null}
                    {isAdmin && tariff.status === "pending_approval" && <>
                      <button disabled={busy || !documents.some((d) => d.carrier_id === tariff.carrier_id && (!d.tariff_id || d.tariff_id === tariff.id) && d.verification_status === "verified")} onClick={() => changeTariffStatus(tariff.id, "approved")} className={buttonClass}><BadgeCheck size={14} /> Approve tariff</button>
                      <button disabled={busy} onClick={() => changeTariffStatus(tariff.id, "rejected", "Rejected after administrative review.")} className={subtleButton}>Reject</button>
                    </>}
                    <span className="text-[10px] text-slate-400">{tariff.rate_reference ? "Ref: " + tariff.rate_reference : "No airline reference entered"} · {tariff.vat_included === null ? "VAT treatment not confirmed" : tariff.vat_included ? "VAT included" : "VAT excluded"}</span>
                  </div>
                </article>
              );
            })}
            {!tariffs.length && <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No airline buy-rate tariffs have been recorded yet.</div>}
          </div>
        </section>
      )}

      {tab === "documents" && (
        <section className="space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-950">Airline source documents</h2>
            <p className="mt-1 text-xs text-slate-500">Upload official rate sheets, contracts and operating guides. Files are held in a private Supabase Storage bucket.</p>
          </div>
          <DocumentUploadForm carriers={carriers} tariffs={tariffs} busy={busy} />
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-4"><h3 className="text-sm font-bold">Document register</h3></div>
            <div className="divide-y divide-slate-100">
              {documents.map((doc) => {
                const linkedTariff = tariffs.find((t) => t.id === doc.tariff_id);
                return (
                  <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><FileText size={16} /></span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">{doc.document_name}</p>
                        <p className="mt-1 truncate text-[10px] text-slate-500">{doc.carriers?.name ?? "Airline"} · {documentLabels[doc.document_type] ?? doc.document_type} · {doc.original_file_name}</p>
                        <p className="mt-1 text-[10px] text-slate-400">{doc.received_on}{linkedTariff ? " · " + linkedTariff.tariff_name : ""}{doc.source_reference ? " · " + doc.source_reference : ""}</p>
                        {doc.notes && <p className="mt-1 text-[10px] text-slate-500">{doc.notes}</p>}{doc.verification_note && <p className="mt-1 text-[10px] text-red-600">{doc.verification_note}</p>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Status value={doc.verification_status} />
                      <button type="button" disabled={busy} onClick={() => openDocument(doc.id)} className={subtleButton}>Open file</button>
                      {isAdmin && doc.verification_status === "pending" && <>
                        <button type="button" disabled={busy} onClick={() => reviewDocument(doc.id, "verified")} className={buttonClass}>Verify</button>
                        <button type="button" disabled={busy} onClick={() => reviewDocument(doc.id, "rejected")} className={subtleButton}>Reject</button>
                      </>}
                    </div>
                  </div>
                );
              })}
              {!documents.length && <p className="p-8 text-center text-sm text-slate-500">No airline source documents have been uploaded.</p>}
            </div>
          </div>
          {!isAdmin && <p className="text-[11px] text-slate-500">Document verification and tariff approval are restricted to administrators. Pricing staff can prepare draft tariffs and submit them for approval.</p>}
        </section>
      )}

      {busy && <div className="fixed bottom-5 right-5 z-50 rounded-lg bg-[#0B132B] px-4 py-2 text-xs font-semibold text-white shadow-lg">Saving airline records…</div>}
    </div>
  );
}

function TariffForm({
  carriers, airports, busy, onSubmit,
}: {
  carriers: Carrier[]; airports: Airport[]; busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>, payload: Record<string, unknown>) => void;
}) {
  const [brackets, setBrackets] = useState<BracketDraft[]>([{
    rate_class: "N", min_weight_kg: "0", max_weight_kg: "", pricing_method: "straight_per_kg",
    flat_fee: "0", base_fee: "0", per_kg_fee: "0", minimum_charge: "0", notes: "",
  }]);
  const [surcharges, setSurcharges] = useState<SurchargeDraft[]>([]);
  const [currency, setCurrency] = useState("NGN");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const form = new FormData(event.currentTarget);
    const payload = {
      carrier_id: String(form.get("carrier_id") ?? ""),
      tariff_name: String(form.get("tariff_name") ?? ""),
      rate_reference: String(form.get("rate_reference") ?? ""),
      origin_iata: String(form.get("origin_iata") ?? ""),
      destination_iata: String(form.get("destination_iata") ?? ""),
      commodity: String(form.get("commodity") ?? "general"),
      service_level: String(form.get("service_level") ?? "standard"),
      rate_type: String(form.get("rate_type") ?? "contract"),
      currency,
      minimum_charge: Number(form.get("minimum_charge") ?? 0),
      vat_included: form.get("vat_included") === "unknown" ? null : form.get("vat_included") === "yes",
      effective_from: String(form.get("effective_from") ?? ""),
      effective_to: String(form.get("effective_to") ?? "") || null,
      source_reference: String(form.get("source_reference") ?? ""),
      brackets: brackets.map((b) => ({
        ...b,
        min_weight_kg: Number(b.min_weight_kg),
        max_weight_kg: b.max_weight_kg === "" ? null : Number(b.max_weight_kg),
        flat_fee: Number(b.flat_fee),
        base_fee: Number(b.base_fee),
        per_kg_fee: Number(b.per_kg_fee),
        minimum_charge: Number(b.minimum_charge),
      })),
      surcharges: surcharges.map((s) => ({
        ...s,
        amount: Number(s.amount),
        minimum_amount: s.minimum_amount === "" ? null : Number(s.minimum_amount),
        maximum_amount: s.maximum_amount === "" ? null : Number(s.maximum_amount),
        effective_from: null,
        effective_to: null,
      })),
    };
    onSubmit(event, payload);
  }

  function updateBracket(index: number, key: keyof BracketDraft, value: string) {
    setBrackets((current) => current.map((row, i) => i === index ? { ...row, [key]: value } : row));
  }
  function updateSurcharge(index: number, key: keyof SurchargeDraft, value: string | boolean) {
    setSurcharges((current) => current.map((row, i) => i === index ? { ...row, [key]: value } : row));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-2"><CirclePlus size={16} className="text-amber-600" /><h3 className="text-sm font-bold">Record an airline tariff</h3></div>
      <p className="text-xs leading-relaxed text-slate-500">Enter the values exactly as supplied by the airline. This saves a draft only. Attach the source document and complete the review before using it commercially.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Airline"><select required name="carrier_id" className={inputClass}><option value="">Select airline</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}</select></Field>
        <Field label="Tariff name"><input required name="tariff_name" className={inputClass} placeholder="e.g. Domestic cargo tariff" /></Field>
        <Field label="Airline tariff reference"><input name="rate_reference" className={inputClass} placeholder="Reference on tariff sheet" /></Field>
        <Field label="Rate type"><select name="rate_type" className={inputClass}><option value="contract">Contract</option><option value="spot">Spot</option><option value="promotional">Promotional</option><option value="one_off">One-off</option></select></Field>
        <Field label="Origin airport"><select required name="origin_iata" className={inputClass}><option value="">Select origin</option>{airports.map((a) => <option key={a.iata_code} value={a.iata_code}>{a.iata_code} · {a.city}</option>)}</select></Field>
        <Field label="Destination airport"><select required name="destination_iata" className={inputClass}><option value="">Select destination</option>{airports.map((a) => <option key={a.iata_code} value={a.iata_code}>{a.iata_code} · {a.city}</option>)}</select></Field>
        <Field label="Commodity"><select name="commodity" className={inputClass}><option value="general">General cargo</option><option value="perishable">Perishable</option><option value="valuable">Valuable cargo</option><option value="dangerous_goods">Dangerous goods</option><option value="other">Other</option></select></Field>
        <Field label="Service level"><select name="service_level" className={inputClass}><option value="standard">Standard</option><option value="priority">Priority</option><option value="express">Express</option><option value="charter">Charter</option><option value="other">Other</option></select></Field>
        <Field label="Currency"><select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass}><option value="NGN">NGN</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option></select></Field>
        <Field label="Tariff minimum charge"><input required name="minimum_charge" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} /></Field>
        <Field label="VAT treatment"><select name="vat_included" className={inputClass}><option value="unknown">Not confirmed</option><option value="yes">Included in rate</option><option value="no">Added separately</option></select></Field>
        <Field label="Effective from"><input required name="effective_from" type="date" defaultValue={today()} className={inputClass} /></Field>
        <Field label="Effective to"><input name="effective_to" type="date" className={inputClass} /></Field>
        <Field label="Source / document reference" className="sm:col-span-2"><input name="source_reference" className={inputClass} placeholder="Filename, email reference or contract clause" /></Field>
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h4 className="text-xs font-bold text-slate-900">Weight breaks and rate classes</h4><p className="mt-1 text-[10px] text-slate-500">Preserve the airline&apos;s own class names and weight break points.</p></div>
          <button type="button" onClick={() => setBrackets((rows) => [...rows, { ...rows[rows.length - 1], min_weight_kg: rows[rows.length - 1]?.max_weight_kg || "0", max_weight_kg: "" }])} className={subtleButton}><CirclePlus size={13} /> Add weight break</button>
        </div>
        {brackets.map((b, index) => (
          <div key={index} className="rounded-xl border border-slate-200 p-3">
            <div className="mb-3 flex items-center justify-between"><p className="text-xs font-semibold text-slate-800">Weight break {index + 1}</p>{brackets.length > 1 && <button type="button" onClick={() => setBrackets((rows) => rows.filter((_, i) => i !== index))} className="text-xs text-red-600">Remove</button>}</div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Rate class"><input value={b.rate_class} onChange={(e) => updateBracket(index, "rate_class", e.target.value)} className={inputClass} placeholder="M, N, Q..." /></Field>
              <Field label="Minimum kg"><input type="number" min="0" step="0.001" value={b.min_weight_kg} onChange={(e) => updateBracket(index, "min_weight_kg", e.target.value)} className={inputClass} /></Field>
              <Field label="Maximum kg (blank = no limit)"><input type="number" min="0" step="0.001" value={b.max_weight_kg} onChange={(e) => updateBracket(index, "max_weight_kg", e.target.value)} className={inputClass} /></Field>
              <Field label="Pricing method"><select value={b.pricing_method} onChange={(e) => updateBracket(index, "pricing_method", e.target.value)} className={inputClass}><option value="straight_per_kg">Per chargeable kg</option><option value="flat_fee">Flat fee</option><option value="base_plus_per_kg">Base plus per kg</option></select></Field>
              {b.pricing_method === "flat_fee" ? <Field label={"Flat fee (" + currency + ")"}><input type="number" min="0" step="0.01" value={b.flat_fee} onChange={(e) => updateBracket(index, "flat_fee", e.target.value)} className={inputClass} /></Field> : <>
                {b.pricing_method === "base_plus_per_kg" && <Field label={"Base fee (" + currency + ")"}><input type="number" min="0" step="0.01" value={b.base_fee} onChange={(e) => updateBracket(index, "base_fee", e.target.value)} className={inputClass} /></Field>}
                <Field label={"Rate per kg (" + currency + ")"}><input type="number" min="0" step="0.01" value={b.per_kg_fee} onChange={(e) => updateBracket(index, "per_kg_fee", e.target.value)} className={inputClass} /></Field>
              </>}
              <Field label={"Minimum charge for this break (" + currency + ")"}><input type="number" min="0" step="0.01" value={b.minimum_charge} onChange={(e) => updateBracket(index, "minimum_charge", e.target.value)} className={inputClass} /></Field>
              <Field label="Airline notes"><input value={b.notes} onChange={(e) => updateBracket(index, "notes", e.target.value)} className={inputClass} placeholder="Minimum charge, pivot weight..." /></Field>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h4 className="text-xs font-bold text-slate-900">Airline surcharges</h4><p className="mt-1 text-[10px] text-slate-500">Record the airline&apos;s basis and conditions. Leave empty when no surcharge applies.</p></div>
          <button type="button" onClick={() => setSurcharges((rows) => [...rows, { code: "", name: "", calculation_basis: "fixed_per_shipment", amount: "0", minimum_amount: "", maximum_amount: "", is_mandatory: false, conditions: "" }])} className={subtleButton}><CirclePlus size={13} /> Add surcharge</button>
        </div>
        {surcharges.map((s, index) => (
          <div key={index} className="rounded-xl border border-slate-200 p-3">
            <div className="mb-3 flex items-center justify-between"><p className="text-xs font-semibold text-slate-800">Surcharge {index + 1}</p><button type="button" onClick={() => setSurcharges((rows) => rows.filter((_, i) => i !== index))} className="text-xs text-red-600">Remove</button></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Code"><input value={s.code} onChange={(e) => updateSurcharge(index, "code", e.target.value)} className={inputClass} placeholder="FUEL" /></Field>
              <Field label="Name"><input value={s.name} onChange={(e) => updateSurcharge(index, "name", e.target.value)} className={inputClass} placeholder="Fuel surcharge" /></Field>
              <Field label="Calculation basis"><select value={s.calculation_basis} onChange={(e) => updateSurcharge(index, "calculation_basis", e.target.value)} className={inputClass}><option value="fixed_per_shipment">Fixed per shipment</option><option value="per_chargeable_kg">Per chargeable kg</option><option value="per_piece">Per piece</option><option value="percentage_of_freight">% of freight</option><option value="percentage_of_declared_value">% of declared value</option></select></Field>
              <Field label={"Amount / percentage (" + currency + " or %)"}><input type="number" min="0" step="0.0001" value={s.amount} onChange={(e) => updateSurcharge(index, "amount", e.target.value)} className={inputClass} /></Field>
              <Field label="Minimum amount"><input type="number" min="0" step="0.01" value={s.minimum_amount} onChange={(e) => updateSurcharge(index, "minimum_amount", e.target.value)} className={inputClass} /></Field>
              <Field label="Maximum amount"><input type="number" min="0" step="0.01" value={s.maximum_amount} onChange={(e) => updateSurcharge(index, "maximum_amount", e.target.value)} className={inputClass} /></Field>
              <Field label="Conditions"><input value={s.conditions} onChange={(e) => updateSurcharge(index, "conditions", e.target.value)} className={inputClass} placeholder="When this charge applies" /></Field>
              <label className="flex items-center gap-2 self-end pb-3 text-xs text-slate-600"><input type="checkbox" checked={s.is_mandatory} onChange={(e) => updateSurcharge(index, "is_mandatory", e.target.checked)} className="accent-amber-500" /> Mandatory charge</label>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="max-w-xl text-[10px] leading-relaxed text-slate-400">Do not enter estimates. Save only amounts confirmed by an airline document, signed agreement or authorised airline contact.</p>
        <button disabled={busy || !carriers.length || airports.length < 2} className={buttonClass}>Save tariff as draft</button>
      </div>
    </form>
  );
}

function DocumentUploadForm({ carriers, tariffs, busy }: { carriers: Carrier[]; tariffs: Tariff[]; busy: boolean }) {
  const [carrierId, setCarrierId] = useState(carriers[0]?.id ?? "");
  const [tariffId, setTariffId] = useState("");
  const [documentType, setDocumentType] = useState("tariff_sheet");
  const filteredTariffs = tariffs.filter((t) => t.carrier_id === carrierId);
  const [message, setMessage] = useState("");
  const [uploading, startUpload] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("carrier_id", carrierId);
    formData.set("tariff_id", tariffId);
    formData.set("document_type", documentType);
    const received = formData.get("received_on");
    if (!received) formData.set("received_on", today());
    setMessage("");
    startUpload(async () => {
      const result = await uploadCarrierDocument(formData);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      window.location.reload();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-2"><UploadCloud size={16} className="text-amber-600" /><h3 className="text-sm font-bold">Upload airline document</h3></div>
      {message && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{message}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Airline"><select required value={carrierId} onChange={(e) => { setCarrierId(e.target.value); setTariffId(""); }} className={inputClass}><option value="">Select airline</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Link to tariff (optional)"><select value={tariffId} onChange={(e) => setTariffId(e.target.value)} className={inputClass}><option value="">General airline document</option>{filteredTariffs.map((t) => <option key={t.id} value={t.id}>{t.tariff_name} · {t.origin_iata}-{t.destination_iata}</option>)}</select></Field>
        <Field label="Document type"><select value={documentType} onChange={(e) => setDocumentType(e.target.value)} className={inputClass}>{Object.entries(documentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Document title"><input required name="document_name" className={inputClass} placeholder="Air Peace domestic cargo rates" /></Field>
        <Field label="Document / contract reference"><input name="source_reference" className={inputClass} placeholder="Reference number or email subject" /></Field>
        <Field label="Date received"><input name="received_on" type="date" defaultValue={today()} className={inputClass} /></Field>
        <Field label="Effective from"><input name="effective_from" type="date" className={inputClass} /></Field>
        <Field label="Effective to"><input name="effective_to" type="date" className={inputClass} /></Field>
        <Field label="File"><input required name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.xlsx,.xls,.csv,.docx,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className={inputClass} /></Field>
        <Field label="Notes"><input name="notes" className={inputClass} placeholder="Who supplied it, meeting date..." /></Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[10px] text-slate-400">Private storage · PDF, images, Excel, CSV or Word · Maximum 20 MB.</p>
        <button disabled={busy || uploading || !carriers.length} className={buttonClass}><UploadCloud size={14} /> Upload document</button>
      </div>
    </form>
  );
}
