export type Item = {
  pcs: number;
  l: number;
  w: number;
  h: number;
  kg: number;
};

export type WeightBreakdown = {
  gross: number;
  volumetric: number;
  chargeable: number;
};

/**
 * Air-freight volumetric weight uses cm dimensions / 6,000.
 * Chargeable weight is the greater of gross and volumetric weight,
 * rounded up to the next whole kilogram.
 */
export function weights(items: Item[]): WeightBreakdown {
  const gross = items.reduce((sum, item) => sum + item.kg, 0);
  const volumetric = items.reduce(
    (sum, item) => sum + (item.pcs * item.l * item.w * item.h) / 6000,
    0,
  );

  return {
    gross,
    volumetric,
    chargeable: Math.ceil(Math.max(gross, volumetric)),
  };
}
