import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const RULES: [string, string[]][] = [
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
        list.forEach((c) => request.cookies.set(c.name, c.value));
        response = NextResponse.next({ request });
        list.forEach((c) => response.cookies.set(c.name, c.value, c.options));
      },
    } },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  const rule = RULES.find(([path]) => request.nextUrl.pathname.startsWith(path));
  if (rule) {
    const { data, error } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (!data || !rule[1].includes(data.role)) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }
  return response;
}

export const config = { matcher: ["/dashboard/:path*", "/ops/:path*"] };