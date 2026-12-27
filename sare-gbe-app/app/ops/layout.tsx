import { Suspense } from "react";
import { io } from "next/cache";
import StaffWorkspaceShell from "@/components/StaffWorkspaceShell";
import OpsRealtimeSync from "@/components/OpsRealtimeSync";
import { supabaseServer } from "@/lib/supabase";

async function OperationsWorkspace({children}:{children:React.ReactNode}) {
  await io();
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  const { data: profile } = user
    ? await db.from("profiles").select("role,full_name,email").eq("id", user.id).single()
    : { data: null };
  const role = profile?.role ?? "ops_agent";

  return (
    <StaffWorkspaceShell
      role={role}
      fullName={profile?.full_name ?? user?.user_metadata?.full_name ?? null}
      email={profile?.email ?? user?.email ?? null}
    >
      <OpsRealtimeSync />
      {children}
    </StaffWorkspaceShell>
  );
}

export default function OperationsLayout({children}:{children:React.ReactNode}) {
  return (
    <Suspense fallback={<StaffWorkspaceShell><div className="py-12 text-center text-sm text-slate-400">Loading workspace...</div></StaffWorkspaceShell>}>
      <OperationsWorkspace>{children}</OperationsWorkspace>
    </Suspense>
  );
}
