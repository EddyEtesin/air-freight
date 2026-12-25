import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import OperationsTabs from "@/components/ops/OperationsTabs";
import OperationsToast from "@/components/ops/OperationsToast";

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
  const visibleSections = sections.filter((section) => role && section.roles.includes(role));

  return (
    <div className="mb-7 border-b border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-700">Sáré-gbé internal workspace</p>
          <p className="mt-1 text-sm text-slate-500">Air-freight operations and tariff management</p>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold capitalize text-slate-600">
          {role?.replaceAll("_", " ") ?? "staff"}
        </span>
      </div>
      <OperationsTabs sections={visibleSections} />
      <Suspense fallback={null}>
        <OperationsToast />
      </Suspense>
    </div>
  );
}

function NavigationFallback() {
  return <div className="mb-7 h-20 animate-pulse border-b border-slate-200 bg-white" aria-hidden="true" />;
}

export default function OperationsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[1600px]">
      <Suspense fallback={<NavigationFallback />}>
        <OperationsNavigation />
      </Suspense>
      {children}
    </div>
  );
}
