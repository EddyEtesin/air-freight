import test from "node:test";
import assert from "node:assert/strict";
import { weights } from "../lib/pricing-core.mjs";

test("uses gross weight when it exceeds volumetric weight", () => {
  const result = weights([{ pcs: 1, l: 20, w: 20, h: 20, kg: 5 }]);
  assert.equal(result.gross, 5);
  assert.equal(result.volumetric, 20 / 7.5);
  assert.equal(result.chargeable, 5);
});

test("uses volumetric weight and rounds up to the next kilogram", () => {
  const result = weights([{ pcs: 2, l: 50, w: 40, h: 30, kg: 2 }]);
  assert.equal(result.gross, 2);
  assert.equal(result.volumetric, 20);
  assert.equal(result.chargeable, 20);
});

test("includes piece count in volumetric weight", () => {
  const result = weights([{ pcs: 3, l: 60, w: 40, h: 30, kg: 1 }]);
  assert.equal(result.volumetric, 36);
  assert.equal(result.chargeable, 36);
});

test("returns zero weights for an empty list", () => {
  assert.deepEqual(weights([]), { gross: 0, volumetric: 0, chargeable: 0 });
});
