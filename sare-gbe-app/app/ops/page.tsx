import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";

async function countStatus(supabase: Awaited<ReturnType<typeof supabaseServer>>, status: string) {
  const { count, error } = await supabase.from("rfqs")
    .select("id", { count: "exact", head: true })
    .eq("status", status)
    .is("archived_at", null);
  if (error) return null;
  return count ?? 0;
}

async function OperationsContent() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please sign in.</p>;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();

  const [newRequests, quoted, booked, inTransit] = await Promise.all([
    countStatus(supabase, "RFQ_SUBMITTED"),
    countStatus(supabase, "QUOTED"),
    countStatus(supabase, "PAID_AND_BOOKED"),
    countStatus(supabase, "DEPARTED_ORIGIN"),
  ]);

  const canPrice = profile?.role && ["pricing_desk", "admin"].includes(profile.role);
  const canFinance = profile?.role && ["finance", "admin"].includes(profile.role);
  const canDispatch = profile?.role && ["ops_agent", "admin"].includes(profile.role);
  const cards = [
    { label: "Requests awaiting pricing", value: newRequests, href: "/ops/rfqs", allowed: canPrice },
    { label: "Quotes awaiting customer action", value: quoted, href: "/ops/rfqs", allowed: canPrice },
    { label: "Recently booked shipments", value: booked, href: "/ops/dispatch", allowed: canDispatch },
    { label: "Departed shipments", value: inTransit, href: "/ops/dispatch", allowed: canDispatch },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div><p className="text-sm font-semibold uppercase tracking-widest text-amber-700">Staff workspace</p><h1 className="mt-1 text-3xl font-bold">Operations overview</h1><p className="mt-2 text-sm text-slate-600">Signed in as {profile?.role?.replaceAll("_", " ") ?? "staff"}.</p></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => card.allowed ? <Link key={card.label} href={card.href} className="rounded-lg border border-slate-200 bg-white p-5 hover:border-amber-400"><p className="text-sm text-slate-600">{card.label}</p><p className="mt-3 text-3xl font-bold">{card.value ?? "—"}</p></Link> : <div key={card.label} className="rounded-lg border border-slate-200 bg-slate-50 p-5"><p className="text-sm text-slate-600">{card.label}</p><p className="mt-3 text-3xl font-bold">{card.value ?? "—"}</p></div>)}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {canPrice && <Link href="/ops/rfqs" className="rounded-lg bg-slate-950 p-5 font-semibold text-white">Open pricing desk →</Link>}
        {canFinance && <Link href="/ops/payments" className="rounded-lg bg-slate-950 p-5 font-semibold text-white">Review bank transfers →</Link>}
        {canDispatch && <Link href="/ops/dispatch" className="rounded-lg bg-slate-950 p-5 font-semibold text-white">Manage dispatch →</Link>}
        {profile?.role === "admin" && <Link href="/ops/audit" className="rounded-lg border border-slate-300 bg-white p-5 font-semibold">Review audit logs →</Link>}
      </div>
    </div>
  );
}

export default function OperationsHome() {
  return <Suspense fallback={<p>Loading operations overview...</p>}><OperationsContent /></Suspense>;
}
