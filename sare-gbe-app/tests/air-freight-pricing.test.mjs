import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateAirFreightWeights,
  findWeightBracket,
  calculateAirFreightQuote,
} from "../lib/air-freight-pricing-core.mjs";

test("uses the greater of gross and volumetric weight with carrier divisor 5000", () => {
  const result = calculateAirFreightWeights(
    [{ pcs: 1, l: 50, w: 40, h: 30, kg: 2 }],
    { volumetric_divisor: 5000, minimum_billable_kg: 0.5, rounding_increment_kg: 0.5 },
  );
  assert.equal(result.gross, 2);
  assert.equal(result.volumetric, 12);
  assert.equal(result.chargeable, 12);
});

test("uses divisor 6000 and rounds chargeable weight up by configured increments", () => {
  const result = calculateAirFreightWeights(
    [{ pcs: 1, l: 50, w: 40, h: 30, kg: 2 }],
    { volumetric_divisor: 6000, minimum_billable_kg: 0.5, rounding_increment_kg: 0.5 },
  );
  assert.equal(result.volumetric, 10);
  assert.equal(result.chargeable, 10);
});

test("applies minimum billable weight and totals actual weight over items", () => {
  const result = calculateAirFreightWeights(
    [
      { pcs: 1, l: 10, w: 10, h: 10, kg: 0.1 },
      { pcs: 2, l: 10, w: 10, h: 10, kg: 0.2 },
    ],
    { volumetric_divisor: 6000, minimum_billable_kg: 0.5, rounding_increment_kg: 0.25 },
  );
  assert.equal(result.gross, 0.3);
  assert.equal(result.chargeable, 0.5);
});

test("selects a bracket using inclusive boundaries", () => {
  const brackets = [
    { name: "Mini", minimum_kg: 0.5, maximum_kg: 2, active: true, pricing_model: "fixed" },
    { name: "Standard", minimum_kg: 2.1, maximum_kg: 10, active: true, pricing_model: "base_plus_per_kg" },
  ];
  assert.equal(findWeightBracket(brackets, 2), brackets[0]);
  assert.equal(findWeightBracket(brackets, 2)?.name, "Mini");
  assert.equal(findWeightBracket(brackets, 2.05), null);
  assert.equal(findWeightBracket(brackets, 2.1), brackets[1]);
});

test("calculates air freight, required and selected surcharges, and VAT", () => {
  const quote = calculateAirFreightQuote({
    chargeableKg: 5,
    bracket: { pricing_model: "base_plus_per_kg", base_fee_ngn: 1000, rate_per_kg_ngn: 200 },
    surcharges: [
      { code: "documentation", label: "Documentation", calculation_method: "fixed", amount: 300, optional: false, vat_applicable: true, active: true },
      { code: "pickup", label: "Pickup", calculation_method: "fixed", amount: 500, optional: true, vat_applicable: true, active: true },
      { code: "insurance", label: "Insurance", calculation_method: "percentage", amount: 1, optional: true, vat_applicable: false, active: true },
    ],
    selectedServices: ["pickup", "insurance"],
    declaredValue: 20000,
    vatRatePercent: 7.5,
  });
  assert.equal(quote.breakdown["Air freight"], 2000);
  assert.equal(quote.breakdown.Documentation, 300);
  assert.equal(quote.breakdown.Pickup, 500);
  assert.equal(quote.breakdown.Insurance, 200);
  assert.equal(quote.breakdown["VAT (7.5% on applicable charges)"], 210);
  assert.equal(quote.total, 3210);
});

test("does not include optional services that customers did not select", () => {
  const quote = calculateAirFreightQuote({
    chargeableKg: 1,
    bracket: { pricing_model: "fixed", fixed_fee_ngn: 4500 },
    surcharges: [
      { code: "pickup", label: "Pickup", calculation_method: "fixed", amount: 800, optional: true, vat_applicable: false, active: true },
    ],
    selectedServices: [],
    vatRatePercent: 0,
  });
  assert.equal(quote.total, 4500);
  assert.equal("Pickup" in quote.breakdown, false);
});

test("requires declared goods value when insurance is selected", () => {
  assert.throws(() => calculateAirFreightQuote({
    chargeableKg: 1,
    bracket: { pricing_model: "fixed", fixed_fee_ngn: 4500 },
    surcharges: [
      { code: "insurance", label: "Insurance", calculation_method: "percentage", amount: 1, optional: true, vat_applicable: false, active: true },
    ],
    selectedServices: ["insurance"],
    declaredValue: 0,
  }), /declared value/);
});
