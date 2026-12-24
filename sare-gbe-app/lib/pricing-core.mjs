/**
 * Pure air-freight weight calculations shared by the application and tests.
 * Dimensions are centimetres and the volumetric divisor is 6,000 cm3/kg.
 */
export function weights(items) {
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
