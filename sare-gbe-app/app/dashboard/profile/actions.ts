"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

export async function updateCustomerProfile(form: FormData) {
  const parsed = z.object({
    full_name: z.string().trim().min(2).max(120),
    business_name: z.string().trim().max(160).optional(),
    phone: z.string().regex(/^\+234\d{10}$/)
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/dashboard/profile?message=Check your name and phone number.");
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user) redirect("/customer/login");
  const { error } = await supabaseAdmin().from("profiles").update({
    full_name: parsed.data.full_name,
    business_name: parsed.data.business_name || null,
    phone: parsed.data.phone
  }).eq("id", user.id).eq("role", "shipper");
  if (error) redirect("/dashboard/profile?message=We could not save your details. Please try again.");
  redirect("/dashboard/profile?message=Your profile has been updated.");
}
