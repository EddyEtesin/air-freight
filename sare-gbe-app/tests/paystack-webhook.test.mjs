import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verifyPaystackWebhookSignature } from "../lib/paystack-webhook.mjs";

const rawBody = JSON.stringify({
  event: "charge.success",
  data: { reference: "SG-test-reference", amount: 8213000, currency: "NGN" },
});
const webhookSecret = "whsec_test_signing_secret";
const apiSecret = "sk_test_api_secret";
const nowSeconds = 1_800_000_000;

function currentSignature(body = rawBody, timestamp = nowSeconds, secret = webhookSecret) {
  const digest = crypto
    .createHmac("sha512", secret)
    .update(String(timestamp) + "." + body, "utf8")
    .digest("hex");
  return `t=${timestamp},v1=whk_testkey:${digest}`;
}

function legacySignature(body = rawBody, secret = apiSecret) {
  return crypto.createHmac("sha512", secret).update(body, "utf8").digest("hex");
}

test("accepts the current timestamped Paystack-Signature", () => {
  const result = verifyPaystackWebhookSignature(rawBody, new Headers({
    "paystack-signature": currentSignature(),
  }), { webhookSecret, apiSecret, nowSeconds });

  assert.deepEqual(result, { valid: true, method: "paystack-signature" });
});

test("accepts any valid v1 signature during signing-secret rotation", () => {
  const oldDigest = crypto.createHmac("sha512", "old-secret")
    .update(String(nowSeconds) + "." + rawBody, "utf8").digest("hex");
  const newDigest = crypto.createHmac("sha512", webhookSecret)
    .update(String(nowSeconds) + "." + rawBody, "utf8").digest("hex");
  const header = `t=${nowSeconds},v1=whk_old:${oldDigest},v1=whk_new:${newDigest}`;

  const result = verifyPaystackWebhookSignature(rawBody, new Headers({
    "paystack-signature": header,
  }), { webhookSecret, apiSecret, nowSeconds });

  assert.equal(result.valid, true);
});

test("rejects a changed request body", () => {
  const result = verifyPaystackWebhookSignature(rawBody + " ", new Headers({
    "paystack-signature": currentSignature(),
  }), { webhookSecret, apiSecret, nowSeconds });

  assert.equal(result.valid, false);
  assert.equal(result.reason, "invalid_signature");
});

test("rejects signatures outside the five-minute timestamp window", () => {
  const result = verifyPaystackWebhookSignature(rawBody, new Headers({
    "paystack-signature": currentSignature(rawBody, nowSeconds - 301),
  }), { webhookSecret, apiSecret, nowSeconds });

  assert.equal(result.valid, false);
  assert.equal(result.reason, "stale_timestamp");
});

test("accepts the legacy signature while the signing-secret header is absent", () => {
  const result = verifyPaystackWebhookSignature(rawBody, new Headers({
    "x-paystack-signature": legacySignature(),
  }), { apiSecret, nowSeconds });

  assert.deepEqual(result, { valid: true, method: "x-paystack-signature" });
});

test("does not fall back to the legacy signature when the new header is present but invalid", () => {
  const result = verifyPaystackWebhookSignature(rawBody, new Headers({
    "paystack-signature": "t=" + nowSeconds + ",v1=whk_bad:" + "a".repeat(128),
    "x-paystack-signature": legacySignature(),
  }), { webhookSecret, apiSecret, nowSeconds });

  assert.equal(result.valid, false);
  assert.equal(result.reason, "invalid_signature");
});

test("fails closed when Paystack-Signature is present but the signing secret is missing", () => {
  const result = verifyPaystackWebhookSignature(rawBody, new Headers({
    "paystack-signature": currentSignature(),
    "x-paystack-signature": legacySignature(),
  }), { apiSecret, nowSeconds });

  assert.equal(result.valid, false);
  assert.equal(result.reason, "missing_webhook_secret");
});
