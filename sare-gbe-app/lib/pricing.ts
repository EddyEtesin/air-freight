export type Item = { pcs: number; l: number; w: number; h: number; kg: number };

export function weights(items: Item[]) {
  const gross = items.reduce((sum, i) => sum + i.kg, 0);
  const volumetric = items.reduce((sum, i) => sum + (i.pcs * i.l * i.w * i.h) / 6000, 0);
  return { gross, volumetric, chargeable: Math.ceil(Math.max(gross, volumetric)) };
}