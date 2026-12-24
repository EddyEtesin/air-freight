"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import {
  canAccessCustomerWorkspace,
} from "@/lib/workspace-access.mjs";

function safeNextPath(value: string | null | undefined) {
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

const authSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().optional().default(""),
  intent: z.enum(["login", "signup", "magic"]),
  next: z.string().optional(),
});

export async function authenticateCustomer(form: FormData) {
  const parsed = authSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/login?message=Enter a valid email address");

  const { email, password, intent, next } = parsed.data;
  if (intent !== "magic" && password.length < 8) {
    redirect("/login?message=Your password must contain at least 8 characters");
  }

  const supabase = await supabaseServer();
  const appUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) redirect("/login?message=Customer sign-in is not configured");

  const callback = new URL("/auth/callback", appUrl);
  callback.searchParams.set("next", safeNextPath(next));

  const result = intent === "login"
    ? await supabase.auth.signInWithPassword({ email, password })
    : intent === "signup"
      ? await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: callback.toString() },
        })
      : await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: callback.toString() },
        });

  if (result.error) {
    redirect("/login?message=" + encodeURIComponent(result.error.message));
  }

  if (intent === "login") {
    const userId = result.data.user?.id;
    if (!userId) {
      await supabase.auth.signOut();
      redirect("/login?message=We could not identify this account");
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (error || !canAccessCustomerWorkspace(profile?.role)) {
      await supabase.auth.signOut();
      redirect("/login?message=These sign-in details are not enabled for customer access");
    }

    redirect(safeNextPath(next));
  }

  if (intent === "signup") {
    const userId = result.data.user?.id;

    // With Confirm email disabled, Supabase returns an active session and the
    // new customer can enter the portal immediately. With confirmation enabled,
    // the session is null and the customer must follow the email link.
    if (result.data.session && userId) {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (profileError || !canAccessCustomerWorkspace(profile?.role)) {
        await supabase.auth.signOut();
        redirect("/login?message=Your account could not be assigned customer access. Please contact support.");
      }

      redirect("/dashboard?message=Your customer account is ready.");
    }

    redirect("/login?message=Check your email to confirm your customer account.");
  }

  redirect("/login?message=Check your email for a secure sign-in link");
}

export async function signInCustomerWithGoogle() {
  const appUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) redirect("/login?message=Customer sign-in is not configured");

  const supabase = await supabaseServer();
  const callback = new URL("/auth/callback", appUrl);
  callback.searchParams.set("next", "/dashboard");

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callback.toString(),
      queryParams: { prompt: "select_account" },
    },
  });

  if (error || !data.url) {
    console.error("Google customer sign-in could not start:", error?.message);
    redirect("/login?message=Google sign-in is currently unavailable. Please use email instead.");
  }

  redirect(data.url);
}
