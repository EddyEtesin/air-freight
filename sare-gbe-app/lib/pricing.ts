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

export { weights } from "./pricing-core.mjs";
