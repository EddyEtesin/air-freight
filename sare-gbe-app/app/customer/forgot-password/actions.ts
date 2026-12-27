"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

export async function sendPasswordReset(form: FormData) {
  const parsed = z.string().email().safeParse(form.get("email"));
  if (!parsed.success) redirect("/customer/forgot-password?message=Enter a valid email address.");
  const callback = new URL("/auth/callback", process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
  callback.searchParams.set("audience", "customer");
  callback.searchParams.set("next", "/customer/reset-password");
  const { error } = await (await supabaseServer()).auth.resetPasswordForEmail(parsed.data, { redirectTo: callback.toString() });
  if (error) redirect("/customer/forgot-password?message=We could not send the reset email. Please try again.");
  redirect("/customer/forgot-password?message=If an account exists for that email, a password reset link has been sent.");
}
