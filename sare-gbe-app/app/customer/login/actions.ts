"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

function safeNext(value: string | null) {
  if (!value) return "/dashboard";
  try {
    const url = new URL(value, "http://localhost");
    if (url.origin !== "http://localhost") return "/dashboard";
    const path = url.pathname;
    if (path === "/dashboard" || path.startsWith("/dashboard/") || path === "/quote") return path + url.search;
    return "/dashboard";
  } catch { return "/dashboard"; }
}

export async function customerLogin(form: FormData) {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1), next: z.string().optional() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/customer/login?message=Enter a valid email and password");
  const db = await supabaseServer();
  const { data, error } = await db.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error || !data.user) redirect("/customer/login?message=We could not sign you in. Check your details and try again.");
  const { data: profile } = await db.from("profiles").select("role").eq("id", data.user.id).single();
  if (profile?.role !== "shipper") {
    await db.auth.signOut();
    redirect("/customer/login?message=This account does not have customer portal access.");
  }
  redirect(safeNext(parsed.data.next ?? null));
}
