import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import ShipmentCard from "./ShipmentCard";
import { supabaseServer } from "@/lib/supabase";

type Params = Promise<{ message?: string }>;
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
  requires_weight_verification: boolean;
  cargo_verification_status: string | null;
  weight_adjustments: {
    id: string;
    status: string;
    adjustment_kobo: number;
    refund_amount_kobo: number;
    refund_status: string;
    estimated_total_kobo: number;
    actual_total_kobo: number;
    verified_chargeable_kg: number;
  } | {
    id: string;
    status: string;
    adjustment_kobo: number;
    refund_amount_kobo: number;
    refund_status: string;
    estimated_total_kobo: number;
    actual_total_kobo: number;
    verified_chargeable_kg: number;
  }[] | null;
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

async function List({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please log in to view your shipments.</p>;

  const { data, error } = await supabase.from("rfqs")
    .select("*, quotes(*), shipments(awb, flight_number, recipient_name), shipment_milestones(status, created_at), payments(method, status, created_at, gateway_reference, payment_purpose), weight_adjustments(id,status,adjustment_kobo,refund_amount_kobo,refund_status,estimated_total_kobo,actual_total_kobo,verified_chargeable_kg)")
    .eq("shipper_id", user.id)
    .is("archived_at", null)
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
      {requests.map((request) => (
        <ShipmentCard key={request.id} request={request} />
      ))}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading shipments...</p>}><List searchParams={searchParams} /></Suspense>;
}
