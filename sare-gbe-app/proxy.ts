import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const RULES: [string, string[]][] = [
  ["/ops/staff", ["admin"]],
  ["/ops/audit", ["admin"]],
  ["/ops/transfers", ["finance", "admin"]],
  ["/ops/verification", ["ops_agent", "finance", "admin"]],
  ["/ops/dispatch", ["ops_agent", "admin"]],
  ["/ops/tariffs", ["pricing_desk", "admin"]],
  ["/ops/legacy", ["pricing_desk", "admin"]],
  ["/ops/rfqs", ["pricing_desk", "admin"]],
  ["/ops/payments", ["finance", "admin"]],
  ["/ops", ["pricing_desk", "ops_agent", "finance", "admin"]],
];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach((cookie) => request.cookies.set(cookie.name, cookie.value));
        response = NextResponse.next({ request });
        list.forEach((cookie) => response.cookies.set(cookie.name, cookie.value, cookie.options));
      },
    } },
  );

  const isCustomerArea = request.nextUrl.pathname === "/dashboard" || request.nextUrl.pathname.startsWith("/dashboard/");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const loginUrl = new URL(isCustomerArea ? "/customer/login" : "/login", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (isCustomerArea) {
    if (profile?.role !== "shipper") {
      const loginUrl = new URL("/customer/login", request.url);
      loginUrl.searchParams.set("message", "Sign in with a customer account to view your shipments");
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  const rule = RULES.find(([path]) => request.nextUrl.pathname === path || request.nextUrl.pathname.startsWith(path + "/"));
  if (rule && (!profile || !rule[1].includes(profile.role))) {
    const isStaff = !!profile && ["pricing_desk", "ops_agent", "finance", "admin"].includes(profile.role);
    if (isStaff && request.nextUrl.pathname.startsWith("/ops/")) return NextResponse.redirect(new URL("/ops", request.url));
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("message", "This area is available to authorised Sáré-gbé staff only");
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = { matcher: ["/dashboard/:path*", "/ops/:path*"] };
