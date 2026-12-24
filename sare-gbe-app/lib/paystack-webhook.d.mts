export type PaystackSignatureResult =
  | { valid: true; method: "paystack-signature" | "x-paystack-signature" }
  | {
      valid: false;
      reason: "missing_webhook_secret" | "missing_api_secret" | "invalid_signature" | "invalid_timestamp" | "stale_timestamp";
      method: "paystack-signature" | "x-paystack-signature";
    };

export function verifyPaystackWebhookSignature(
  rawBody: string,
  headers: Pick<Headers, "get">,
  options?: {
    webhookSecret?: string;
    apiSecret?: string;
    nowSeconds?: number;
  },
): PaystackSignatureResult;
