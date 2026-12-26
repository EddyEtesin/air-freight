"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import {
  AlertTriangle, ArrowRight, CheckCircle2, Clock3, FileCheck2,
  FileText, MapPin, Package, Plane, ScanLine, ShieldCheck,
} from "lucide-react";
import { getShipmentEvidenceUrl, recordShipmentEvent } from "./actions";

type Carrier = { name: string; code: string } | null;
type Flight = {
  manifest_number: string;
  flight_number: string;
  status: string;
  departure_at: string;
  actual_arrival_at: string | null;
} | null;

type Shipment = {
  id: string;
  awb: string;
  rfq_id: string | null;
  origin_iata: string | null;
  destination_iata: string | null;
  carrier_id: string | null;
  flight_number: string | null;
  manifest_id: string | null;
  cargo_status: string;
  payment_status: string;
  operational_status: string;
  recipient_name: string | null;
  created_at: string;
  updated_at: string;
  carriers: Carrier;
  flight_manifests: Flight;
};

type ShipmentEvent = {
  id: string;
  event_no: number;
  shipment_id: string;
  event_type: string;
  event_label: string;
  event_description: string | null;
  public_description: string | null;
  location_iata: string | null;
  location_name: string | null;
  occurred_at: string;
  recorded_at: string;
  actor_name: string | null;
  actor_role: string;
  from_party_type: string | null;
  from_party_name: string | null;
  to_party_type: string | null;
  to_party_name: string | null;
  custody_confirmed: boolean;
  cargo_condition: string | null;
  package_count: number | null;
  has_evidence: boolean;
  has_signature: boolean;
  public_visible: boolean;
  source: string;
};

type Airport = { iata_code: string; name: string; city: string; state: string | null };
type Props = {
  shipments: Shipment[];
  events: ShipmentEvent[];
  airports: Airport[];
  canRecord: boolean;
  canOpenEvidence: boolean;
  initialAwb?: string;
  loadError?: string;
};

type EventOption = { value: string; label: string };

const statusLabels: Record<string, string> = {
  booked: "Booked",
  received_at_origin: "Received at origin",
  verified: "Verified",
  held: "Held for review",
  manifested: "Manifested",
  handed_to_airline: "Handed to airline",
  in_transit: "In transit",
  arrived: "Arrived",
  received_at_destination: "Received at destination",
  ready_for_collection: "Ready for collection",
  out_for_delivery: "Out for delivery",
  delivery_attempt_failed: "Delivery attempt failed",
  exception: "Exception",
  delivered: "Delivered",
};

const eventOptionsByStatus: Record<string, EventOption[]> = {
  booked: [{ value: "cargo_received_origin", label: "Record cargo received at origin" }],
  received_at_origin: [],
  verified: [],
  held: [],
  manifested: [{ value: "handover_to_airline", label: "Record handover to airline" }],
  handed_to_airline: [],
  in_transit: [],
  arrived: [{ value: "cargo_received_destination", label: "Record destination cargo receipt" }],
  received_at_destination: [
    { value: "ready_for_collection", label: "Mark ready for collection" },
    { value: "out_for_delivery", label: "Dispatch for delivery" },
  ],
  ready_for_collection: [
    { value: "out_for_delivery", label: "Dispatch for delivery" },
    { value: "delivered", label: "Record customer collection or delivery" },
  ],
  out_for_delivery: [
    { value: "delivery_attempt_failed", label: "Record unsuccessful delivery attempt" },
    { value: "delivered", label: "Record successful delivery" },
  ],
  delivery_attempt_failed: [
    { value: "out_for_delivery", label: "Dispatch for another delivery attempt" },
    { value: "delivered", label: "Record successful delivery or collection" },
  ],
  exception: [{ value: "exception_resolved", label: "Resolve shipment exception" }],
  delivered: [],
};

const inputClass = "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const labelClass = "block text-xs font-semibold text-slate-600";
const primaryButton = "inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B132B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}

function localDateTimeNow() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function eventOptions(status: string): EventOption[] {
  const base = eventOptionsByStatus[status] ?? [];
  if (status !== "delivered" && status !== "exception") {
    return [...base, { value: "shipment_exception", label: "Record a shipment exception" }];
  }
  return base;
}

function StatusPill({ status }: { status: string }) {
  const tone = status === "delivered"
    ? "bg-emerald-50 text-emerald-700"
    : status === "exception" || status === "held" || status === "delivery_attempt_failed"
      ? "bg-red-50 text-red-700"
      : status === "in_transit" || status === "arrived"
        ? "bg-blue-50 text-blue-700"
        : "bg-amber-50 text-amber-800";
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold " + tone}>{statusLabels[status] ?? status.replaceAll("_", " ")}</span>;
}

export default function ShipmentControl({
  shipments, events, airports, canRecord, canOpenEvidence, initialAwb, loadError,
}: Props) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(
    shipments.find((shipment) => shipment.awb.toLowerCase() === (initialAwb ?? "").toLowerCase())?.id ?? shipments[0]?.id ?? "",
  );
  const [search, setSearch] = useState(initialAwb ?? "");
  const [statusFilter, setStatusFilter] = useState("all");
  const [eventType, setEventType] = useState("");
  const [locationIata, setLocationIata] = useState("");
  const [locationName, setLocationName] = useState("");
  const [busy, startTransition] = useTransition();
  const [openingEvidence, setOpeningEvidence] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const filteredShipments = useMemo(() => shipments.filter((shipment) => {
    const matchesSearch = [
      shipment.awb,
      shipment.origin_iata,
      shipment.destination_iata,
      shipment.carriers?.name,
      shipment.flight_number,
    ].join(" ").toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || shipment.operational_status === statusFilter;
    return matchesSearch && matchesStatus;
  }), [shipments, search, statusFilter]);

  const selected = shipments.find((shipment) => shipment.id === selectedId)
    ?? filteredShipments[0]
    ?? shipments[0];

  const timeline = useMemo(() => events
    .filter((event) => event.shipment_id === selected?.id)
    .sort((a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()
      || Number(a.event_no) - Number(b.event_no)), [events, selected?.id]);

  const availableEvents = selected ? eventOptions(selected.operational_status) : [];
  const requiresCustody = eventType === "cargo_received_origin" || eventType === "handover_to_airline" || eventType === "cargo_received_destination";
  const requiresReceiver = ["cargo_received_origin", "out_for_delivery", "delivered"].includes(eventType);
  const requiresDescription = ["shipment_exception", "exception_resolved", "delivery_attempt_failed"].includes(eventType);
  const requiresReceiptDetails = ["cargo_received_origin", "cargo_received_destination"].includes(eventType);

  function selectShipment(shipment: Shipment) {
    setSelectedId(shipment.id);
    setEventType("");
    setError("");
    setNotice("");
    setLocationIata(shipment.operational_status === "arrived" || shipment.operational_status === "received_at_destination"
      ? shipment.destination_iata ?? ""
      : shipment.origin_iata ?? "");
    const preferred = airports.find((airport) => airport.iata_code === (
      shipment.operational_status === "arrived" || shipment.operational_status === "received_at_destination"
        ? shipment.destination_iata
        : shipment.origin_iata
    ));
    setLocationName(preferred ? preferred.name + ", " + preferred.city : "");
  }

  function changeLocation(code: string) {
    setLocationIata(code);
    const airport = airports.find((item) => item.iata_code === code);
    setLocationName(airport ? airport.name + ", " + airport.city : "");
  }

  function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const formData = new FormData(event.currentTarget);
    formData.set("shipment_id", selected.id);
    formData.set("event_type", eventType);
    formData.set("location_iata", locationIata);
    formData.set("location_name", locationName);
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await recordShipmentEvent(formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      setNotice("Shipment event recorded. The custody timeline has been updated.");
      window.location.reload();
    });
  }

  function openEvidence(eventId: string, kind: "evidence" | "signature") {
    setOpeningEvidence(eventId + kind);
    startTransition(async () => {
      const result = await getShipmentEvidenceUrl(eventId, kind);
      setOpeningEvidence("");
      if ("error" in result) {
        setError(result.error ?? "Could not open the evidence file.");
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.15em] text-amber-700">Cargo operations</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">Shipment control & custody</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            One operational record for every receipt, handover, movement, exception and final delivery.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
          <ShieldCheck size={15} className="text-emerald-600" /> Append-only event history
        </div>
      </div>

      {loadError && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Shipments in view</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{shipments.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">In transit</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{shipments.filter((item) => item.operational_status === "in_transit").length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Awaiting destination receipt</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{shipments.filter((item) => item.operational_status === "arrived").length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Open exceptions</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{shipments.filter((item) => item.operational_status === "exception").length}</p>
        </div>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(290px,.78fr)_minmax(0,1.55fr)]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="space-y-3 border-b border-slate-100 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Shipment register</h2>
              <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{filteredShipments.length}</span>
            </div>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                const scannedAwb = event.currentTarget.value.replace(/\s+/g, "").toUpperCase();
                const match = shipments.find((shipment) =>
                  shipment.awb.replace(/\s+/g, "").toUpperCase() === scannedAwb
                );
                if (!match) {
                  if (/^[A-Z0-9-]{6,48}$/.test(scannedAwb)) {
                    router.push("/ops/shipments?awb=" + encodeURIComponent(scannedAwb));
                    return;
                  }
                  setError("No shipment was found for that AWB. Check the barcode or QR value and try again.");
                  return;
                }
                setStatusFilter("all");
                setSearch(match.awb);
                selectShipment(match);
              }}
              placeholder="Scan barcode / QR or search AWB"
              aria-label="Scan barcode or QR code, or search by AWB"
              className={inputClass}
            />
            <p className="text-[10px] text-slate-400">
              USB and Bluetooth scanners that enter the AWB as keyboard text are supported. Press Enter to open the shipment.
            </p>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={inputClass}>
              <option value="all">All operational statuses</option>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="max-h-[760px] divide-y divide-slate-100 overflow-y-auto">
            {filteredShipments.map((shipment) => (
              <button key={shipment.id} type="button" onClick={() => selectShipment(shipment)}
                className={"w-full px-4 py-4 text-left transition " + (selected?.id === shipment.id ? "bg-amber-50/70 ring-1 ring-inset ring-amber-200" : "hover:bg-slate-50")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">{shipment.awb}</span>
                  <StatusPill status={shipment.operational_status} />
                </div>
                <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                  {shipment.origin_iata ?? "—"} <ArrowRight size={12} /> {shipment.destination_iata ?? "—"}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span>{shipment.carriers?.name ?? "Carrier pending"}</span>
                  <span>{shipment.payment_status}</span>
                </div>
              </button>
            ))}
            {!filteredShipments.length && <p className="p-8 text-center text-xs text-slate-400">No shipments match this filter.</p>}
          </div>
        </section>

        {selected ? (
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">Selected shipment</p>
                  <h2 className="mt-1 font-mono text-xl font-bold text-slate-950">{selected.awb}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    {selected.origin_iata ?? "—"} <ArrowRight size={12} /> {selected.destination_iata ?? "—"}
                  </p>
                </div>
                <StatusPill status={selected.operational_status} />
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-[10px] text-slate-500">Carrier</p>
                  <p className="mt-1 text-xs font-semibold">{selected.carriers?.name ?? "Not assigned"}</p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-[10px] text-slate-500">Flight / manifest</p>
                  <p className="mt-1 text-xs font-semibold">{selected.flight_manifests?.flight_number ?? selected.flight_number ?? "Not assigned"}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-400">{selected.flight_manifests?.manifest_number ?? "—"}</p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-[10px] text-slate-500">Payment</p>
                  <p className="mt-1 text-xs font-semibold capitalize">{selected.payment_status}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/ops/verification" className={secondaryButton}><ScanLine size={13} /> Cargo verification</Link>
                <Link href="/ops/dispatch" className={secondaryButton}><Plane size={13} /> Flight dispatch</Link>
              </div>
              {selected.operational_status === "booked" && (
                <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-100 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  <Package size={15} className="mt-0.5 shrink-0" />
                  Record the physical receipt at the origin terminal here before opening Cargo Verification. Verification is now blocked until origin receipt is recorded.
                </p>
              )}
              {selected.operational_status === "manifested" && (
                <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-100 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  <Plane size={15} className="mt-0.5 shrink-0" />
                  The cargo is on a flight manifest. Record the airline handover and receiving representative before dispatch can proceed.
                </p>
              )}
              {selected.operational_status === "arrived" && (
                <p className="mt-4 flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-relaxed text-blue-900">
                  <MapPin size={15} className="mt-0.5 shrink-0" />
                  Flight arrival has been recorded. Confirm the destination terminal handover before making the shipment available for collection or delivery.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-950">Custody timeline</h3>
                  <p className="mt-1 text-[11px] text-slate-500">Events are shown in the order they happened.</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{timeline.length} events</span>
              </div>
              <div className="mt-5">
                {timeline.length ? (
                  <ol className="relative ml-2 space-y-5 border-l border-slate-200 pl-5">
                    {timeline.map((event, index) => (
                      <li key={event.id} className="relative">
                        <span className={"absolute -left-[27px] top-1 grid size-3 place-items-center rounded-full ring-4 ring-white " + (index === timeline.length - 1 ? "bg-amber-500" : "bg-slate-300")} />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900">{event.event_label}</p>
                          <span className="font-mono text-[10px] text-slate-400">{formatDate(event.occurred_at)}</span>
                        </div>
                        {event.location_name && <p className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500"><MapPin size={11} />{event.location_name}{event.location_iata ? " · " + event.location_iata : ""}</p>}
                        {event.event_description && <p className="mt-2 text-xs leading-relaxed text-slate-600">{event.event_description}</p>}
                        {(event.package_count !== null || event.cargo_condition) && (
                          <p className="mt-2 text-[10px] text-slate-500">
                            {event.package_count !== null ? event.package_count + " package(s)" : ""}
                            {event.package_count !== null && event.cargo_condition ? " · " : ""}
                            {event.cargo_condition ? "Condition: " + event.cargo_condition.replaceAll("_", " ") : ""}
                          </p>
                        )}
                        {event.public_description && event.public_visible && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">Customer update: {event.public_description}</p>}
                        {(event.from_party_name || event.to_party_name) && (
                          <div className="mt-2 rounded-lg border border-slate-100 p-2.5">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="text-slate-600">{event.from_party_name ?? "Origin party"}</span>
                              <ArrowRight size={12} className="text-slate-400" />
                              <span className="font-semibold text-slate-800">{event.to_party_name ?? "Receiving party"}</span>
                            </div>
                            {event.custody_confirmed && <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-emerald-700"><CheckCircle2 size={11} /> Receiving party acceptance recorded</p>}
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[10px] text-slate-400">{event.actor_name ?? "System"} · {event.actor_role.replaceAll("_", " ")} · {event.source.replaceAll("_", " ")}</p>
                          <div className="flex gap-2">
                            {event.has_evidence && canOpenEvidence && <button type="button" disabled={Boolean(openingEvidence)} onClick={() => openEvidence(event.id, "evidence")} className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:underline"><FileText size={11} /> {openingEvidence === event.id + "evidence" ? "Opening..." : "Evidence"}</button>}
                            {event.has_signature && canOpenEvidence && <button type="button" disabled={Boolean(openingEvidence)} onClick={() => openEvidence(event.id, "signature")} className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:underline"><FileCheck2 size={11} /> Signature</button>}
                            {event.public_visible && <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700"><ShieldCheck size={11} /> Public update</span>}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center">
                    <Clock3 size={22} className="mx-auto text-slate-300" />
                    <p className="mt-2 text-xs font-semibold text-slate-600">No event history yet</p>
                    <p className="mt-1 text-[11px] text-slate-400">New shipments will receive a booking event automatically.</p>
                  </div>
                )}
              </div>
            </section>

            {canRecord && availableEvents.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">Record next action</p>
                  <h3 className="mt-1 text-sm font-bold text-slate-950">Update shipment custody</h3>
                  <p className="mt-1 text-[11px] text-slate-500">The event will be saved permanently and its approved customer update will appear on public tracking.</p>
                </div>
                <form key={selected.id + selected.operational_status} onSubmit={saveEvent} className="mt-4 space-y-4">
                  <label className={labelClass}>Event
                    <select required value={eventType} onChange={(event) => setEventType(event.target.value)} className={inputClass}>
                      <option value="">Select the event to record</option>
                      {availableEvents.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </label>

                  {eventType && (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className={labelClass}>Airport / station code
                          <select value={locationIata} onChange={(event) => changeLocation(event.target.value)} className={inputClass}>
                            <option value="">Other / non-airport location</option>
                            {airports.map((airport) => <option key={airport.iata_code} value={airport.iata_code}>{airport.iata_code} · {airport.city}</option>)}
                          </select>
                        </label>
                        <label className={labelClass}>Location name
                          <input required value={locationName} onChange={(event) => setLocationName(event.target.value)} className={inputClass} placeholder="Airport cargo terminal or delivery location" />
                        </label>
                        <label className={labelClass}>Actual event date and time
                          <input name="occurred_at" type="datetime-local" defaultValue={localDateTimeNow()} className={inputClass} />
                        </label>
                        {eventType === "delivered" && (
                          <label className={labelClass}>Delivery method
                            <select name="delivery_method" defaultValue="delivery" className={inputClass}>
                              <option value="delivery">Door delivery</option>
                              <option value="customer_collection">Customer collection</option>
                            </select>
                          </label>
                        )}
                      </div>

                      {requiresCustody && (
                        <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-4">
                          <p className="text-xs font-bold text-slate-800">Custody handover details</p>
                          <p className="mt-1 text-[11px] text-slate-500">{eventType === "cargo_received_origin" ? "Record who presented the shipment and which Sáré-gbé staff member accepted it." : eventType === "handover_to_airline" ? "Record the Sáré-gbé representative releasing the cargo and the airline or ground-handler representative accepting it." : "Record the airline or ground-handler representative releasing the cargo and the Sáré-gbé destination representative accepting it."}</p>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <label className={labelClass}>Releasing party
                              <input required name="from_party_name" className={inputClass} placeholder="Sáré-gbé origin officer / airline handler" />
                            </label>
                            <label className={labelClass}>Receiving party
                              <input required name="to_party_name" className={inputClass} placeholder="Airline or destination handler representative" />
                            </label>
                            <label className={labelClass}>Releasing organisation
                              <select key={"from-" + eventType} name="from_party_type" defaultValue={eventType === "cargo_received_origin" ? "shipper" : eventType === "handover_to_airline" ? "sare_gbe" : "airline"} className={inputClass}>
                                <option value="shipper">Customer / shipper</option><option value="sare_gbe">Sáré-gbé</option><option value="airline">Airline</option><option value="ground_handler">Ground handler</option><option value="delivery_partner">Delivery partner</option><option value="recipient">Recipient</option><option value="other">Other</option>
                              </select>
                            </label>
                            <label className={labelClass}>Receiving organisation
                              <select key={"to-" + eventType} name="to_party_type" defaultValue={eventType === "cargo_received_origin" ? "sare_gbe" : eventType === "handover_to_airline" ? "airline" : "sare_gbe"} className={inputClass}>
                                <option value="shipper">Customer / shipper</option><option value="sare_gbe">Sáré-gbé</option><option value="airline">Airline</option><option value="ground_handler">Ground handler</option><option value="delivery_partner">Delivery partner</option><option value="recipient">Recipient</option><option value="other">Other</option>
                              </select>
                            </label>
                          </div>
                          <label className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-700">
                            <input type="checkbox" name="custody_confirmed" required className="mt-0.5 accent-amber-500" />
                            I confirm that the receiving party acknowledged and accepted custody of this shipment.
                          </label>
                        </div>
                      )}

                      {(requiresReceiver || eventType === "delivered") && !requiresCustody && (
                        <label className={labelClass}>{eventType === "delivered" ? "Recipient name" : eventType === "out_for_delivery" ? "Assigned delivery representative" : "Receiving staff member"}
                          <input required name="to_party_name" className={inputClass} placeholder={eventType === "delivered" ? "Name of person receiving the cargo" : "Full name"} />
                        </label>
                      )}

                      {eventType === "cargo_received_origin" && (
                        <label className={labelClass}>Receiving organisation
                          <input name="to_party_type" defaultValue="Sáré-gbé origin terminal" className={inputClass} />
                        </label>
                      )}

                      {requiresReceiptDetails && (
                        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                          <label className={labelClass}>Packages physically received
                            <input required name="package_count" type="number" min="1" max="1000000" step="1" inputMode="numeric" className={inputClass} placeholder="Number of packages" />
                          </label>
                          <label className={labelClass}>Cargo condition at receipt
                            <select required name="cargo_condition" defaultValue="" className={inputClass}>
                              <option value="" disabled>Select condition</option>
                              <option value="good">Good</option>
                              <option value="damaged">Damaged</option>
                              <option value="wet">Wet</option>
                              <option value="tampered">Tampered</option>
                              <option value="incomplete">Incomplete</option>
                              <option value="other">Other</option>
                              <option value="not_checked">Not checked</option>
                            </select>
                          </label>
                        </div>
                      )}

                      {eventType === "shipment_exception" && (
                        <div className="rounded-lg border border-red-100 bg-red-50 p-3 text-xs text-red-800">
                          <AlertTriangle size={14} className="mr-1 inline" /> Exception details are restricted to staff and will not appear on public tracking.
                        </div>
                      )}

                      <label className={labelClass}>Internal event notes {requiresDescription ? "(required)" : "(optional)"}
                        <textarea name="event_description" required={requiresDescription} rows={3} className={inputClass} placeholder="Describe what happened, including any relevant reference or next action." />
                      </label>

                      {!["shipment_exception", "exception_resolved"].includes(eventType) && (
                        <label className={labelClass}>Customer-facing update (optional)
                          <textarea name="public_description" rows={2} className={inputClass} placeholder="A short update that will appear on public shipment tracking." />
                        </label>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className={labelClass}>{eventType === "delivered" ? "Proof of delivery (required)" : "Supporting evidence (optional)"}
                          <input name="evidence" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required={eventType === "delivered"} className={inputClass} />
                        </label>
                        <label className={labelClass}>Signature / acceptance image (optional)
                          <input name="signature" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className={inputClass} />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                        <p className="max-w-xl text-[10px] leading-relaxed text-slate-400">The system records the staff member and the server timestamp separately from the actual event time entered above.</p>
                        <button disabled={busy || !canRecord} className={primaryButton}>{busy ? "Saving event..." : "Record shipment event"}</button>
                      </div>
                    </>
                  )}
                </form>
              </section>
            )}

            {canRecord && availableEvents.length === 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
                {selected.operational_status === "verified" || selected.operational_status === "held"
                  ? <>Complete cargo verification or resolve the outstanding adjustment, then assign the shipment to a flight in <Link href="/ops/dispatch" className="font-semibold text-blue-700 hover:underline">Flight Dispatch</Link>. The airline handover can be recorded after manifest assignment.</>
                  : selected.operational_status === "handed_to_airline"
                    ? "Airline custody is recorded. Dispatch the assigned flight when all cargo on the manifest is ready."
                    : selected.operational_status === "in_transit"
                      ? "The shipment is in transit. Mark its flight as arrived from Flight Dispatch when arrival is confirmed."
                      : selected.operational_status === "delivered"
                        ? "This shipment has been completed. Its custody history is retained as a permanent record."
                        : "No manual event is available at the current shipment stage."}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            Select a shipment to inspect its custody history.
          </div>
        )}
      </div>
    </div>
  );
}
