"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Calculator,
  Clock3,
  FileText,
  MapPin,
  Package,
  Plane,
  RefreshCw,
  Send,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { calculateRfqTariffQuote, sendRfqTariffQuote } from "./actions";

type PackageItem = {
  pcs: number;
  l: number;
  w: number;
  h: number;
  kg: number;
};

type RfqDetails = {
  items?: PackageItem[];
  pickup?: boolean;
  delivery?: boolean;
  insure?: boolean;
  pickupAddress?: string;
  deliveryAddress?: string;
  value?: number;
};

export type RfqRecord = {
  id: string;
  origin: string;
  destination: string;
  chargeable_kg: number;
  contact_email: string;
  contact_phone: string;
  details: RfqDetails;
  created_at: string;
};

export type CarrierChoice = {
  id: string;
  code: string;
  name: string;
  carrier_type: string;
};

type AvailableSurcharge = {
  id: string;
  code: string;
  name: string;
  is_required: boolean;
  is_percentage: boolean;
  amount_ngn: number;
  percentage: number;
};

type QuotePreview = {
  rate_card_id: string;
  carrier_id: string;
  volumetric_divisor: number;
  volumetric_divisor_source: string;
  actual_weight_kg: number;
  volumetric_weight_kg: number;
  chargeable_weight_kg: number;
  base_freight_ngn: number;
  surcharges: { id: string; code: string; name: string; amount_ngn: number; required: boolean }[];
  surcharge_total_ngn: number;
  subtotal_ngn: number;
  vat_rate: number;
  vat_ngn: number;
  total_ngn: number;
  package_count: number;
  available_surcharges: AvailableSurcharge[];
  selected_surcharge_ids: string[];
};

type Props = {
  requests: RfqRecord[];
  carriers: CarrierChoice[];
  loadError?: string | null;
};

const money = (value: unknown) =>
  "₦" + Number(value ?? 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const shortDate = (value: string) =>
  new Date(value).toLocaleString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

function RfqCard({ request, carriers }: { request: RfqRecord; carriers: CarrierChoice[] }) {
  const router = useRouter();
  const [carrierId, setCarrierId] = useState(carriers[0]?.id ?? "");
  const [selectedSurcharges, setSelectedSurcharges] = useState<string[]>([]);
  const [availableSurcharges, setAvailableSurcharges] = useState<AvailableSurcharge[]>([]);
  const [quote, setQuote] = useState<QuotePreview | null>(null);
  const [validHours, setValidHours] = useState("24");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  const details = request.details ?? {};
  const items = Array.isArray(details.items) ? details.items : [];
  const needsDispatch = Boolean(details.pickup || details.delivery);
  const needsInsurance = Boolean(details.insure);

  function isAutomatic(code: string) {
    return (code.toUpperCase() === "DISPATCH" && needsDispatch)
      || (code.toUpperCase() === "INSURANCE" && needsInsurance);
  }

  function calculate() {
    if (!carrierId) {
      setError("Add an active carrier and route rate card in Tariff Manager first.");
      return;
    }

    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await calculateRfqTariffQuote({
        rfqId: request.id,
        carrierId,
        selectedSurcharges,
      });

      if (result.error || !result.quote) {
        setQuote(null);
        setError(result.error ?? "The tariff calculator did not return a quote.");
        return;
      }

      const nextQuote = result.quote as QuotePreview;
      setQuote(nextQuote);
      setAvailableSurcharges(nextQuote.available_surcharges ?? []);
      setSelectedSurcharges(nextQuote.selected_surcharge_ids ?? selectedSurcharges);
    });
  }

  function toggleSurcharge(id: string, checked: boolean) {
    setQuote(null);
    setError("");
    setSelectedSurcharges((current) =>
      checked ? [...new Set([...current, id])] : current.filter((value) => value !== id)
    );
  }

  function sendQuote() {
    if (!quote) {
      setError("Calculate the quotation again before sending it.");
      return;
    }

    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await sendRfqTariffQuote({
        rfqId: request.id,
        carrierId,
        selectedSurcharges,
        hours: Number(validHours),
        expectedTotalNgn: Number(quote.total_ngn),
      });

      if (result.error) {
        setQuote(null);
        setError(result.error);
        return;
      }

      const total = Number(result.result?.total_ngn ?? quote.total_ngn);
      setNotice("Quotation sent successfully. Total: " + money(total));
      router.refresh();
    });
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
            <FileText size={18} />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-xs text-slate-500">
              SG-RFQ-{request.id.slice(0, 8).toUpperCase()}
            </p>
            <h2 className="mt-0.5 text-base font-bold text-slate-950">
              {request.origin} <span className="text-slate-400">to</span> {request.destination}
            </h2>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
            Awaiting quote
          </span>
          <span className="text-xs text-slate-400">{shortDate(request.created_at)}</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.92fr)]">
        <section className="space-y-5 p-5 sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Customer details</p>
            <p className="mt-2 text-sm font-semibold text-slate-900">{request.contact_email}</p>
            <p className="mt-1 text-sm text-slate-600">{request.contact_phone}</p>
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Cargo details</p>
              <span className="text-xs text-slate-500">{items.length} package row{items.length === 1 ? "" : "s"}</span>
            </div>
            {items.length > 0 ? (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <div className="grid grid-cols-[0.65fr_1fr_1fr_1fr_1fr] gap-2 bg-slate-50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <span>Pieces</span><span>Length</span><span>Width</span><span>Height</span><span>Total kg</span>
                </div>
                {items.map((item, index) => (
                  <div key={index} className="grid grid-cols-[0.65fr_1fr_1fr_1fr_1fr] gap-2 border-t border-slate-100 px-3 py-3 text-xs tabular-nums text-slate-700">
                    <span>{item.pcs}</span><span>{item.l} cm</span><span>{item.w} cm</span><span>{item.h} cm</span><span>{item.kg} kg</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                This request has no package measurement rows. It needs review before a tariff quote can be issued.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-100 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <MapPin size={14} className="text-slate-400" /> Pickup
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {details.pickup ? details.pickupAddress || "Address provided" : "Customer will deliver cargo"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Truck size={14} className="text-slate-400" /> Delivery
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {details.delivery ? details.deliveryAddress || "Address provided" : "Customer will collect at destination"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 p-3 sm:col-span-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <ShieldCheck size={14} className="text-slate-400" /> Insurance
              </div>
              <p className="mt-2 text-xs text-slate-600">
                {details.insure ? "Requested. Goods value: " + money(details.value) : "Not requested"}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Package size={14} className="text-slate-400" /> Customer&apos;s submitted estimate
            </div>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950">
              {Number(request.chargeable_kg).toLocaleString("en-NG")} kg
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              The final chargeable weight is recalculated using the selected carrier&apos;s divisor and rounding rule.
            </p>
          </div>
        </section>

        <section className="border-t border-slate-100 bg-slate-50/60 p-5 sm:p-6 lg:border-l lg:border-t-0">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Tariff pricing</p>
              <h3 className="mt-1 text-base font-bold text-slate-950">Build quotation</h3>
              <p className="mt-1 text-xs text-slate-500">Uses the active route rate card and database pricing rules.</p>
            </div>
            <span className="grid size-9 place-items-center rounded-xl bg-amber-100 text-amber-700">
              <Calculator size={17} />
            </span>
          </div>

          <label className="block text-xs font-semibold text-slate-700">
            Carrier
            <select
              value={carrierId}
              onChange={(event) => {
                setCarrierId(event.target.value);
                setQuote(null);
                setAvailableSurcharges([]);
                setSelectedSurcharges([]);
                setError("");
              }}
              disabled={pending || carriers.length === 0}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100 disabled:bg-slate-100"
            >
              <option value="">Select a carrier</option>
              {carriers.map((carrier) => (
                <option key={carrier.id} value={carrier.id}>{carrier.name} ({carrier.code})</option>
              ))}
            </select>
          </label>

          {availableSurcharges.length > 0 && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
              <p className="mb-2 text-xs font-semibold text-slate-700">Route surcharges</p>
              <div className="space-y-2.5">
                {availableSurcharges.map((surcharge) => {
                  const automatic = isAutomatic(surcharge.code);
                  const checked = surcharge.is_required || automatic || selectedSurcharges.includes(surcharge.id);
                  return (
                    <label key={surcharge.id} className="flex items-start gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-amber-500"
                        checked={checked}
                        disabled={pending || surcharge.is_required || automatic}
                        onChange={(event) => toggleSurcharge(surcharge.id, event.target.checked)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-slate-700">{surcharge.name}</span>
                        <span className="mt-0.5 block text-[10px] text-slate-400">
                          {surcharge.is_required
                            ? "Required by this rate card"
                            : automatic
                              ? "Automatically included for the requested service"
                              : surcharge.is_percentage
                                ? Number(surcharge.percentage).toLocaleString("en-NG") + (surcharge.code.toUpperCase() === "INSURANCE" ? "% of declared cargo value" : "% of base freight")
                                : money(surcharge.amount_ngn)}
                        </span>
                      </span>
                      {surcharge.is_required && <span className="text-[10px] font-semibold text-slate-500">Required</span>}
                      {automatic && !surcharge.is_required && <span className="text-[10px] font-semibold text-amber-700">Included</span>}
                    </label>
                  );
                })}
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-slate-400">
                Required surcharges and charges matching the customer&apos;s requested services are applied automatically.
              </p>
            </div>
          )}

          <div className="mt-4 grid grid-cols-[1fr_116px] items-end gap-3">
            <label className="block text-xs font-semibold text-slate-700">
              Quote validity
              <select
                value={validHours}
                onChange={(event) => setValidHours(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500"
              >
                <option value="6">6 hours</option>
                <option value="12">12 hours</option>
                <option value="24">24 hours</option>
                <option value="48">48 hours</option>
                <option value="72">72 hours</option>
                <option value="168">7 days</option>
              </select>
            </label>
            <button
              type="button"
              onClick={calculate}
              disabled={pending || !carrierId}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={13} /> Calculate
            </button>
          </div>

          {quote && (
            <div className="mt-4 overflow-hidden rounded-xl border border-emerald-200 bg-white">
              <div className="flex items-center justify-between gap-2 bg-emerald-50 px-4 py-3">
                <span className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <BadgeCheck size={15} /> Quote calculated
                </span>
                <span className="text-[10px] text-emerald-700">{quote.volumetric_divisor.toLocaleString("en-NG")} divisor</span>
              </div>
              <div className="space-y-2.5 p-4">
                <div className="flex justify-between gap-3 text-xs text-slate-600">
                  <span>Actual weight</span><span className="font-mono tabular-nums">{Number(quote.actual_weight_kg).toFixed(2)} kg</span>
                </div>
                <div className="flex justify-between gap-3 text-xs text-slate-600">
                  <span>Volumetric weight</span><span className="font-mono tabular-nums">{Number(quote.volumetric_weight_kg).toFixed(2)} kg</span>
                </div>
                <div className="flex justify-between gap-3 text-xs font-semibold text-slate-700">
                  <span>Chargeable weight</span><span className="font-mono tabular-nums">{Number(quote.chargeable_weight_kg).toFixed(2)} kg</span>
                </div>
                <div className="my-3 border-t border-slate-100" />
                <div className="flex justify-between gap-3 text-xs text-slate-600">
                  <span>Air freight</span><span className="font-mono tabular-nums">{money(quote.base_freight_ngn)}</span>
                </div>
                {quote.surcharges?.map((line) => (
                  <div key={line.id} className="flex justify-between gap-3 text-xs text-slate-600">
                    <span>{line.name}</span><span className="font-mono tabular-nums">{money(line.amount_ngn)}</span>
                  </div>
                ))}
                <div className="flex justify-between gap-3 text-xs text-slate-600">
                  <span>VAT ({(Number(quote.vat_rate) * 100).toFixed(2)}%)</span><span className="font-mono tabular-nums">{money(quote.vat_ngn)}</span>
                </div>
                <div className="flex items-end justify-between gap-3 border-t border-slate-200 pt-3">
                  <span className="text-xs font-semibold text-slate-700">Customer quotation</span>
                  <span className="font-mono text-lg font-bold tabular-nums text-slate-950">{money(quote.total_ngn)}</span>
                </div>
                <p className="text-[10px] leading-relaxed text-slate-400">
                  Rate card {quote.rate_card_id.slice(0, 8).toUpperCase()} · divisor source {quote.volumetric_divisor_source.replaceAll("_", " ")}
                </p>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-xs leading-relaxed text-red-700">
              <AlertCircle size={15} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}

          {notice && (
            <p role="status" className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800">
              <BadgeCheck size={15} className="mt-0.5 shrink-0" /> {notice}
            </p>
          )}

          <button
            type="button"
            onClick={sendQuote}
            disabled={pending || !quote}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B132B] px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send size={15} /> {pending ? "Processing..." : "Send quotation"}
          </button>

          <p className="mt-2 text-center text-[10px] leading-relaxed text-slate-400">
            The quotation is recalculated in PostgreSQL when sent. If the tariff changed after preview, you will be asked to calculate again.
          </p>
        </section>
      </div>
    </article>
  );
}

export default function RfqPricingWorkspace({ requests, carriers, loadError }: Props) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">Commercial operations</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">RFQ pricing</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Review customer shipment requests, calculate prices from active route tariffs and issue quotations.
          </p>
        </div>
        <Link href="/ops/tariffs" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Manage tariffs <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Awaiting quotation</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{requests.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active carriers</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{carriers.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Pricing method</p>
          <p className="mt-1 flex items-center gap-2 text-sm font-bold text-slate-950"><Plane size={15} className="text-amber-600" /> Active route tariffs</p>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={17} className="mt-0.5 shrink-0" /> Could not load the RFQ pricing data: {loadError}
        </div>
      )}

      {carriers.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-950">Tariff setup is required</p>
          <p className="mt-1 text-xs leading-relaxed text-amber-900">
            Add an active carrier, configure the airport route and create an active rate card with weight brackets before issuing tariff-based quotations.
          </p>
          <Link href="/ops/tariffs" className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-amber-950 underline underline-offset-4">
            Open Tariff Manager <ArrowUpRight size={13} />
          </Link>
        </div>
      )}

      {!requests.length ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-500"><Clock3 size={21} /></span>
          <h2 className="mt-4 text-base font-semibold text-slate-900">No requests awaiting a quote</h2>
          <p className="mt-1 text-sm text-slate-500">New customer quotation requests will appear here.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((request) => (
            <RfqCard key={request.id} request={request} carriers={carriers} />
          ))}
        </div>
      )}
    </div>
  );
}
