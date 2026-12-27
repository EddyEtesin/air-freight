"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const schema = z.object({
  full_name: z.string().trim().min(2).max(120),
  business_name: z.string().trim().max(160).optional(),
  phone: z.string().regex(/^\+234\d{10}$/),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  confirm_password: z.string()
}).refine((value) => value.password === value.confirm_password, { path: ["confirm_password"], message: "Passwords do not match" });

export async function registerCustomer(form: FormData) {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/customer/register?message=Check your details. Use a valid Nigerian phone number and matching passwords.");
  const { full_name, business_name, phone, email, password } = parsed.data;
  const callback = new URL("/auth/callback", process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
  callback.searchParams.set("audience", "customer");
  callback.searchParams.set("next", "/dashboard");
  const db = await supabaseServer();
  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: callback.toString(),
      data: { full_name, business_name: business_name || null, phone }
    }
  });
  if (error || !data.user) redirect("/customer/register?message=" + encodeURIComponent(error?.message ?? "We could not create your account."));
  await supabaseAdmin().from("profiles").update({
    full_name, business_name: business_name || null, phone
  }).eq("id", data.user.id);
  if (data.session) redirect("/dashboard");
  redirect("/customer/login?message=Your account has been created. Check your email to verify it, then sign in.");
}
