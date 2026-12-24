import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";
import { acceptQuote } from "./actions";
import Countdown from "./Countdown";

type Params = Promise<{ message?: string }>;
type Quote = { breakdown: Record<string, number>; total_kobo: number; valid_until: string; created_at: string };
const naira = (n: number) => "₦" + n.toLocaleString("en-NG", { maximumFractionDigits: 2 });

async function List({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  const { data } = await supabase.from("rfqs").select("*, quotes(*), shipments(awb)")
    .eq("shipper_id", user!.id).order("created_at", { ascending: false });

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">My shipments</h1>
      {message && <p role="status">{message}</p>}
      {!data?.length && <p>No requests yet.</p>}
      {data?.map((r) => {
        const quote = (r.quotes as Quote[]).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        return (
          <form key={r.id} action={acceptQuote} className="p-4 space-y-2">
            <p className="text-lg font-bold">{r.origin} to {r.destination}</p>
            <p className="font-mono text-sm">SG-RFQ-{r.id.slice(0, 8).toUpperCase()}</p>
            <p className="text-sm font-semibold">{r.status === "RFQ_SUBMITTED" ? "Awaiting quote" : r.status.replaceAll("_", " ").toLowerCase()}</p>
            {r.shipments && <p className="font-mono font-bold">AWB: {r.shipments.awb}</p>}
            {quote && Object.entries(quote.breakdown).filter(([, v]) => v > 0).map(([label, v]) => (
              <p key={label} className="flex justify-between text-sm"><span>{label}</span><span>{naira(v)}</span></p>
            ))}
            {quote && <p className="flex justify-between font-bold border-t pt-2"><span>Total</span><span>{naira(quote.total_kobo / 100)}</span></p>}
            {r.status === "QUOTED" && quote && (
              <>
                <Countdown until={quote.valid_until} />
                <p className="text-sm">Payment is required before your cargo is put on a flight.</p>
                <input type="hidden" name="id" value={r.id} />
                <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Accept quote</button>
              </>
            )}
            {r.status === "QUOTE_ACCEPTED" && (
              <Link href={`/dashboard/pay/${r.id}`} className="block text-center rounded-md bg-amber-500 p-3 font-semibold">Pay now</Link>
            )}
          </form>
        );
      })}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading...</p>}><List searchParams={searchParams} /></Suspense>;
}