import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { canAccessCustomerWorkspace } from "@/lib/workspace-access.mjs";

function safePath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/dashboard";
  }

  try {
    const target = new URL(value, "https://sare-gbe.invalid");
    if (target.origin !== "https://sare-gbe.invalid") return "/dashboard";
    if (target.pathname.startsWith("/ops") || target.pathname.startsWith("/staff")) return "/dashboard";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/dashboard";
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safePath(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/login?message=The sign-in link is invalid or expired", url));
  }

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/login?message=Unable to verify the sign-in link. Request a new one.", url));
  }

  // Only an explicitly initiated password-recovery callback may continue to
  // the reset screen without the public customer-role check.
  const isPasswordRecovery = url.searchParams.get("flow") === "recovery"
    && new URL(next, url).pathname === "/login/reset";
  if (!isPasswordRecovery) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.redirect(new URL("/login?message=We could not identify this account", url));
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !canAccessCustomerWorkspace(profile?.role)) {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/login?message=This account is not enabled for customer sign-in", url));
    }
  }

  return NextResponse.redirect(new URL(next, url));
}
