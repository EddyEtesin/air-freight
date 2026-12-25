import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { isStaffRole } from "@/lib/staff-auth-core.mjs";
import StaffMfaPanel from "./StaffMfaPanel";

type Params = Promise<{ message?: string }>;

async function StaffMfaContent({ searchParams }: { searchParams: Params }) {
  await connection();

  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/staff/sign-in");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!isStaffRole(profile?.role)) {
    await supabase.auth.signOut();
    redirect("/staff/sign-in?message=This account is not authorised for staff access");
  }

  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel === "aal2") redirect("/ops");

  const { data: factors, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    return <main className="mx-auto max-w-lg px-4 py-12"><p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-950">We could not load your authenticator details. Refresh the page or contact an administrator.</p></main>;
  }

  const verifiedFactor = factors?.totp?.find((factor) => factor.status === "verified");
  const { message } = await searchParams;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-2xl items-center justify-center px-4 py-12">
      <StaffMfaPanel
        factorId={verifiedFactor?.id ?? null}
        email={user.email ?? "staff account"}
        message={message ?? null}
      />
    </main>
  );
}

export default function StaffMfaPage({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-lg px-4 py-12"><div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" /></main>}>
      <StaffMfaContent searchParams={searchParams} />
    </Suspense>
  );
}
