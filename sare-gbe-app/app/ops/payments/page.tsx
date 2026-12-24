import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";
import { review } from "./actions";

type Params = Promise<{ message?: string }>;

async function Queue({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("payments").select("*").eq("status", "pending").order("created_at");

  const rows = await Promise.all((data ?? []).map(async (p) => ({
    ...p,
    url: (await supabaseAdmin().storage.from("receipts").createSignedUrl(p.receipt_path, 300)).data?.signedUrl,
  })));

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Payments to verify</h1>
      {message && <p role="status">{message}</p>}
      {!rows.length && <p>No payments waiting.</p>}
      {rows.map((p) => (
        <form key={p.id} action={review} className="p-4 space-y-2">
          <p className="font-mono">SG-RFQ-{p.rfq_id.slice(0, 8).toUpperCase()}</p>
          <p className="text-xl font-bold">₦{(p.amount_kobo / 100).toLocaleString("en-NG")}</p>
          {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="underline">View receipt</a>}
          <input type="hidden" name="id" value={p.id} />
          <button name="decision" value="confirm" className="w-full rounded-md bg-amber-500 p-3 font-semibold">Confirm payment and issue AWB</button>
          <button name="decision" value="reject" className="w-full rounded-md border p-3">Reject receipt</button>
        </form>
      ))}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading...</p>}><Queue searchParams={searchParams} /></Suspense>;
}