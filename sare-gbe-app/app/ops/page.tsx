import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ClipboardList,
  CreditCard,
  Plane,
  ShieldCheck,
} from "lucide-react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";

type SupabaseClient = Awaited<ReturnType<typeof supabaseServer>>;

async function countStatus(supabase: SupabaseClient, status: string) {
  const { count, error } = await supabase.from("rfqs")
    .select("id", { count: "exact", head: true })
    .eq("status", status)
    .is("archived_at", null);

  if (error) {
    console.error("Operations count failed:", status, error.message);
    return null;
  }
  return count ?? 0;
}

async function countCargoAwaitingVerification(supabase: SupabaseClient) {
  const { count, error } = await supabase.from("rfqs")
    .select("id", { count: "exact", head: true })
    .eq("requires_weight_verification", true)
    .eq("cargo_verification_status", "awaiting_intake")
    .is("archived_at", null);

  if (error) {
    console.error("Cargo verification count failed:", error.message);
    return null;
  }
  return count ?? 0;
}

async function countStatuses(supabase: SupabaseClient, statuses: string[]) {
  const { count, error } = await supabase.from("rfqs")
    .select("id", { count: "exact", head: true })
    .in("status", statuses)
    .is("archived_at", null);

  if (error) {
    console.error("Operations count failed:", statuses, error.message);
    return null;
  }
  return count ?? 0;
}

async function OperationsContent() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please sign in.</p>;

  const { data: profile } = await supabase.from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  const [newRequests, quoted, booked, inTransit, awaitingVerification] = await Promise.all([
    countStatus(supabase, "RFQ_SUBMITTED"),
    countStatus(supabase, "QUOTED"),
    countStatus(supabase, "PAID_AND_BOOKED"),
    countStatuses(supabase, ["DEPARTED_ORIGIN", "ARRIVED_DESTINATION", "OUT_FOR_DELIVERY"]),
    countCargoAwaitingVerification(supabase),
  ]);

  const canPrice = profile?.role && ["pricing_desk", "admin"].includes(profile.role);
  const canFinance = profile?.role && ["finance", "admin"].includes(profile.role);
  const canDispatch = profile?.role && ["ops_agent", "admin"].includes(profile.role);
  const isAdmin = profile?.role === "admin";

  const metrics = [
    {
      label: "Legacy requests awaiting pricing",
      value: newRequests,
      detail: "Older requests created before automatic quotations",
      visible: Boolean(canPrice),
    },
    {
      label: "Quotes awaiting response",
      value: quoted,
      detail: "Quotations currently with customers",
      visible: Boolean(canPrice),
    },
    {
      label: "Paid and booked",
      value: booked,
      detail: "Shipments awaiting terminal intake",
      visible: Boolean(canDispatch),
    },
    {
      label: "Cargo awaiting verification",
      value: awaitingVerification,
      detail: "Paid estimated quotes awaiting airport measurements",
      visible: Boolean(canDispatch),
    },
    {
      label: "In transit or delivery",
      value: inTransit,
      detail: "Departed, arrived or out for delivery",
      visible: Boolean(canDispatch),
    },
  ];

  const workAreas = [
    canPrice && {
      href: "/ops/rfqs",
      title: "Legacy quotation requests",
      description: "Handle requests submitted before instant quotations were introduced.",
      icon: <ClipboardList size={20} aria-hidden="true" />,
    },
    canPrice && {
      href: "/ops/tariffs",
      title: "Tariff manager",
      description: "Manage air carriers, route rates, weight brackets and service charges.",
      icon: <ClipboardList size={20} aria-hidden="true" />,
    },
    canFinance && {
      href: "/ops/payments",
      title: "Bank transfers",
      description: "Review submitted receipts and confirm or reject transfers.",
      icon: <CreditCard size={20} aria-hidden="true" />,
    },
    canDispatch && {
      href: "/ops/verification",
      title: "Cargo verification",
      description: "Record physical package dimensions and weight before issuing the AWB.",
      icon: <Plane size={20} aria-hidden="true" />,
    },
    canDispatch && {
      href: "/ops/dispatch",
      title: "Dispatch",
      description: "Update shipment milestones, flight details and proof of delivery.",
      icon: <Plane size={20} aria-hidden="true" />,
    },
    isAdmin && {
      href: "/ops/audit",
      title: "Audit logs",
      description: "Review recorded actions across customer requests and staff operations.",
      icon: <ShieldCheck size={20} aria-hidden="true" />,
    },
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <div className="mx-auto max-w-6xl space-y-9">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">Operations overview</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            A current view of customer requests, payments and shipment movement.
          </p>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold capitalize text-slate-600">
          {profile?.role?.replaceAll("_", " ") ?? "staff"}
        </span>
      </header>

      <section aria-labelledby="operations-snapshot-heading" className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="operations-snapshot-heading" className="text-base font-semibold text-slate-950">
              Operational snapshot
            </h2>
            <p className="mt-1 text-sm text-slate-500">Live counts from the active shipment queue.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.filter((metric) => metric.visible).map((metric) => (
            <div key={metric.label} className="min-h-32 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-600">{metric.label}</p>
              <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-950">
                {metric.value ?? "—"}
              </p>
              <p className="mt-2 text-xs leading-5 text-slate-500">{metric.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="work-areas-heading" className="space-y-3">
        <div>
          <h2 id="work-areas-heading" className="text-base font-semibold text-slate-950">
            Work areas
          </h2>
          <p className="mt-1 text-sm text-slate-500">Open the tools available to your staff role.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {workAreas.map((area) => (
            <Link
              key={area.href}
              href={area.href}
              className="group flex min-h-44 flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
                  {area.icon}
                </span>
                <ArrowUpRight
                  size={18}
                  aria-hidden="true"
                  className="text-slate-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-amber-700"
                />
              </div>
              <h3 className="mt-5 font-semibold text-slate-950">{area.title}</h3>
              <p className="mt-2 text-sm leading-5 text-slate-600">{area.description}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function OperationsHome() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading operations overview...</p>}>
      <OperationsContent />
    </Suspense>
  );
}
