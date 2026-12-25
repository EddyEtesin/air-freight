import test from "node:test";
import assert from "node:assert/strict";
import { interpretPaystackVerification } from "../lib/paystack-verify.mjs";

const expected = { reference: "SG-test-reference", amountKobo: 3_466_875 };

function response(status, overrides = {}) {
  return {
    status: true,
    data: {
      reference: expected.reference,
      amount: expected.amountKobo,
      currency: "NGN",
      status,
      paid_at: "2026-12-24T19:20:00.000Z",
      gateway_response: "Approved",
      ...overrides,
    },
  };
}

test("accepts a verified success with the expected reference, amount and currency", () => {
  assert.deepEqual(
    interpretPaystackVerification(response("success"), expected),
    {
      outcome: "success",
      amount: expected.amountKobo,
      paidAt: "2026-12-24T19:20:00.000Z",
    },
  );
});

test("classifies a verified failed transaction as retryable", () => {
  assert.deepEqual(
    interpretPaystackVerification(response("failed", { gateway_response: "Declined" }), expected),
    { outcome: "failed", status: "failed", gatewayResponse: "Declined" },
  );
});

test("classifies an abandoned transaction as retryable", () => {
  assert.deepEqual(
    interpretPaystackVerification(response("abandoned"), expected),
    { outcome: "failed", status: "abandoned", gatewayResponse: "Approved" },
  );
});

test("keeps pending and ongoing transactions pending", () => {
  for (const status of ["pending", "ongoing", "processing", "queued"]) {
    assert.deepEqual(
      interpretPaystackVerification(response(status), expected),
      { outcome: "pending", status },
    );
  }
});

test("does not treat a reversed transaction as an ordinary failed payment", () => {
  assert.deepEqual(
    interpretPaystackVerification(response("reversed"), expected),
    { outcome: "review", status: "reversed" },
  );
});

test("rejects a response for a different reference", () => {
  assert.deepEqual(
    interpretPaystackVerification(response("failed", { reference: "another-reference" }), expected),
    { outcome: "invalid", reason: "transaction_details_mismatch" },
  );
});

test("rejects an amount or currency mismatch", () => {
  assert.equal(
    interpretPaystackVerification(response("success", { amount: 1 }), expected).outcome,
    "invalid",
  );
  assert.equal(
    interpretPaystackVerification(response("failed", { currency: "USD" }), expected).outcome,
    "invalid",
  );
});

test("does not confirm a success without a valid payment timestamp", () => {
  assert.deepEqual(
    interpretPaystackVerification(response("success", { paid_at: null, transaction_date: null }), expected),
    { outcome: "invalid", reason: "missing_payment_timestamp" },
  );
});

test("rejects an unsuccessful API response even when data says success", () => {
  assert.deepEqual(
    interpretPaystackVerification({ ...response("success"), status: false }, expected),
    { outcome: "invalid", reason: "api_response_not_successful" },
  );
});
