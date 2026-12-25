import "server-only";

import { supabaseServer } from "@/lib/supabase";

export const STAFF_ROLES = [
  "pricing_desk",
  "ops_agent",
  "finance",
  "admin",
] as const;

export type StaffRole = typeof STAFF_ROLES[number];

export function isStaffRole(role: string | null | undefined): role is StaffRole {
  return Boolean(role && STAFF_ROLES.includes(role as StaffRole));
}

export async function getStaffAuthContext() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, user: null, role: null, isStaff: false, aal: null };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const role = typeof profile?.role === "string" ? profile.role : null;
  const isStaff = isStaffRole(role);
  const { data: assurance } = isStaff
    ? await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    : { data: null };

  return {
    supabase,
    user,
    role,
    isStaff,
    aal: assurance?.currentLevel ?? null,
  };
}

export async function requireStaffAal2() {
  const context = await getStaffAuthContext();
  return context.isStaff && context.aal === "aal2";
}
