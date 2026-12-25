export function weights(items: {
  pcs: number;
  l: number;
  w: number;
  h: number;
  kg: number;
}[]): {
  gross: number;
  volumetric: number;
  chargeable: number;
};
