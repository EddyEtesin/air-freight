export type AirFreightItem = {
  pcs: number;
  l: number;
  w: number;
  h: number;
  kg: number;
};

export type CarrierWeightRules = {
  volumetric_divisor: number;
  minimum_billable_kg: number;
  rounding_increment_kg: number;
};

export type AirFreightWeightBreakdown = {
  gross: number;
  volumetric: number;
  chargeable: number;
};

export type AirFreightWeightBracket = {
  id?: string;
  name?: string;
  active: boolean;
  minimum_kg: number;
  maximum_kg: number | null;
  pricing_model: "fixed" | "base_plus_per_kg" | "per_kg";
  fixed_fee_ngn?: number | null;
  base_fee_ngn?: number | null;
  rate_per_kg_ngn?: number | null;
};

export type AirFreightSurcharge = {
  code: string;
  label: string;
  calculation_method: "fixed" | "per_kg" | "percentage";
  amount: number;
  optional: boolean;
  vat_applicable: boolean;
  active: boolean;
};

export function calculateAirFreightWeights(
  items: AirFreightItem[],
  carrier: CarrierWeightRules,
): AirFreightWeightBreakdown;

export function findWeightBracket(
  brackets: AirFreightWeightBracket[],
  chargeableKg: number,
): AirFreightWeightBracket | null;

export function calculateAirFreightQuote(input: {
  chargeableKg: number;
  bracket: AirFreightWeightBracket;
  surcharges?: AirFreightSurcharge[];
  selectedServices?: string[];
  declaredValue?: number;
  vatRatePercent?: number;
}): {
  breakdown: Record<string, number>;
  total: number;
  totalKobo: number;
  taxableAmount: number;
  vat: number;
  lines: Array<{
    code: string;
    label: string;
    amount: number;
    vatApplicable: boolean;
  }>;
};
