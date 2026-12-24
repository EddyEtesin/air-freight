import { Suspense } from "react";
import { startPayment } from "./actions";

async function Pay({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <form action={startPayment} className="max-w-md mx-auto p-4 space-y-3">
      <h1 className="text-2xl font-bold">Pay for your shipment</h1>
      <p className="text-sm">You will be taken to Paystack to pay by card, transfer or USSD.</p>
      <input type="hidden" name="id" value={id} />
      <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Continue to payment</button>
    </form>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense><Pay params={params} /></Suspense>;
}