import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  canAccessCustomerWorkspace,
  canAccessOperationsPath,
  canAccessOperationsWorkspace,
  getWorkspaceHome,
} from "@/lib/workspace-access.mjs";

function matchesPath(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

function redirectWithMessage(
  request: NextRequest,
  response: NextResponse,
  destination: string,
  message: string,
) {
  const url = new URL(destination, request.url);
  url.searchParams.set("message", message);
  const redirect = NextResponse.redirect(url);
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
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

  const pathname = request.nextUrl.pathname;
  const isQuotePath = matchesPath(pathname, "/quote");
  const isCustomerPath = matchesPath(pathname, "/dashboard");
  const isOperationsPath = matchesPath(pathname, "/ops");

  const { data: { user } } = await supabase.auth.getUser();

  // Quotation requests remain available to signed-out customers.
  if (!user) {
    if (isQuotePath) return response;

    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }

  if (!isQuotePath && !isCustomerPath && !isOperationsPath) return response;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || !profile?.role) {
    const login = NextResponse.redirect(new URL("/login?message=Your account profile could not be loaded", request.url));
    response.cookies.getAll().forEach((cookie) => login.cookies.set(cookie));
    return login;
  }

  const role = profile.role as string;

  if (isQuotePath && !canAccessCustomerWorkspace(role)) {
    return redirectWithMessage(request, response, getWorkspaceHome(role), "Staff accounts must use the staff workspace. Sign in with a customer account to request a quotation.");
  }

  if (isCustomerPath && !canAccessCustomerWorkspace(role)) {
    return redirectWithMessage(request, response, getWorkspaceHome(role), "The customer portal is available only to customer accounts.");
  }

  if (isOperationsPath) {
    if (!canAccessOperationsWorkspace(role)) {
      return redirectWithMessage(request, response, getWorkspaceHome(role), "The staff workspace is available only to authorised staff accounts.");
    }

    if (!canAccessOperationsPath(role, pathname)) {
      return redirectWithMessage(request, response, "/ops", "Your staff role does not have access to that section.");
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/ops/:path*", "/quote/:path*"],
};
