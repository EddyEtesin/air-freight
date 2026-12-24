import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const RULES: [string, string[]][] = [
  ["/ops/rfqs", ["pricing_desk", "admin"]],
  ["/ops/payments", ["finance", "admin"]],
  ["/ops/dispatch", ["ops_agent", "admin"]],
  ["/ops/audit", ["admin"]],
  ["/ops", ["pricing_desk", "ops_agent", "finance", "admin"]],
];

function matchesPath(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach((cookie) => request.cookies.set(cookie.name, cookie.value));
          response = NextResponse.next({ request });
          list.forEach((cookie) => response.cookies.set(cookie.name, cookie.value, cookie.options));
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }

  const rule = RULES.find(([path]) => matchesPath(request.nextUrl.pathname, path));
  if (rule) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (error || !profile || !rule[1].includes(profile.role)) {
      return NextResponse.redirect(new URL("/dashboard?message=You do not have access to that area", request.url));
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/ops/:path*"],
};
