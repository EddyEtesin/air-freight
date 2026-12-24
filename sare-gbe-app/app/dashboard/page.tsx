import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";
import { acceptQuote } from "./actions";
import Countdown from "./Countdown";
import PaymentStatusRefresh from "./PaymentStatusRefresh";
import { verifyPaystackPayment } from "./pay/[id]/actions";

type Params = Promise<{ message?: string }>;
type Quote = { id: string; breakdown: Record<string, number>; total_kobo: number; valid_until: string; created_at: string };
type ShipmentRequest = {
  id: string;
  origin: string;
  destination: string;
  status: string;
  created_at: string;
  quotes: Quote[];
  shipments: { awb: string; flight_number: string | null; recipient_name: string | null } | null;
  shipment_milestones: { status: string; created_at: string }[];
  payments: { method: string; status: string; created_at: string; gateway_reference: string | null }[];
};

const naira = (amount: number) => "₦" + amount.toLocaleString("en-NG", { maximumFractionDigits: 2 });
const statusLabel = (status: string) => status.replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());

async function List({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please log in to view your shipments.</p>;

  const { data, error } = await supabase.from("rfqs")
    .select("*, quotes(*), shipments(awb, flight_number, recipient_name), shipment_milestones(status, created_at), payments(method, status, created_at, gateway_reference)")
    .eq("shipper_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Customer dashboard query failed:", error.message);
    return <p role="alert">We could not load your shipments. Please refresh the page.</p>;
  }

  const requests = (data ?? []) as unknown as ShipmentRequest[];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold">My shipments</h1><p className="text-sm text-slate-600">Your requests, quotations, payments and shipment progress.</p></div>
        <div className="flex gap-3 text-sm"><Link href="/dashboard/profile" className="underline">Profile</Link><Link href="/quote" className="underline">New request</Link></div>
      </div>
      {message && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm">{message}</p>}
      {!requests.length && <div className="rounded-lg border bg-white p-6"><p>You have not submitted a freight request yet.</p><Link href="/quote" className="mt-3 inline-block font-semibold underline">Request a quotation</Link></div>}
      {requests.map((request) => {
        const quotes = [...(request.quotes ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
        const quote = quotes[0];
        const milestones = [...(request.shipment_milestones ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
        const latestPayment = [...(request.payments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        const pendingPaystack = request.status === "QUOTE_ACCEPTED"
          && latestPayment?.method === "paystack"
          && latestPayment.status === "pending";

        return (
          <article key={request.id} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-lg font-bold">{request.origin} to {request.destination}</h2><p className="font-mono text-xs text-slate-500">SG-RFQ-{request.id.slice(0, 8).toUpperCase()}</p></div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{statusLabel(request.status)}</span>
            </div>
            {quote && (
              <div className="space-y-2 border-t pt-3">
                <h3 className="font-semibold">Latest quotation</h3>
                {Object.entries(quote.breakdown).filter(([, value]) => Number(value) > 0).map(([label, value]) => (
                  <p key={label} className="flex justify-between gap-4 text-sm"><span>{label}</span><span>{naira(Number(value))}</span></p>
                ))}
                <p className="flex justify-between border-t pt-2 font-bold"><span>Total</span><span>{naira(quote.total_kobo / 100)}</span></p>
                {request.status === "QUOTED" && <><Countdown until={quote.valid_until} /><form action={acceptQuote}><input type="hidden" name="id" value={request.id} /><button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Accept quotation</button></form></>}
                {pendingPaystack && (
                  <div role="status" className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-4">
                    <p className="font-semibold text-amber-950">Payment verification in progress</p>
                    <p className="text-sm text-amber-900">Ask Paystack for the latest status of this transaction before trying to pay again. Pending payments remain protected against duplicate charges.</p>
                    {latestPayment?.gateway_reference && (
                      <form action={verifyPaystackPayment}>
                        <input type="hidden" name="reference" value={latestPayment.gateway_reference} />
                        <button className="w-full rounded-md border border-amber-300 bg-white p-3 text-sm font-semibold text-amber-950 hover:bg-amber-100">
                          Check payment status with Paystack
                        </button>
                      </form>
                    )}
                    <PaymentStatusRefresh active />
                  </div>
                )}
                {request.status === "QUOTE_ACCEPTED" && !pendingPaystack && <Link href={`/dashboard/pay/${request.id}`} className="block rounded-md bg-amber-500 p-3 text-center font-semibold">Choose payment method</Link>}
              </div>
            )}
            {latestPayment && !pendingPaystack && <p className="text-sm text-slate-600">Latest payment: {latestPayment.method.replaceAll("_", " ")} ({latestPayment.status}).</p>}
            {request.shipments && (
              <div className="space-y-1 rounded-md bg-slate-50 p-3">
                <p className="font-semibold">Airway bill: <span className="font-mono">{request.shipments.awb}</span></p>
                {request.shipments.flight_number && <p className="text-sm">Flight: {request.shipments.flight_number}</p>}
              </div>
            )}
            {milestones.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <h3 className="font-semibold">Shipment tracking</h3>
                <ol className="space-y-2">
                  {milestones.map((milestone) => (
                    <li key={milestone.status + milestone.created_at} className="flex gap-3 text-sm">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                      <span><strong>{statusLabel(milestone.status)}</strong><span className="block text-xs text-slate-500">{new Date(milestone.created_at).toLocaleString("en-NG")}</span></span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading shipments...</p>}><List searchParams={searchParams} /></Suspense>;
}
