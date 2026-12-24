import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase";

function safePath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\\\")) {
    return "/dashboard";
  }

  try {
    const target = new URL(value, "https://sare-gbe.invalid");
    if (target.origin !== "https://sare-gbe.invalid") return "/dashboard";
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

  const { error } = await (await supabaseServer()).auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/login?message=Unable to verify the sign-in link. Request a new one.", url));
  }

  return NextResponse.redirect(new URL(next, url));
}
