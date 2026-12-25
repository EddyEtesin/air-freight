type PaystackVerificationExpectation = {
  reference: string;
  amountKobo: number;
};

type PaystackVerificationResult =
  | { outcome: "invalid"; reason: string }
  | { outcome: "success"; amount: number; paidAt: string }
  | { outcome: "failed"; status: "failed" | "abandoned"; gatewayResponse: string | null }
  | { outcome: "pending"; status: "pending" | "ongoing" | "processing" | "queued" }
  | { outcome: "review"; status: "reversed" }
  | { outcome: "unknown"; status: string };

export function interpretPaystackVerification(
  payload: unknown,
  expected: PaystackVerificationExpectation,
): PaystackVerificationResult;
