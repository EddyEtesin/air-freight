import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";

type StaffRole = "pricing_desk" | "ops_agent" | "finance" | "admin";

const sections = [
  { href: "/ops", label: "Overview", roles: ["pricing_desk", "ops_agent", "finance", "admin"] },
  { href: "/ops/rfqs", label: "Legacy requests", roles: ["pricing_desk", "admin"] },
  { href: "/ops/tariffs", label: "Tariff manager", roles: ["pricing_desk", "admin"] },
  { href: "/ops/payments", label: "Bank transfers", roles: ["finance", "admin"] },
  { href: "/ops/verification", label: "Cargo verification", roles: ["ops_agent", "admin"] },
  { href: "/ops/dispatch", label: "Dispatch", roles: ["ops_agent", "admin"] },
  { href: "/ops/audit", label: "Audit logs", roles: ["admin"] },
] satisfies { href: string; label: string; roles: StaffRole[] }[];

async function OperationsNavigation() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).single()
    : { data: null };

  const role = profile?.role as StaffRole | undefined;
  const roleLabel = role?.replaceAll("_", " ") ?? "staff";

  return (
    <div className="mb-6 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Staff workspace</p>
          <p className="mt-1 text-sm text-slate-600">Internal tools for pricing, finance and shipment operations.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">
          {roleLabel}
        </span>
      </div>
      <nav aria-label="Staff workspace navigation" className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {sections.filter((section) => role && section.roles.includes(role)).map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className="rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-slate-950"
          >
            {section.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function NavigationFallback() {
  return <div className="mb-6 h-24 animate-pulse rounded-xl border border-slate-200 bg-white" aria-hidden="true" />;
}

export default function OperationsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl">
      <Suspense fallback={<NavigationFallback />}>
        <OperationsNavigation />
      </Suspense>
      {children}
    </div>
  );
}
