import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase";

const staffRoles = ["pricing_desk", "ops_agent", "finance", "admin"];

function safeStaffPath(value: string | null) {
  if (!value) return "/ops";
  try {
    const parsed = new URL(value, "http://localhost");
    if (parsed.origin !== "http://localhost") return "/ops";
    if (parsed.pathname !== "/ops" && !parsed.pathname.startsWith("/ops/")) return "/ops";
    return parsed.pathname + parsed.search + parsed.hash;
  } catch { return "/ops"; }
}

function safeCustomerPath(value: string | null) {
  if (!value) return "/dashboard";
  try {
    const parsed = new URL(value, "http://localhost");
    if (parsed.origin !== "http://localhost") return "/dashboard";
    const path = parsed.pathname;
    if (path === "/dashboard" || path.startsWith("/dashboard/") || path === "/quote" || path === "/customer/reset-password") return path + parsed.search;
    return "/dashboard";
  } catch { return "/dashboard"; }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const isCustomer = url.searchParams.get("audience") === "customer";
  const loginPath = isCustomer ? "/customer/login" : "/login";
  const supabase = await supabaseServer();

  if (!code) return NextResponse.redirect(new URL(loginPath + "?message=The sign-in link is invalid or expired", request.url));

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL(loginPath + "?message=" + encodeURIComponent(error.message), request.url));

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL(loginPath + "?message=Unable to verify your session", request.url));

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();

  if (isCustomer) {
    if (profile?.role !== "shipper") {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/customer/login?message=This account does not have customer portal access", request.url));
    }
    const next = safeCustomerPath(url.searchParams.get("next"));
    return NextResponse.redirect(new URL(next, request.url));
  }

  if (!profile || !staffRoles.includes(profile.role)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/login?message=This portal is for authorised Sáré-gbé staff accounts", request.url));
  }
  return NextResponse.redirect(new URL(safeStaffPath(url.searchParams.get("next")), request.url));
}
