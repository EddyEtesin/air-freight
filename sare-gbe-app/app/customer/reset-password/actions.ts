"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

export async function updateCustomerPassword(form: FormData) {
  const parsed = z.object({ password: z.string().min(8).max(128), confirm_password: z.string() })
    .refine((value) => value.password === value.confirm_password).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/customer/reset-password?message=Enter matching passwords with at least 8 characters.");
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/customer/login?message=Open the password reset link from your email again.");
  const { error } = await db.auth.updateUser({ password: parsed.data.password });
  if (error) redirect("/customer/reset-password?message=The password could not be updated. Request a new reset link.");
  redirect("/dashboard?message=Your password has been updated.");
}
