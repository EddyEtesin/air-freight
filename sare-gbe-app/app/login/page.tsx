import { Suspense } from "react";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { canAccessCustomerWorkspace, canAccessOperationsPath, canAccessOperationsWorkspace, getWorkspaceHome } from "@/lib/workspace-access.mjs";

function safeNextPath(value: string | null | undefined) {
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

async function auth(form: FormData) {
  "use server";

  const input = z.object({
    email: z.string().trim().email(),
    password: z.string().optional().default(""),
    intent: z.enum(["login", "signup", "magic"]),
    next: z.string().optional(),
  }).safeParse(Object.fromEntries(form));

  if (!input.success) redirect("/login?message=Enter a valid email address");

  const { email, password, intent, next } = input.data;
  if (intent !== "magic" && password.length < 8) {
    redirect("/login?message=Password needs at least 8 characters");
  }

  const appUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) redirect("/login?message=The application URL has not been configured");

  const callback = new URL("/auth/callback", appUrl);
  callback.searchParams.set("next", safeNextPath(next));
  const supabase = await supabaseServer();

  const authResult =
    intent === "login"
      ? await supabase.auth.signInWithPassword({ email, password })
      : intent === "signup"
        ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: callback.toString() } })
        : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback.toString() } });

  if (authResult.error) redirect("/login?message=" + encodeURIComponent(authResult.error.message));

  if (intent === "login") {
    const userId = authResult.data.user?.id;
    if (!userId) redirect("/login?message=Could not identify the signed-in account");

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .single();

    if (profileError || !profile?.role) {
      await supabase.auth.signOut();
      redirect("/login?message=Your account profile could not be loaded. Contact support.");
    }

    const destination = safeNextPath(next);
    if (canAccessCustomerWorkspace(profile.role)) {
      redirect(destination.startsWith("/ops") ? "/dashboard" : destination);
    }
    if (canAccessOperationsWorkspace(profile.role)) {
      const requestedPath = destination.split("?")[0].split("#")[0];
      redirect(canAccessOperationsPath(profile.role, requestedPath) ? destination : getWorkspaceHome(profile.role));
    }
    await supabase.auth.signOut();
    redirect("/login?message=Your account does not have an assigned workspace.");
  }

  redirect("/login?message=Check your email for the next step");
}

type Params = Promise<{ message?: string; next?: string }>;

async function Message({ searchParams }: { searchParams: Params }) {
  const { message } = await searchParams;
  return message ? <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{message}</p> : null;
}

async function NextPath({ searchParams }: { searchParams: Params }) {
  const { next } = await searchParams;
  return <input type="hidden" name="next" value={safeNextPath(next)} />;
}

export default function Login({ searchParams }: { searchParams: Params }) {
  const input = "w-full rounded-md border p-3";
  return (
    <form action={auth} className="mx-auto max-w-sm space-y-3 p-6">
      <h1 className="text-2xl font-bold">Sign in to Sáré-gbé</h1>
      <p className="text-sm text-slate-600">Sign in to the workspace assigned to your account. New sign-ups create customer accounts. Staff access is assigned separately by an administrator.</p>
      <Suspense fallback={null}><Message searchParams={searchParams} /></Suspense>
      <Suspense fallback={null}><NextPath searchParams={searchParams} /></Suspense>
      <input className={input} name="email" type="email" placeholder="Email address" autoComplete="email" required />
      <input className={input} name="password" type="password" placeholder="Password (8 characters minimum)" autoComplete="current-password" />
      <button className="w-full rounded-md bg-amber-500 p-3 font-semibold text-slate-950" name="intent" value="login">Log in</button>
      <button className="w-full rounded-md border p-3" name="intent" value="signup">Create account</button>
      <button className="w-full p-2 text-sm underline" name="intent" value="magic">Email me a login link</button>
      <p className="text-center text-sm"><a href="/login/reset" className="underline">Forgot your password?</a></p>
    </form>
  );
}
