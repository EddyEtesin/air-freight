const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateAirFreightWeights(items, carrier) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Add at least one cargo item.");
  }

  const divisor = Number(carrier?.volumetric_divisor);
  const minimum = Number(carrier?.minimum_billable_kg);
  const increment = Number(carrier?.rounding_increment_kg);

  if (![5000, 6000].includes(divisor)) {
    throw new Error("The selected carrier has an invalid volumetric divisor.");
  }
  if (!Number.isFinite(minimum) || minimum <= 0 || !Number.isFinite(increment) || increment <= 0) {
    throw new Error("The selected carrier has invalid minimum-weight or rounding settings.");
  }

  let gross = 0;
  let volumetric = 0;

  for (const item of items) {
    const pcs = Number(item.pcs);
    const length = Number(item.l);
    const width = Number(item.w);
    const height = Number(item.h);
    const kg = Number(item.kg);

    if (![pcs, length, width, height, kg].every(Number.isFinite)
      || !Number.isInteger(pcs) || pcs < 1
      || length <= 0 || width <= 0 || height <= 0 || kg <= 0) {
      throw new Error("Check the weight and dimensions for each cargo item.");
    }

    gross += kg;
    volumetric += (pcs * length * width * height) / divisor;
  }

  const rawChargeable = Math.max(gross, volumetric, minimum);
  const increments = Math.ceil((rawChargeable - 1e-10) / increment);
  const chargeable = Number((increments * increment).toFixed(3));

  return {
    gross: Number(gross.toFixed(3)),
    volumetric: Number(volumetric.toFixed(3)),
    chargeable,
  };
}

export function findWeightBracket(brackets, chargeableKg) {
  return (brackets ?? []).find((bracket) => {
    if (!bracket.active) return false;
    const minimum = Number(bracket.minimum_kg);
    const maximum = bracket.maximum_kg == null ? null : Number(bracket.maximum_kg);
    return chargeableKg >= minimum && (maximum === null || chargeableKg <= maximum);
  }) ?? null;
}

export function calculateAirFreightQuote({
  chargeableKg,
  bracket,
  surcharges = [],
  selectedServices = [],
  declaredValue = 0,
  vatRatePercent = 7.5,
}) {
  if (!bracket) throw new Error("No active tariff covers this chargeable weight.");
  if (!Number.isFinite(chargeableKg) || chargeableKg <= 0) {
    throw new Error("Chargeable weight must be greater than zero.");
  }

  const model = bracket.pricing_model;
  const fixed = Number(bracket.fixed_fee_ngn ?? 0);
  const base = Number(bracket.base_fee_ngn ?? 0);
  const rate = Number(bracket.rate_per_kg_ngn ?? 0);
  let freight = 0;

  if (model === "fixed") freight = fixed;
  else if (model === "base_plus_per_kg") freight = base + (rate * chargeableKg);
  else if (model === "per_kg") freight = rate * chargeableKg;
  else throw new Error("The selected tariff has an unsupported pricing model.");

  if (!Number.isFinite(freight) || freight <= 0) {
    throw new Error("The configured air-freight tariff does not produce a payable amount.");
  }

  const lines = [{ code: "air_freight", label: "Air freight", amount: roundMoney(freight), vatApplicable: true }];
  const selected = new Set(selectedServices);
  const declared = Number(declaredValue || 0);

  for (const surcharge of surcharges) {
    if (!surcharge.active) continue;
    if (surcharge.optional && !selected.has(surcharge.code)) continue;

    const amount = Number(surcharge.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error(`The ${surcharge.label} tariff is invalid.`);
    }

    let lineAmount = amount;
    if (surcharge.calculation_method === "per_kg") {
      lineAmount = amount * chargeableKg;
    } else if (surcharge.calculation_method === "percentage") {
      if (surcharge.code === "insurance") {
        if (declared <= 0) throw new Error("Enter the declared value of the goods to calculate insurance.");
        lineAmount = declared * amount / 100;
      } else {
        lineAmount = freight * amount / 100;
      }
    } else if (surcharge.calculation_method !== "fixed") {
      throw new Error(`The ${surcharge.label} tariff has an unsupported calculation method.`);
    }

    lines.push({
      code: surcharge.code,
      label: surcharge.label,
      amount: roundMoney(lineAmount),
      vatApplicable: Boolean(surcharge.vat_applicable),
    });
  }

  const vatRate = Number(vatRatePercent);
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) {
    throw new Error("The configured VAT rate is invalid.");
  }
  const taxable = lines.filter((line) => line.vatApplicable)
    .reduce((sum, line) => sum + line.amount, 0);
  const vat = roundMoney(taxable * vatRate / 100);
  if (vat > 0) {
    lines.push({
      code: "vat",
      label: `VAT (${vatRate}% on applicable charges)`,
      amount: vat,
      vatApplicable: false,
    });
  }

  const breakdown = Object.fromEntries(lines.map((line) => [line.label, line.amount]));
  const total = roundMoney(lines.reduce((sum, line) => sum + line.amount, 0));

  if (!Number.isSafeInteger(Math.round(total * 100)) || total <= 0) {
    throw new Error("The calculated quotation is invalid.");
  }

  return {
    breakdown,
    total,
    totalKobo: Math.round(total * 100),
    taxableAmount: roundMoney(taxable),
    vat,
    lines,
  };
}
