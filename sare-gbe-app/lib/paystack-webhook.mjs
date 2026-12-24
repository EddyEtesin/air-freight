import crypto from "node:crypto";

const SIGNATURE_HEX = /^[a-f0-9]{128}$/i;
const KEY_ID = /^whk_[a-zA-Z0-9]+$/;
const TIMESTAMP_TOLERANCE_SECONDS = 300;

function matchesHexSignature(expectedHex, suppliedHex) {
  if (!SIGNATURE_HEX.test(suppliedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const supplied = Buffer.from(suppliedHex, "hex");
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

/**
 * Verify Paystack's current timestamped signature, or its deprecated
 * X-Paystack-Signature while an integration is migrating to a signing secret.
 *
 * A present but invalid Paystack-Signature is never allowed to fall back to
 * the legacy header. That prevents a bad new signature from being ignored.
 */
export function verifyPaystackWebhookSignature(rawBody, headers, options = {}) {
  const {
    webhookSecret,
    apiSecret,
    nowSeconds = Math.floor(Date.now() / 1000),
  } = options;

  const currentSignature = headers.get("paystack-signature");

  if (currentSignature !== null) {
    if (!webhookSecret) {
      return { valid: false, reason: "missing_webhook_secret", method: "paystack-signature" };
    }

    const fields = currentSignature.split(",").map((field) => field.trim());
    const timestampFields = fields.filter((field) => field.startsWith("t="));
    if (timestampFields.length !== 1) {
      return { valid: false, reason: "invalid_timestamp", method: "paystack-signature" };
    }

    const timestampText = timestampFields[0].slice(2);
    if (!/^\d+$/.test(timestampText)) {
      return { valid: false, reason: "invalid_timestamp", method: "paystack-signature" };
    }

    const timestamp = Number(timestampText);
    if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > TIMESTAMP_TOLERANCE_SECONDS) {
      return { valid: false, reason: "stale_timestamp", method: "paystack-signature" };
    }

    const signatures = fields
      .filter((field) => field.startsWith("v1="))
      .map((field) => field.slice(3));

    if (!signatures.length) {
      return { valid: false, reason: "invalid_signature", method: "paystack-signature" };
    }

    const expected = crypto
      .createHmac("sha512", webhookSecret)
      .update(String(timestamp) + "." + rawBody, "utf8")
      .digest("hex");

    const valid = signatures.some((entry) => {
      const separator = entry.indexOf(":");
      if (separator < 1) return false;

      const keyId = entry.slice(0, separator);
      const signature = entry.slice(separator + 1);
      if (!KEY_ID.test(keyId)) return false;

      return matchesHexSignature(expected, signature);
    });

    return valid
      ? { valid: true, method: "paystack-signature" }
      : { valid: false, reason: "invalid_signature", method: "paystack-signature" };
  }

  const legacySignature = headers.get("x-paystack-signature") ?? "";
  if (!apiSecret) {
    return { valid: false, reason: "missing_api_secret", method: "x-paystack-signature" };
  }

  const expected = crypto.createHmac("sha512", apiSecret).update(rawBody, "utf8").digest("hex");
  return matchesHexSignature(expected, legacySignature)
    ? { valid: true, method: "x-paystack-signature" }
    : { valid: false, reason: "invalid_signature", method: "x-paystack-signature" };
}
