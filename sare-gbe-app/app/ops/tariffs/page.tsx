import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { HUBS } from "@/lib/validations";
import {
  activateRateCard,
  deactivateTariffItem,
  deleteZone,
  mapHubToZone,
  removeHubAssignment,
  renameWeightBracket,
  saveCarrier,
  saveRateCard,
  saveSurcharge,
  saveWeightBracket,
  saveZone,
  setZoneActive,
} from "./actions";

type Params = Promise<{ message?: string }>;
const input = "mt-1 w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm";
const button = "rounded-md bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400";
const secondaryButton = "rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50";

async function TariffManager({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();

  const [zones, hubs, carriers, cards, brackets, surcharges] = await Promise.all([
    supabase.from("air_freight_zones").select("*").order("code"),
    supabase.from("air_freight_hubs").select("*").order("hub_code"),
    supabase.from("air_freight_carriers").select("*").order("name"),
    supabase.from("air_freight_rate_cards").select("*").order("origin_zone_code"),
    supabase.from("air_freight_weight_brackets").select("*").order("minimum_kg"),
    supabase.from("air_freight_surcharges").select("*").order("label"),
  ]);

  const zoneRows = zones.data ?? [];
  const hubRows = hubs.data ?? [];
  const assignedHubCodes = new Set(hubRows.map((hub) => hub.hub_code));
  const unassignedHubs = HUBS.filter((hub) => !assignedHubCodes.has(hub));
  const carrierRows = carriers.data ?? [];
  const cardRows = cards.data ?? [];
  const bracketRows = brackets.data ?? [];
  const surchargeRows = surcharges.data ?? [];

  function cardLabel(card: (typeof cardRows)[number]) {
    const carrier = carrierRows.find((item) => item.id === card.carrier_id);
    return `${card.origin_zone_code} → ${card.destination_zone_code} · ${carrier?.name ?? "Unknown carrier"}`;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Pricing configuration</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-950">Air-freight tariff manager</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Configure carriers, airport zones, route tariffs, weight brackets and service charges. Only active rate cards with valid weight brackets are used for customer quotations.
        </p>
      </header>

      {message && <p role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{message}</p>}

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div><h2 className="font-semibold">1. Create a pricing zone</h2><p className="mt-1 text-xs text-slate-500">Zones allow multiple airports to share a route rate.</p></div>
          <form action={saveZone} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Zone code<input name="code" required maxLength={20} placeholder="e.g. LAGOS" className={input}/></label>
            <label className="text-sm">Zone name<input name="name" required maxLength={80} placeholder="e.g. Lagos Zone" className={input}/></label>
            <button className={button + " sm:col-span-2"}>Save zone</button>
          </form>
          <div className="space-y-2">
            {zoneRows.map((zone) => {
              const assignedHubs = hubRows.filter((hub) => hub.zone_code === zone.code);
              const linkedCards = cardRows.filter((card) =>
                card.origin_zone_code === zone.code || card.destination_zone_code === zone.code,
              );
              const inUse = assignedHubs.length > 0 || linkedCards.length > 0;
              return (
                <div key={zone.code} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div>
                    <p className="text-sm font-semibold">{zone.code} · {zone.name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {assignedHubs.length} airport hub(s) · {linkedCards.length} rate card(s)
                    </p>
                    <span className={zone.active ? "text-xs font-medium text-emerald-700" : "text-xs font-medium text-slate-400"}>
                      {zone.active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={setZoneActive}>
                      <input type="hidden" name="code" value={zone.code}/>
                      <input type="hidden" name="active" value={zone.active ? "false" : "true"}/>
                      <button className={secondaryButton}>{zone.active ? "Deactivate" : "Reactivate"}</button>
                    </form>
                    <form action={deleteZone}>
                      <input type="hidden" name="code" value={zone.code}/>
                      <button className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">Remove zone</button>
                    </form>
                    {inUse && (
                      <span className="max-w-56 text-right text-xs text-slate-500">
                        Use the airport hub assignments below to move or unassign hubs. Unused route cards are removed automatically. Zones used by saved customer quotes cannot be deleted.
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {!zoneRows.length && <p className="text-xs text-slate-500">No zones configured yet.</p>}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div><h2 className="font-semibold">2. Configure an air carrier</h2><p className="mt-1 text-xs text-slate-500">The divisor and billing increments are applied to cargo dimensions and weight.</p></div>
          <form action={saveCarrier} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Carrier code<input name="code" required maxLength={20} placeholder="e.g. CARRIER_A" className={input}/></label>
            <label className="text-sm">Carrier name<input name="name" required maxLength={100} placeholder="Airline or express carrier" className={input}/></label>
            <label className="text-sm">Volumetric divisor<select name="volumetric_divisor" defaultValue="6000" className={input}><option value="5000">5,000</option><option value="6000">6,000</option></select></label>
            <label className="text-sm">Minimum billable kg<input name="minimum_billable_kg" type="number" min="0.001" step="0.001" defaultValue="0.5" required className={input}/></label>
            <label className="text-sm">Rounding increment kg<input name="rounding_increment_kg" type="number" min="0.001" step="0.001" defaultValue="0.5" required className={input}/></label>
            <button className={button + " self-end"}>Save carrier</button>
          </form>
          <div className="space-y-2">
            {carrierRows.map((carrier) => (
              <div key={carrier.id} className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2 text-xs">
                <span>{carrier.name} · divisor {carrier.volumetric_divisor} · min {carrier.minimum_billable_kg} kg · round {carrier.rounding_increment_kg} kg</span>
                <span className={carrier.active ? "text-emerald-700" : "text-slate-400"}>{carrier.active ? "Active" : "Inactive"}</span>
              </div>
            ))}
            {!carrierRows.length && <p className="text-xs text-slate-500">No carriers configured yet.</p>}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-semibold">3. Manage airport hub assignments</h2>
          <p className="mt-1 text-xs text-slate-500">Move an airport to another zone or remove its assignment. Removing an assignment does not delete the airport.</p>
        </div>
        {unassignedHubs.length > 0 ? (
          <form action={mapHubToZone} className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Unassigned airport hub
              <select name="hub_code" required className={input}>
                {unassignedHubs.map((hub) => <option key={hub} value={hub}>{hub}</option>)}
              </select>
            </label>
            <label className="text-sm">Assign to zone
              <select name="zone_code" required className={input}>
                <option value="">Choose an active zone</option>
                {zoneRows.filter((zone) => zone.active).map((zone) => <option key={zone.code} value={zone.code}>{zone.code} · {zone.name}</option>)}
              </select>
            </label>
            <button className={button + " self-end"} disabled={!zoneRows.some((zone) => zone.active)}>Assign airport</button>
          </form>
        ) : (
          <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-500">All available airport hubs are currently assigned.</p>
        )}
        <div className="space-y-2">
          {hubRows.map((hub) => (
            <div key={hub.hub_code} className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-20">
                <p className="text-sm font-semibold">{hub.hub_code}</p>
                <p className="text-xs text-slate-500">Currently assigned to {hub.zone_code}</p>
              </div>
              <form action={mapHubToZone} className="flex flex-1 flex-wrap items-end gap-2">
                <input type="hidden" name="hub_code" value={hub.hub_code}/>
                <label className="min-w-48 flex-1 text-xs">Move to another zone
                  <select name="zone_code" defaultValue={hub.zone_code} required className={input}>
                    {zoneRows.filter((zone) => zone.code === hub.zone_code || zone.active).map((zone) => (
                      <option key={zone.code} value={zone.code}>{zone.code} · {zone.name}{zone.active ? "" : " (inactive)"}</option>
                    ))}
                  </select>
                </label>
                <button className={secondaryButton}>Save change</button>
              </form>
              <form action={removeHubAssignment}>
                <input type="hidden" name="hub_code" value={hub.hub_code}/>
                <button className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">Remove assignment</button>
              </form>
            </div>
          ))}
          {!hubRows.length && <p className="text-xs text-slate-500">No airport hubs have been assigned to zones.</p>}
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div><h2 className="font-semibold">4. Create a zone-to-zone rate card</h2><p className="mt-1 text-xs text-slate-500">New rate cards are saved inactive until the carrier, zones, airport hubs, named weight brackets and required charges are ready.</p></div>
          <form action={saveRateCard} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Origin zone<select name="origin_zone_code" required className={input}><option value="">Choose zone</option>{zoneRows.map((zone) => <option key={zone.code} value={zone.code}>{zone.code}</option>)}</select></label>
            <label className="text-sm">Destination zone<select name="destination_zone_code" required className={input}><option value="">Choose zone</option>{zoneRows.map((zone) => <option key={zone.code} value={zone.code}>{zone.code}</option>)}</select></label>
            <label className="text-sm sm:col-span-2">Air carrier<select name="carrier_id" required className={input}><option value="">Choose carrier</option>{carrierRows.filter((carrier) => carrier.active).map((carrier) => <option key={carrier.id} value={carrier.id}>{carrier.name}</option>)}</select></label>
            <label className="text-sm">VAT rate (%)<input name="vat_rate_percent" type="number" min="0" max="100" step="0.001" defaultValue="7.5" required className={input}/></label>
            <label className="text-sm">Quote validity (hours)<input name="quote_valid_hours" type="number" min="1" max="168" defaultValue="24" required className={input}/></label>
            <label className="text-sm">Effective from<input name="effective_from" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required className={input}/></label>
            <label className="text-sm">Effective to (optional)<input name="effective_to" type="date" className={input}/></label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="is_default" defaultChecked/> Use as the default card for this zone pair</label>
            <button className={button + " sm:col-span-2"} disabled={!zoneRows.length || !carrierRows.some((carrier) => carrier.active)}>Save rate card</button>
          </form>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div><h2 className="font-semibold">Existing rate cards</h2><p className="mt-1 text-xs text-slate-500">Use the activation checklist on each card to see exactly what is still required.</p></div>
          <div className="space-y-3">
            {cardRows.map((card) => (
              <div key={card.id} className="space-y-2 rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{cardLabel(card)}</p>
                  <span className={card.active ? "text-xs font-semibold text-emerald-700" : "text-xs text-slate-500"}>{card.active ? (card.is_default ? "Active default" : "Active alternate") : "Inactive"}</span>
                </div>
                <p className="text-xs text-slate-500">VAT {card.vat_rate_percent}% · validity {card.quote_valid_hours} hours · effective {card.effective_from}{card.effective_to ? " to " + card.effective_to : ""}</p>
                {(() => {
                  const carrier = carrierRows.find((item) => item.id === card.carrier_id);
                  const originZone = zoneRows.find((item) => item.code === card.origin_zone_code);
                  const destinationZone = zoneRows.find((item) => item.code === card.destination_zone_code);
                  const hasOriginHub = hubRows.some((hub) => hub.zone_code === card.origin_zone_code);
                  const hasDestinationHub = hubRows.some((hub) => hub.zone_code === card.destination_zone_code);
                  const hasBracket = bracketRows.some((bracket) => bracket.rate_card_id === card.id && bracket.active);
                  const hasDocumentation = surchargeRows.some((charge) => charge.rate_card_id === card.id && charge.active && charge.code === "documentation" && !charge.optional);
                  const hasHandling = surchargeRows.some((charge) => charge.rate_card_id === card.id && charge.active && charge.code === "handling" && !charge.optional);
                  const today = new Date().toISOString().slice(0, 10);
                  const validDates = card.effective_from <= today && (!card.effective_to || card.effective_to >= today);
                  const readiness = [
                    ["Active carrier", Boolean(carrier?.active)],
                    ["Active origin and destination zones", Boolean(originZone?.active && destinationZone?.active)],
                    ["Airport hub assigned to each zone", Boolean(hasOriginHub && hasDestinationHub)],
                    ["At least one active weight bracket", Boolean(hasBracket)],
                    ["Required documentation charge", Boolean(hasDocumentation)],
                    ["Required airport handling charge", Boolean(hasHandling)],
                    ["Within effective dates", validDates],
                  ] as const;
                  const ready = readiness.every(([, complete]) => complete);
                  return (
                    <div className="space-y-1 rounded-md bg-slate-50 p-3">
                      <p className="text-xs font-semibold text-slate-700">{ready ? "Ready to activate" : "Activation requirements"}</p>
                      <div className="grid gap-1 sm:grid-cols-2">
                        {readiness.map(([label, complete]) => (
                          <p key={label} className={complete ? "text-xs text-emerald-700" : "text-xs text-amber-800"}>
                            {complete ? "✓" : "•"} {label}
                          </p>
                        ))}
                      </div>
                      {card.is_default
                        ? <p className="pt-1 text-xs text-slate-500">This card is the default tariff for its route. Activating it will retire the previous active default for the same route.</p>
                        : <p className="pt-1 text-xs text-slate-500">This is an alternate card. Customer instant quotations use the active default card for the route.</p>}
                    </div>
                  );
                })()}
                {!card.active ? (
                  <form action={activateRateCard}><input type="hidden" name="id" value={card.id}/><button className={secondaryButton}>Activate rate card</button></form>
                ) : (
                  <form action={deactivateTariffItem}><input type="hidden" name="kind" value="rate_card"/><input type="hidden" name="id" value={card.id}/><button className={secondaryButton}>Deactivate</button></form>
                )}
              </div>
            ))}
            {!cardRows.length && <p className="text-xs text-slate-500">No route rate cards configured yet.</p>}
          </div>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div><h2 className="font-semibold">5. Add a weight bracket</h2><p className="mt-1 text-xs text-slate-500">Use a fixed fee, base fee plus per-kg rate, or a straight per-kg rate.</p></div>
          <form action={saveWeightBracket} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">Rate card<select name="rate_card_id" required className={input}><option value="">Choose rate card</option>{cardRows.map((card) => <option key={card.id} value={card.id}>{cardLabel(card)}{card.active ? " (active)" : " (inactive)"}</option>)}</select></label>
            <label className="text-sm sm:col-span-2">Weight bracket name<input name="name" required minLength={2} maxLength={80} placeholder="e.g. Mini, Standard, Medium or Bulk Cargo" className={input}/></label>
            <label className="text-sm">Minimum kg<input name="minimum_kg" type="number" min="0" step="0.001" required className={input}/></label>
            <label className="text-sm">Maximum kg (blank = no limit)<input name="maximum_kg" type="number" min="0" step="0.001" className={input}/></label>
            <label className="text-sm sm:col-span-2">Pricing method<select name="pricing_model" defaultValue="fixed" className={input}><option value="fixed">Flat fee</option><option value="base_plus_per_kg">Base fee + per kg</option><option value="per_kg">Per kg</option></select></label>
            <label className="text-sm">Flat fee (₦)<input name="fixed_fee_ngn" type="number" min="0" step="0.01" className={input}/></label>
            <label className="text-sm">Base fee (₦)<input name="base_fee_ngn" type="number" min="0" step="0.01" className={input}/></label>
            <label className="text-sm sm:col-span-2">Rate per kg (₦)<input name="rate_per_kg_ngn" type="number" min="0" step="0.01" className={input}/></label>
            <button className={button + " sm:col-span-2"} disabled={!cardRows.length}>Save weight bracket</button>
          </form>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div><h2 className="font-semibold">6. Add a surcharge or service</h2><p className="mt-1 text-xs text-slate-500">Required fees are always included. Optional services appear for customers to select.</p></div>
          <form action={saveSurcharge} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">Rate card<select name="rate_card_id" required className={input}><option value="">Choose rate card</option>{cardRows.map((card) => <option key={card.id} value={card.id}>{cardLabel(card)}</option>)}</select></label>
            <label className="text-sm">Service code<select name="code" className={input}><option value="documentation">Documentation</option><option value="handling">Airport handling</option><option value="pickup">Pickup</option><option value="delivery">Destination delivery</option><option value="insurance">Insurance</option><option value="fragile">Fragile cargo</option><option value="perishable">Perishables</option><option value="lithium_battery">Lithium batteries</option><option value="other">Other</option></select></label>
            <label className="text-sm">Customer-facing label<input name="label" required maxLength={100} placeholder="e.g. Airport handling" className={input}/></label>
            <label className="text-sm">Calculation method<select name="calculation_method" className={input}><option value="fixed">Fixed charge</option><option value="per_kg">Per kg</option><option value="percentage">Percentage</option></select></label>
            <label className="text-sm">Amount or percentage<input name="amount" type="number" min="0" step="0.0001" required className={input}/></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="optional"/> Customer can choose this service</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="vat_applicable" defaultChecked/> Include in taxable amount</label>
            <button className={button + " sm:col-span-2"} disabled={!cardRows.length}>Save surcharge</button>
          </form>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Configured weight brackets</h2>
          {bracketRows.map((bracket) => {
            const card = cardRows.find((item) => item.id === bracket.rate_card_id);
            const formula = bracket.pricing_model === "fixed"
              ? `₦${Number(bracket.fixed_fee_ngn).toLocaleString("en-NG")} flat`
              : bracket.pricing_model === "base_plus_per_kg"
                ? `₦${bracket.base_fee_ngn} base + ₦${bracket.rate_per_kg_ngn}/kg`
                : `₦${bracket.rate_per_kg_ngn}/kg`;
            return (
              <div key={bracket.id} className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{bracket.name}</p>
                    <p className="text-xs text-slate-500">
                      {card ? cardLabel(card) : "Unknown card"} · {bracket.minimum_kg}–{bracket.maximum_kg ?? "∞"} kg · {formula}
                    </p>
                  </div>
                  {bracket.active ? (
                    <form action={deactivateTariffItem}>
                      <input type="hidden" name="kind" value="weight_bracket"/>
                      <input type="hidden" name="id" value={bracket.id}/>
                      <button className={secondaryButton}>Deactivate</button>
                    </form>
                  ) : <span className="text-xs text-slate-400">Inactive</span>}
                </div>
                <form action={renameWeightBracket} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={bracket.id}/>
                  <input name="name" required minLength={2} maxLength={80} defaultValue={bracket.name} className="min-w-0 flex-1 rounded-md border border-slate-300 p-2 text-xs"/>
                  <button className={secondaryButton}>Save name</button>
                </form>
              </div>
            );
          })}
          {!bracketRows.length && <p className="text-xs text-slate-500">No weight brackets configured.</p>}
        </div>
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Configured surcharges</h2>
          {surchargeRows.map((charge) => {
            const card = cardRows.find((item) => item.id === charge.rate_card_id);
            return <div key={charge.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs"><span>{card ? cardLabel(card) : "Unknown card"} · {charge.label} · {charge.calculation_method} · {charge.amount}{charge.optional ? " · optional" : " · required"}{charge.vat_applicable ? " · taxable" : ""}</span>{charge.active ? <form action={deactivateTariffItem}><input type="hidden" name="kind" value="surcharge"/><input type="hidden" name="id" value={charge.id}/><button className={secondaryButton}>Deactivate</button></form> : <span className="text-slate-400">Inactive</span>}</div>;
          })}
          {!surchargeRows.length && <p className="text-xs text-slate-500">No surcharges configured.</p>}
        </div>
      </section>

      <p className="rounded-lg bg-slate-50 p-4 text-xs leading-5 text-slate-600">
        A route will not produce customer quotations until its hubs are assigned to zones, an active carrier and rate card exist, and an active weight bracket covers the customer&apos;s billable weight. Deactivating a tariff does not change quotations already issued.
      </p>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading tariff configuration...</p>}><TariffManager searchParams={searchParams}/></Suspense>;
}
