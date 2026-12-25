export function interpretPaystackVerification(payload, expected) {
  if (!payload || typeof payload !== "object" || payload.status !== true) {
    return { outcome: "invalid", reason: "api_response_not_successful" };
  }

  const data = payload.data;
  if (!data || typeof data !== "object") {
    return { outcome: "invalid", reason: "missing_transaction_data" };
  }

  if (
    data.reference !== expected.reference
    || data.amount !== expected.amountKobo
    || data.currency !== "NGN"
  ) {
    return { outcome: "invalid", reason: "transaction_details_mismatch" };
  }

  if (data.status === "success") {
    const paidAtValue = data.paid_at ?? data.transaction_date;
    const paidAt = typeof paidAtValue === "string" ? new Date(paidAtValue) : null;

    if (!paidAt || Number.isNaN(paidAt.getTime())) {
      return { outcome: "invalid", reason: "missing_payment_timestamp" };
    }

    return {
      outcome: "success",
      amount: data.amount,
      paidAt: paidAt.toISOString(),
    };
  }

  if (data.status === "failed" || data.status === "abandoned") {
    return {
      outcome: "failed",
      status: data.status,
      gatewayResponse: typeof data.gateway_response === "string" ? data.gateway_response : null,
    };
  }

  if (["pending", "ongoing", "processing", "queued"].includes(data.status)) {
    return { outcome: "pending", status: data.status };
  }

  if (data.status === "reversed") {
    return { outcome: "review", status: data.status };
  }

  return {
    outcome: "unknown",
    status: typeof data.status === "string" ? data.status : "unknown",
  };
}
