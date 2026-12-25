"use client";

import { useMemo, useState, useTransition, type FormEvent, type ReactNode } from "react";
import {
  activateRateCard,
  deactivateTariffItem,
  deleteZone,
  mapHubToZone,
  removeHubAssignment,
  saveCarrier,
  saveRateCard,
  saveSurcharge,
  saveWeightBracket,
  saveZone,
  setZoneActive,
  simulateAirQuote,
} from "./actions";

type Tab = "rates" | "zones" | "carriers" | "surcharges";
type Zone = { code: string; name: string; active: boolean };
type Hub = { hub_code: string; zone_code: string };
type Carrier = {
  id: string; code: string; name: string; volumetric_divisor: number;
  minimum_billable_kg: number | string; rounding_increment_kg: number | string; active: boolean;
};
type RateCard = {
  id: string; origin_zone_code: string; destination_zone_code: string; carrier_id: string;
  vat_rate_percent: number | string; quote_valid_hours: number; is_default: boolean;
  active: boolean; effective_from: string; effective_to: string | null;
};
type Bracket = {
  id: string; rate_card_id: string; name: string; minimum_kg: number | string;
  maximum_kg: number | string | null; pricing_model: string; fixed_fee_ngn: number | string | null;
  base_fee_ngn: number | string | null; rate_per_kg_ngn: number | string | null; active: boolean;
};
type Surcharge = {
  id: string; rate_card_id: string; code: string; label: string;
  calculation_method: string; amount: number | string; optional: boolean;
  vat_applicable: boolean; active: boolean;
};
type Drawer =
  | { kind: "rate"; cardId?: string }
  | { kind: "zone"; code?: string }
  | { kind: "carrier"; id?: string }
  | { kind: "bracket"; cardId: string; bracketId?: string }
  | { kind: "surcharge"; cardId?: string; surchargeId?: string }
  | null;

const HUBS = ["LOS", "ABV", "PHC", "KAN", "ENU", "QUO", "QOW", "KAD"];
const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const primaryButton = "inline-flex items-center justify-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = "inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50";
const dangerButton = "inline-flex items-center justify-center rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50";
const money = (value: unknown) => "₦" + Number(value ?? 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const badge = (active: boolean) => active
  ? "inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
  : "inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-xs font-medium text-slate-600">{label}{children}</label>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center text-sm text-slate-500">{children}</div>;
}

export default function TariffManagerWorkspace({
  zones, hubs, carriers, cards, brackets, surcharges,
}: {
  zones: Zone[]; hubs: Hub[]; carriers: Carrier[]; cards: RateCard[];
  brackets: Bracket[]; surcharges: Surcharge[];
}) {
  const [tab, setTab] = useState<Tab>("rates");
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [simOrigin, setSimOrigin] = useState("LOS");
  const [simDestination, setSimDestination] = useState("ABV");
  const [simCarrier, setSimCarrier] = useState(carriers.find((c) => c.active)?.id ?? "");
  const [simWeight, setSimWeight] = useState("5");
  const [simLength, setSimLength] = useState("30");
  const [simWidth, setSimWidth] = useState("20");
  const [simHeight, setSimHeight] = useState("20");
  const [simPieces, setSimPieces] = useState("1");
  const [simDeclaredValue, setSimDeclaredValue] = useState("0");
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [simResult, setSimResult] = useState<{ success: boolean; quote?: Record<string, unknown>; message?: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const carrierById = useMemo(() => new Map(carriers.map((carrier) => [carrier.id, carrier])), [carriers]);
  const assignedCodes = new Set(hubs.map((hub) => hub.hub_code));
  const unassignedHubs = HUBS.filter((hub) => !assignedCodes.has(hub));

  const simulatorCard = useMemo(() => {
    const originZone = hubs.find((hub) => hub.hub_code === simOrigin)?.zone_code;
    const destinationZone = hubs.find((hub) => hub.hub_code === simDestination)?.zone_code;
    if (!originZone || !destinationZone) return null;
    return cards.find((card) =>
      card.origin_zone_code === originZone
      && card.destination_zone_code === destinationZone
      && card.carrier_id === simCarrier
      && card.active
      && card.is_default,
    ) ?? null;
  }, [cards, hubs, simOrigin, simDestination, simCarrier]);

  const simulatorOptions = simulatorCard
    ? surcharges.filter((charge) => charge.rate_card_id === simulatorCard.id && charge.active && charge.optional)
    : [];

  function runSimulator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSimResult(null);
    startTransition(async () => {
      const result = await simulateAirQuote({
        origin_iata: simOrigin,
        destination_iata: simDestination,
        actual_weight_kg: Number(simWeight),
        length_cm: Number(simLength),
        width_cm: Number(simWidth),
        height_cm: Number(simHeight),
        carrier_id: simCarrier,
        selected_surcharges: selectedServices,
        declared_value_ngn: Number(simDeclaredValue),
        pieces: Number(simPieces),
      });
      setSimResult(result);
    });
  }

  const quote = simResult?.success ? simResult.quote as Record<string, unknown> : null;
  const quoteLines = Array.isArray(quote?.lines) ? quote.lines as Array<{ code: string; label: string; amount_ngn: number; vat_applicable: boolean }> : [];

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "rates", label: "Rate cards", count: cards.length },
    { id: "zones", label: "Zones & hubs", count: zones.length },
    { id: "carriers", label: "Carriers", count: carriers.length },
    { id: "surcharges", label: "Surcharges", count: surcharges.length },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Pricing configuration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0B132B] sm:text-3xl">Air-freight tariff manager</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">Manage your routes, airport coverage, carriers and service charges from one workspace.</p>
        </div>
        <button type="button" onClick={() => setDrawer({ kind: tab === "rates" ? "rate" : tab === "zones" ? "zone" : tab === "carriers" ? "carrier" : "surcharge" })} className={primaryButton}>
          + {tab === "rates" ? "New rate card" : tab === "zones" ? "New zone" : tab === "carriers" ? "New carrier" : "New surcharge"}
        </button>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(320px,3fr)]">
        <section className="workspace-card min-w-0 overflow-hidden">
          <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3 pt-2">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={[
                  "shrink-0 border-b-2 px-4 py-3 text-sm font-semibold capitalize transition",
                  tab === item.id ? "border-amber-500 text-[#0B132B]" : "border-transparent text-slate-500 hover:text-slate-900",
                ].join(" ")}
              >
                {item.label}<span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">{item.count}</span>
              </button>
            ))}
          </div>

          {tab === "rates" && (
            <div className="p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="font-semibold text-slate-900">Route rate cards</h2><p className="mt-1 text-xs text-slate-500">Only active default cards are used for customer instant quotations.</p></div>
                <span className="text-xs text-slate-500">{cards.length} configured</span>
              </div>
              {cards.length === 0 ? <Empty>No rate cards configured. Create your first route rate card.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="workspace-table w-full min-w-[790px] text-sm">
                    <thead><tr><th>Route / carrier</th><th>Weight bands</th><th>Validity</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
                    <tbody>
                      {cards.map((card) => {
                        const carrier = carrierById.get(card.carrier_id);
                        const bands = brackets.filter((b) => b.rate_card_id === card.id && b.active);
                        const origin = zones.find((zone) => zone.code === card.origin_zone_code);
                        const destination = zones.find((zone) => zone.code === card.destination_zone_code);
                        const originHub = hubs.some((hub) => hub.zone_code === card.origin_zone_code);
                        const destinationHub = hubs.some((hub) => hub.zone_code === card.destination_zone_code);
                        const hasRequired = ["documentation", "handling"].every((code) =>
                          surcharges.some((charge) => charge.rate_card_id === card.id && charge.code === code && charge.active && !charge.optional),
                        );
                        const ready = Boolean(carrier?.active && origin?.active && destination?.active && originHub && destinationHub && bands.length && hasRequired);
                        return (
                          <tr key={card.id}>
                            <td>
                              <p className="font-semibold text-slate-900">{card.origin_zone_code} <span className="text-slate-400">→</span> {card.destination_zone_code}</p>
                              <p className="mt-1 text-xs text-slate-500">{carrier?.name ?? "Carrier unavailable"} · <span className="font-mono">{carrier?.code ?? "—"}</span></p>
                            </td>
                            <td><p className="font-semibold tabular-nums">{bands.length}</p><p className="text-xs text-slate-500">{bands[0]?.name ?? "No active bands"}{bands.length > 1 ? ` + ${bands.length - 1} more` : ""}</p></td>
                            <td><p className="text-xs text-slate-700">{card.effective_from}</p><p className="text-xs text-slate-400">{card.effective_to ? `to ${card.effective_to}` : "No end date"}</p></td>
                            <td><span className={badge(card.active)}>{card.active ? (card.is_default ? "Active default" : "Active alternate") : "Inactive"}</span><p className="mt-1 text-[10px] text-slate-500">{card.active ? "Live" : ready ? "Ready to activate" : "Setup incomplete"}</p></td>
                            <td>
                              <div className="flex justify-end gap-2">
                                <button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "rate", cardId: card.id })}>Edit</button>
                                <button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "bracket", cardId: card.id })}>Manage bands</button>
                                {card.active ? (
                                  <form action={deactivateTariffItem}><input type="hidden" name="kind" value="rate_card"/><input type="hidden" name="id" value={card.id}/><button className={secondaryButton}>Pause</button></form>
                                ) : (
                                  <form action={activateRateCard}><input type="hidden" name="id" value={card.id}/><button className={secondaryButton} disabled={!ready}>Activate</button></form>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-5 rounded-xl bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Weight bracket setup</h3><p className="mt-1 text-xs text-slate-500">Name tiers clearly so staff can distinguish Mini, Standard, Medium and Bulk Cargo.</p></div><button type="button" onClick={() => setDrawer({ kind: "bracket", cardId: cards[0]?.id ?? "" })} disabled={!cards.length} className={secondaryButton}>+ Add bracket</button></div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {brackets.filter((bracket) => bracket.active).slice(0, 8).map((bracket) => <span key={bracket.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><strong>{bracket.name}</strong><span className="ml-2 text-slate-400">{bracket.minimum_kg}–{bracket.maximum_kg ?? "∞"} kg</span></span>)}
                  {!brackets.length && <span className="text-xs text-slate-500">No weight bands yet.</span>}
                </div>
              </div>
            </div>
          )}

          {tab === "zones" && (
            <div className="space-y-6 p-4 sm:p-5">
              <div>
                <div className="mb-3 flex items-center justify-between gap-2"><div><h2 className="font-semibold">Pricing zones</h2><p className="mt-1 text-xs text-slate-500">Airport hubs can be moved between zones or unassigned at any time.</p></div><button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "zone" })}>+ Add zone</button></div>
                <div className="overflow-x-auto">
                  <table className="workspace-table w-full min-w-[650px] text-sm">
                    <thead><tr><th>Zone</th><th>Airport hubs</th><th>Route cards</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
                    <tbody>
                      {zones.map((zone) => {
                        const zoneHubs = hubs.filter((hub) => hub.zone_code === zone.code);
                        const zoneCards = cards.filter((card) => card.origin_zone_code === zone.code || card.destination_zone_code === zone.code);
                        return <tr key={zone.code}>
                          <td><p className="font-mono text-xs font-semibold text-slate-900">{zone.code}</p><p className="mt-1 text-xs text-slate-500">{zone.name}</p></td>
                          <td className="tabular-nums">{zoneHubs.length}</td>
                          <td className="tabular-nums">{zoneCards.length}</td>
                          <td><span className={badge(zone.active)}>{zone.active ? "Active" : "Inactive"}</span></td>
                          <td><div className="flex justify-end gap-2">
                            <button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "zone", code: zone.code })}>Edit</button>
                            <form action={setZoneActive}><input type="hidden" name="code" value={zone.code}/><input type="hidden" name="active" value={zone.active ? "false" : "true"}/><button className={secondaryButton}>{zone.active ? "Deactivate" : "Reactivate"}</button></form>
                            <form action={deleteZone}><input type="hidden" name="code" value={zone.code}/><button className={dangerButton}>Remove</button></form>
                          </div></td>
                        </tr>;
                      })}
                      {!zones.length && <tr><td colSpan={5}><Empty>No pricing zones created.</Empty></td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <div className="mb-3"><h2 className="font-semibold">Airport hub assignments</h2><p className="mt-1 text-xs text-slate-500">Move an airport to another zone or remove only the assignment. The airport remains in the system.</p></div>
                <div className="overflow-x-auto">
                  <table className="workspace-table w-full min-w-[600px] text-sm">
                    <thead><tr><th>Airport</th><th>Current zone</th><th>Move assignment</th><th className="text-right">Action</th></tr></thead>
                    <tbody>
                      {hubs.map((hub) => (
                        <tr key={hub.hub_code}>
                          <td className="font-mono text-xs font-semibold">{hub.hub_code}</td>
                          <td><span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs">{hub.zone_code}</span></td>
                          <td><form action={mapHubToZone} className="flex items-center gap-2"><input type="hidden" name="hub_code" value={hub.hub_code}/><select name="zone_code" defaultValue={hub.zone_code} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">{zones.filter((zone) => zone.active || zone.code === hub.zone_code).map((zone) => <option key={zone.code} value={zone.code}>{zone.code} · {zone.name}</option>)}</select><button className={secondaryButton}>Save</button></form></td>
                          <td className="text-right"><form action={removeHubAssignment}><input type="hidden" name="hub_code" value={hub.hub_code}/><button className={dangerButton}>Unassign</button></form></td>
                        </tr>
                      ))}
                      {!hubs.length && <tr><td colSpan={4}><Empty>No airport hubs assigned yet.</Empty></td></tr>}
                    </tbody>
                  </table>
                </div>
                {unassignedHubs.length > 0 && <form action={mapHubToZone} className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_1fr_auto]">
                  <Field label="Unassigned airport"><select name="hub_code" className={inputClass}>{unassignedHubs.map((hub) => <option key={hub} value={hub}>{hub}</option>)}</select></Field>
                  <Field label="Assign to zone"><select name="zone_code" required className={inputClass}><option value="">Choose zone</option>{zones.filter((zone) => zone.active).map((zone) => <option key={zone.code} value={zone.code}>{zone.code} · {zone.name}</option>)}</select></Field>
                  <button className={primaryButton + " self-end"}>Assign airport</button>
                </form>}
              </div>
            </div>
          )}

          {tab === "carriers" && (
            <div className="p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold">Air carriers</h2><p className="mt-1 text-xs text-slate-500">Carrier rules control dimensional weight and chargeable weight rounding.</p></div><button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "carrier" })}>+ Add carrier</button></div>
              <div className="overflow-x-auto">
                <table className="workspace-table w-full min-w-[650px] text-sm">
                  <thead><tr><th>Carrier</th><th>Volumetric divisor</th><th>Minimum billable</th><th>Rounding step</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {carriers.map((carrier) => <tr key={carrier.id}>
                      <td><p className="font-semibold">{carrier.name}</p><p className="mt-1 font-mono text-[11px] text-slate-400">{carrier.code}</p></td>
                      <td className="font-mono text-xs">{carrier.volumetric_divisor.toLocaleString("en-NG")}</td>
                      <td className="font-mono text-xs">{carrier.minimum_billable_kg} kg</td>
                      <td className="font-mono text-xs">{carrier.rounding_increment_kg} kg</td>
                      <td><span className={badge(carrier.active)}>{carrier.active ? "Active" : "Inactive"}</span></td>
                      <td className="text-right"><div className="flex justify-end gap-2"><button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "carrier", id: carrier.id })}>Edit</button>{carrier.active && <form action={deactivateTariffItem}><input type="hidden" name="kind" value="carrier"/><input type="hidden" name="id" value={carrier.id}/><button className={dangerButton}>Deactivate</button></form>}</div></td>
                    </tr>)}
                    {!carriers.length && <tr><td colSpan={6}><Empty>No carriers configured.</Empty></td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "surcharges" && (
            <div className="p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold">Tariff surcharges and services</h2><p className="mt-1 text-xs text-slate-500">Required fees are always included. Optional services are selected by customers or staff.</p></div><button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "surcharge" })}>+ Add surcharge</button></div>
              <div className="overflow-x-auto">
                <table className="workspace-table w-full min-w-[760px] text-sm">
                  <thead><tr><th>Rate card</th><th>Charge</th><th>Method</th><th>Amount</th><th>Type</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {surcharges.map((charge) => {
                      const card = cards.find((item) => item.id === charge.rate_card_id);
                      return <tr key={charge.id}>
                        <td className="font-mono text-xs">{card ? `${card.origin_zone_code} → ${card.destination_zone_code}` : "Unknown card"}</td>
                        <td><p className="font-semibold">{charge.label}</p><p className="font-mono text-[10px] text-slate-400">{charge.code}</p></td>
                        <td className="text-xs capitalize">{charge.calculation_method.replaceAll("_", " ")}</td>
                        <td className="font-mono text-xs">{charge.calculation_method === "percentage" ? `${charge.amount}%` : money(charge.amount)}</td>
                        <td><span className={charge.optional ? "rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600" : "rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800"}>{charge.optional ? "Optional" : "Required"}</span></td>
                        <td><span className={badge(charge.active)}>{charge.active ? "Active" : "Inactive"}</span></td>
                        <td className="text-right"><div className="flex justify-end gap-2"><button type="button" className={secondaryButton} onClick={() => setDrawer({ kind: "surcharge", cardId: charge.rate_card_id, surchargeId: charge.id })}>Edit</button>{charge.active && <form action={deactivateTariffItem}><input type="hidden" name="kind" value="surcharge"/><input type="hidden" name="id" value={charge.id}/><button className={dangerButton}>Deactivate</button></form>}</div></td>
                      </tr>;
                    })}
                    {!surcharges.length && <tr><td colSpan={7}><Empty>No surcharges configured.</Empty></td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <aside className="workspace-card space-y-4 p-4 sm:p-5 xl:sticky xl:top-24">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-700">Live pricing tool</p><h2 className="mt-1 text-lg font-bold text-[#0B132B]">Quote simulator</h2><p className="mt-1 text-xs leading-5 text-slate-500">Uses the same database tariff rules used by the booking calculator.</p></div>
            <span className="rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">NGN</span>
          </div>
          <form onSubmit={runSimulator} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Origin airport"><select value={simOrigin} onChange={(e) => setSimOrigin(e.target.value)} className={inputClass}>{HUBS.map((hub) => <option key={hub}>{hub}</option>)}</select></Field>
              <Field label="Destination airport"><select value={simDestination} onChange={(e) => setSimDestination(e.target.value)} className={inputClass}>{HUBS.map((hub) => <option key={hub}>{hub}</option>)}</select></Field>
            </div>
            <Field label="Carrier"><select value={simCarrier} onChange={(e) => setSimCarrier(e.target.value)} className={inputClass}><option value="">Choose carrier</option>{carriers.filter((carrier) => carrier.active).map((carrier) => <option key={carrier.id} value={carrier.id}>{carrier.name}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Actual weight (kg)"><input type="number" min="0.001" step="0.001" required value={simWeight} onChange={(e) => setSimWeight(e.target.value)} className={inputClass}/></Field>
              <Field label="Pieces"><input type="number" min="1" step="1" required value={simPieces} onChange={(e) => setSimPieces(e.target.value)} className={inputClass}/></Field>
            </div>
            <div><p className="mb-2 text-xs font-medium text-slate-600">Dimensions per piece (cm)</p><div className="grid grid-cols-3 gap-2">{[["L",simLength,setSimLength],["W",simWidth,setSimWidth],["H",simHeight,setSimHeight]].map(([label,value,setter]) => <label key={String(label)} className="text-[10px] font-medium text-slate-500">{String(label)}<input type="number" min="0.1" step="0.1" value={String(value)} onChange={(e) => (setter as (value:string)=>void)(e.target.value)} className={inputClass}/></label>)}</div></div>
            <Field label="Declared value (₦, for insurance)"><input type="number" min="0" step="0.01" value={simDeclaredValue} onChange={(e) => setSimDeclaredValue(e.target.value)} className={inputClass}/></Field>
            {simulatorOptions.length > 0 && <div className="space-y-2 border-t border-slate-100 pt-3"><p className="text-xs font-semibold text-slate-700">Optional services</p>{simulatorOptions.map((service) => <label key={service.id} className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={selectedServices.includes(service.code)} onChange={(e) => setSelectedServices((current) => e.target.checked ? [...current,service.code] : current.filter((code) => code !== service.code))}/>{service.label}</label>)}</div>}
            <button disabled={isPending || !simCarrier} className={primaryButton + " w-full"}>{isPending ? "Calculating..." : "Calculate live quote"}</button>
          </form>
          {simResult && !simResult.success && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{simResult.message}</p>}
          {quote && <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
            <div className="flex items-end justify-between gap-2"><div><p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">Estimated total</p><p className="mt-1 text-2xl font-bold tabular-nums text-[#0B132B]">{money(quote.total_ngn)}</p></div><span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-800">Calculated</span></div>
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-white p-2 text-center"><div><p className="text-[9px] text-slate-500">Actual</p><p className="mt-1 font-mono text-xs">{Number(quote.actual_weight_kg).toFixed(2)}</p></div><div><p className="text-[9px] text-slate-500">Volumetric</p><p className="mt-1 font-mono text-xs">{Number(quote.volumetric_weight_kg).toFixed(2)}</p></div><div><p className="text-[9px] text-slate-500">Chargeable</p><p className="mt-1 font-mono text-xs font-semibold">{Number(quote.chargeable_weight_kg).toFixed(2)}</p></div></div>
            <p className="text-xs text-slate-600">Weight tier: <strong className="text-slate-900">{String((quote.weight_bracket as Record<string,unknown>)?.name ?? "—")}</strong></p>
            <div className="space-y-1 border-t border-emerald-200 pt-2">{quoteLines.map((line,index) => <div key={line.code + index} className="flex justify-between gap-2 text-xs"><span className="text-slate-600">{line.label}</span><span className="font-mono tabular-nums text-slate-900">{money(line.amount_ngn)}</span></div>)}</div>
            <p className="text-[10px] text-slate-500">Rate card: {String(quote.rate_card_id)}</p>
          </div>}
          {!simResult && <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">Enter cargo details and calculate to see the chargeable weight, selected bracket and itemised Naira price.</p>}
        </aside>
      </div>

      {drawer && <div className="fixed inset-0 z-[80]">
        <button type="button" aria-label="Close drawer" onClick={() => setDrawer(null)} className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]"/>
        <section role="dialog" aria-modal="true" className="absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-white shadow-2xl">
          <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-700">Tariff configuration</p><h2 className="mt-1 text-lg font-bold text-[#0B132B]">{drawer.kind === "rate" ? "New rate card" : drawer.kind === "zone" ? (drawer.code ? "Edit pricing zone" : "Create pricing zone") : drawer.kind === "carrier" ? (drawer.id ? "Edit carrier" : "Add carrier") : drawer.kind === "bracket" ? (drawer.bracketId ? "Edit weight bracket" : "Add weight bracket") : (drawer.surchargeId ? "Edit surcharge" : "Add surcharge")}</h2></div>
            <button type="button" onClick={() => setDrawer(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">Close</button>
          </header>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            {drawer.kind === "rate" && (() => {
              const existing = cards.find((card) => card.id === drawer.cardId);
              return <form action={saveRateCard} className="space-y-4">
                {existing && <input type="hidden" name="id" value={existing.id}/>}
                <Field label="Origin zone"><select name="origin_zone_code" required defaultValue={existing?.origin_zone_code ?? ""} className={inputClass}><option value="">Choose zone</option>{zones.map((zone) => <option key={zone.code} value={zone.code}>{zone.code} · {zone.name}</option>)}</select></Field>
                <Field label="Destination zone"><select name="destination_zone_code" required defaultValue={existing?.destination_zone_code ?? ""} className={inputClass}><option value="">Choose zone</option>{zones.map((zone) => <option key={zone.code} value={zone.code}>{zone.code} · {zone.name}</option>)}</select></Field>
                <Field label="Air carrier"><select name="carrier_id" required defaultValue={existing?.carrier_id ?? ""} className={inputClass}><option value="">Choose carrier</option>{carriers.map((carrier) => <option key={carrier.id} value={carrier.id}>{carrier.name}{carrier.active ? "" : " (inactive)"}</option>)}</select></Field>
                <div className="grid grid-cols-2 gap-3"><Field label="VAT rate (%)"><input name="vat_rate_percent" type="number" min="0" max="100" step="0.001" defaultValue={String(existing?.vat_rate_percent ?? 7.5)} required className={inputClass}/></Field><Field label="Quote validity (hours)"><input name="quote_valid_hours" type="number" min="1" max="168" defaultValue={String(existing?.quote_valid_hours ?? 24)} required className={inputClass}/></Field></div>
                <div className="grid grid-cols-2 gap-3"><Field label="Effective from"><input name="effective_from" type="date" defaultValue={existing?.effective_from ?? new Date().toISOString().slice(0,10)} required className={inputClass}/></Field><Field label="Effective to"><input name="effective_to" type="date" defaultValue={existing?.effective_to ?? ""} className={inputClass}/></Field></div>
                {existing?.active && <input type="hidden" name="is_default" value={existing.is_default ? "on" : "off"}/>}
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_default" value="on" defaultChecked={existing?.is_default ?? true} disabled={Boolean(existing?.active)}/> Default card for this route</label>
                <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">{existing?.active ? "This rate card is live. Changes affect future quotations. Deactivate it before changing its default status." : "New cards start inactive. Add at least one weight bracket and the required documentation and handling charges before activation."}</div>
                <button className={primaryButton + " w-full"}>{existing ? "Save rate card changes" : "Create rate card"}</button>
              </form>;
            })()}

            {drawer.kind === "zone" && (() => {
              const zone = zones.find((item) => item.code === drawer.code);
              return <form action={saveZone} className="space-y-4">
                <Field label="Zone code"><input name="code" required maxLength={20} defaultValue={zone?.code} readOnly={Boolean(zone)} placeholder="e.g. SOUTH_WEST" className={inputClass + (zone ? " bg-slate-100" : "")}/></Field>
                <Field label="Zone name"><input name="name" required maxLength={80} defaultValue={zone?.name} placeholder="e.g. South West" className={inputClass}/></Field>
                <button className={primaryButton + " w-full"}>{zone ? "Save zone name" : "Create zone"}</button>
              </form>;
            })()}

            {drawer.kind === "carrier" && (() => {
              const carrier = carriers.find((item) => item.id === drawer.id);
              return <form action={saveCarrier} className="space-y-4">
                <Field label="Carrier code"><input name="code" required maxLength={20} defaultValue={carrier?.code} readOnly={Boolean(carrier)} placeholder="e.g. AIRLINE_A" className={inputClass + (carrier ? " bg-slate-100" : "")}/></Field>
                <Field label="Carrier name"><input name="name" required maxLength={100} defaultValue={carrier?.name} placeholder="Carrier name" className={inputClass}/></Field>
                <Field label="Volumetric divisor"><select name="volumetric_divisor" defaultValue={String(carrier?.volumetric_divisor ?? 6000)} className={inputClass}><option value="5000">5,000</option><option value="6000">6,000</option></select></Field>
                <div className="grid grid-cols-2 gap-3"><Field label="Minimum billable kg"><input name="minimum_billable_kg" type="number" min="0.001" step="0.001" defaultValue={String(carrier?.minimum_billable_kg ?? 0.5)} required className={inputClass}/></Field><Field label="Rounding increment kg"><input name="rounding_increment_kg" type="number" min="0.001" step="0.001" defaultValue={String(carrier?.rounding_increment_kg ?? 0.5)} required className={inputClass}/></Field></div>
                <button className={primaryButton + " w-full"}>{carrier ? "Save carrier changes" : "Create carrier"}</button>
              </form>;
            })()}

            {drawer.kind === "bracket" && (() => {
              const existing = drawer.bracketId ? brackets.find((item) => item.id === drawer.bracketId) : undefined;
              const selectedCard = cards.find((card) => card.id === drawer.cardId) ?? (existing ? cards.find((card) => card.id === existing.rate_card_id) : undefined);
              return <div className="space-y-5">
                {selectedCard && <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold">{selectedCard.origin_zone_code} → {selectedCard.destination_zone_code}</p><p className="mt-1 text-[11px] text-slate-500">Manage the pricing tiers attached to this rate card.</p></div>}
                <form action={saveWeightBracket} className="space-y-4">
                  {existing && <input type="hidden" name="id" value={existing.id}/>}
                  <Field label="Rate card"><select name="rate_card_id" required defaultValue={existing?.rate_card_id ?? drawer.cardId} className={inputClass}><option value="">Choose rate card</option>{cards.map((card) => <option key={card.id} value={card.id}>{card.origin_zone_code} → {card.destination_zone_code} · {carrierById.get(card.carrier_id)?.name ?? "Carrier"}</option>)}</select></Field>
                  <Field label="Weight tier name"><input name="name" required minLength={2} maxLength={80} defaultValue={existing?.name} placeholder="Mini, Standard, Medium or Bulk Cargo" className={inputClass}/></Field>
                  <div className="grid grid-cols-2 gap-3"><Field label="Minimum kg"><input name="minimum_kg" type="number" min="0" step="0.001" required defaultValue={existing?.minimum_kg === undefined ? "" : String(existing.minimum_kg)} className={inputClass}/></Field><Field label="Maximum kg (blank = no limit)"><input name="maximum_kg" type="number" min="0" step="0.001" defaultValue={existing?.maximum_kg == null ? "" : String(existing.maximum_kg)} className={inputClass}/></Field></div>
                  <Field label="Pricing method"><select name="pricing_model" defaultValue={existing?.pricing_model ?? "fixed"} className={inputClass}><option value="fixed">Flat fee</option><option value="base_plus_per_kg">Base fee + per kg</option><option value="per_kg">Straight per kg</option></select></Field>
                  <Field label="Flat fee (₦)"><input name="fixed_fee_ngn" type="number" min="0" step="0.01" defaultValue={existing?.fixed_fee_ngn == null ? "" : String(existing.fixed_fee_ngn)} className={inputClass}/></Field>
                  <div className="grid grid-cols-2 gap-3"><Field label="Base fee (₦)"><input name="base_fee_ngn" type="number" min="0" step="0.01" defaultValue={existing?.base_fee_ngn == null ? "" : String(existing.base_fee_ngn)} className={inputClass}/></Field><Field label="Rate per kg (₦)"><input name="rate_per_kg_ngn" type="number" min="0" step="0.01" defaultValue={existing?.rate_per_kg_ngn == null ? "" : String(existing.rate_per_kg_ngn)} className={inputClass}/></Field></div>
                  <button className={primaryButton + " w-full"}>{existing ? "Save weight bracket" : "Add weight bracket"}</button>
                </form>
                {selectedCard && <div className="border-t border-slate-200 pt-4"><h3 className="mb-3 text-sm font-semibold">Configured tiers</h3><div className="space-y-2">{brackets.filter((item) => item.rate_card_id === selectedCard.id).map((item) => <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"><div><p className="text-sm font-semibold">{item.name}</p><p className="mt-1 font-mono text-[11px] text-slate-500">{item.minimum_kg}–{item.maximum_kg ?? "∞"} kg · {item.pricing_model}</p></div><div className="flex gap-2"><button type="button" className={secondaryButton} onClick={() => setDrawer({kind:"bracket",cardId:selectedCard.id,bracketId:item.id})}>Edit</button>{item.active && <form action={deactivateTariffItem}><input type="hidden" name="kind" value="weight_bracket"/><input type="hidden" name="id" value={item.id}/><button className={dangerButton}>Pause</button></form>}</div></div>)}</div></div>}
              </div>;
            })()}

            {drawer.kind === "surcharge" && (() => {
              const existing = drawer.surchargeId ? surcharges.find((item) => item.id === drawer.surchargeId) : undefined;
              return <form action={saveSurcharge} className="space-y-4">
                <Field label="Rate card"><select name="rate_card_id" required defaultValue={existing?.rate_card_id ?? drawer.cardId ?? ""} className={inputClass}><option value="">Choose rate card</option>{cards.map((card) => <option key={card.id} value={card.id}>{card.origin_zone_code} → {card.destination_zone_code}</option>)}</select></Field>
                <Field label="Charge code"><select name="code" defaultValue={existing?.code ?? "documentation"} className={inputClass}>{["documentation","handling","pickup","delivery","insurance","fragile","perishable","lithium_battery","other"].map((code) => <option key={code} value={code}>{code.replaceAll("_"," ")}</option>)}</select></Field>
                <Field label="Display label"><input name="label" required maxLength={100} defaultValue={existing?.label} placeholder="e.g. Airport handling" className={inputClass}/></Field>
                <Field label="Calculation method"><select name="calculation_method" defaultValue={existing?.calculation_method ?? "fixed"} className={inputClass}><option value="fixed">Fixed amount</option><option value="per_kg">Per chargeable kg</option><option value="percentage">Percentage</option></select></Field>
                <Field label="Amount"><input name="amount" type="number" min="0" step="0.01" required defaultValue={existing?.amount == null ? "" : String(existing.amount)} className={inputClass}/></Field>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="optional" defaultChecked={existing?.optional ?? false}/> Optional customer service</label>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="vat_applicable" defaultChecked={existing?.vat_applicable ?? true}/> VAT applies to this charge</label>
                <button className={primaryButton + " w-full"}>{existing ? "Save surcharge" : "Add surcharge"}</button>
              </form>;
            })()}
          </div>
        </section>
      </div>}
    </div>
  );
}
