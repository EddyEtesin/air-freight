"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { acceptQuote, archiveRequest } from "./actions";
import Countdown from "./Countdown";
import PaymentStatusRefresh from "./PaymentStatusRefresh";
import { verifyPaystackPayment } from "./pay/[id]/actions";

type Quote = {
  id: string;
  breakdown: Record<string, number>;
  total_kobo: number;
  valid_until: string;
  created_at: string;
};

type ShipmentRequest = {
  id: string;
  origin: string;
  destination: string;
  status: string;
  created_at: string;
  quotes: Quote[];
  shipments: {
    awb: string;
    flight_number: string | null;
    recipient_name: string | null;
  } | null;
  shipment_milestones: { status: string; created_at: string }[];
  payments: {
    method: string;
    status: string;
    created_at: string;
    gateway_reference: string | null;
  }[];
};

const naira = (amount: number) =>
  "₦" + amount.toLocaleString("en-NG", { maximumFractionDigits: 2 });

const statusLabel = (status: string) =>
  status.replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());

export default function ShipmentCard({ request }: { request: ShipmentRequest }) {
  const [expanded, setExpanded] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const quotes = [...(request.quotes ?? [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const quote = quotes[0];
  const milestones = [...(request.shipment_milestones ?? [])].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const latestPayment = [...(request.payments ?? [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  )[0];

  const pendingPaystack =
    request.status === "QUOTE_ACCEPTED"
    && latestPayment?.method === "paystack"
    && latestPayment.status === "pending";

  const failedPaystack =
    latestPayment?.method === "paystack" && latestPayment.status === "rejected";

  const hasUnresolvedPayment = (request.payments ?? []).some(
    (payment) => payment.status === "pending" || payment.status === "confirmed",
  );
  const canArchive =
    ["RFQ_SUBMITTED", "QUOTED", "QUOTE_ACCEPTED", "DECLINED"].includes(request.status)
    && !hasUnresolvedPayment
    && !request.shipments;

  const detailsId = `shipment-details-${request.id}`;

  return (
    <article className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-snug">
              {request.origin} <span className="text-slate-400">to</span> {request.destination}
            </h2>
            <p className="mt-1 font-mono text-xs text-slate-500">
              SG-RFQ-{request.id.slice(0, 8).toUpperCase()}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {statusLabel(request.status)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-100 pt-3">
          <div className="space-y-1">
            {quote ? (
              <>
                <p className="text-xs text-slate-500">Latest quotation</p>
                <p className="font-semibold tabular-nums">{naira(quote.total_kobo / 100)}</p>
              </>
            ) : (
              <p className="text-sm text-slate-500">Awaiting quotation</p>
            )}
            {request.shipments?.awb && (
              <p className="text-xs text-slate-500">
                AWB <span className="font-mono text-slate-700">{request.shipments.awb}</span>
              </p>
            )}
            {pendingPaystack && (
              <p className="text-xs font-medium text-amber-800">Payment verification pending</p>
            )}
            {failedPaystack && (
              <p className="text-xs font-medium text-red-700">Last payment failed. Retry is available.</p>
            )}
          </div>

          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((current) => !current)}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            {expanded ? "Hide details" : "View details"}
            {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>
        </div>

        {pendingPaystack && <PaymentStatusRefresh active />}
      </div>

      {expanded && (
        <div id={detailsId} className="space-y-4 border-t border-slate-200 bg-slate-50/60 p-4 sm:p-5">
          {quote && (
            <section className="space-y-2">
              <h3 className="font-semibold text-slate-900">Latest quotation</h3>
              {Object.entries(quote.breakdown)
                .filter(([, value]) => Number(value) > 0)
                .map(([label, value]) => (
                  <p key={label} className="flex justify-between gap-4 text-sm text-slate-700">
                    <span>{label}</span>
                    <span className="tabular-nums">{naira(Number(value))}</span>
                  </p>
                ))}
              <p className="flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900">
                <span>Total</span>
                <span className="tabular-nums">{naira(quote.total_kobo / 100)}</span>
              </p>

              {request.status === "QUOTED" && (
                <div className="space-y-3 pt-1">
                  <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
                    This is an estimate based on the cargo details entered. The final charge will be checked against the physical weight and dimensions at the airport. Any balance will be collected, and any overpayment will be refunded.
                  </p>
                  <Countdown until={quote.valid_until} />
                  <form action={acceptQuote}>
                    <input type="hidden" name="id" value={request.id} />
                    <button className="w-full rounded-md bg-amber-500 p-3 font-semibold text-slate-950 transition hover:bg-amber-400">
                      Accept quotation
                    </button>
                  </form>
                </div>
              )}
            </section>
          )}

          {pendingPaystack && (
            <section role="status" className="space-y-3 rounded-md border border-amber-200 bg-amber-50 p-4">
              <div>
                <h3 className="font-semibold text-amber-950">Payment verification in progress</h3>
                <p className="mt-1 text-sm text-amber-900">
                  Ask Paystack for the latest status before trying to pay again. Pending payments remain protected against duplicate charges.
                </p>
              </div>
              {latestPayment?.gateway_reference && (
                <form action={verifyPaystackPayment}>
                  <input type="hidden" name="reference" value={latestPayment.gateway_reference} />
                  <button className="w-full rounded-md border border-amber-300 bg-white p-3 text-sm font-semibold text-amber-950 hover:bg-amber-100">
                    Check payment status with Paystack
                  </button>
                </form>
              )}
            </section>
          )}

          {request.status === "QUOTE_ACCEPTED" && !pendingPaystack && (
            <Link
              href={`/dashboard/pay/${request.id}`}
              className="block rounded-md bg-amber-500 p-3 text-center font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              {failedPaystack ? "Retry payment" : "Choose payment method"}
            </Link>
          )}

          {latestPayment && (
            <p className="text-sm text-slate-600">
              Latest payment: {latestPayment.method.replaceAll("_", " ")} ({latestPayment.status}).
            </p>
          )}

          {request.shipments && (
            <section className="space-y-1 rounded-md bg-white p-3">
              <h3 className="font-semibold text-slate-900">Shipment details</h3>
              <p className="text-sm">
                Airway bill: <span className="font-mono">{request.shipments.awb}</span>
              </p>
              {request.shipments.flight_number && (
                <p className="text-sm">Flight: {request.shipments.flight_number}</p>
              )}
              {request.shipments.recipient_name && (
                <p className="text-sm">Received by: {request.shipments.recipient_name}</p>
              )}
            </section>
          )}

          {milestones.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-semibold text-slate-900">Shipment tracking</h3>
              <ol className="space-y-3">
                {milestones.map((milestone) => (
                  <li key={milestone.status + milestone.created_at} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                    <span>
                      <strong>{statusLabel(milestone.status)}</strong>
                      <span className="block text-xs text-slate-500">
                        {new Date(milestone.created_at).toLocaleString("en-NG")}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {canArchive && (
            <section className="space-y-2 border-t border-slate-200 pt-4">
              {!confirmArchive ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    No payment is awaiting verification and this request has not been booked.
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmArchive(true)}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-white"
                  >
                    Remove from my list
                  </button>
                </div>
              ) : (
                <div className="space-y-3 rounded-md border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm text-amber-950">
                    Remove this request from your active list? Its payment and audit history will be retained, and it will no longer appear in the pricing queue.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <form action={archiveRequest}>
                      <input type="hidden" name="id" value={request.id} />
                      <button className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">
                        Confirm removal
                      </button>
                    </form>
                    <button
                      type="button"
                      onClick={() => setConfirmArchive(false)}
                      className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Keep request
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          <div className="flex justify-end border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="text-sm font-semibold text-slate-600 underline underline-offset-4 hover:text-slate-900"
            >
              Collapse details
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
