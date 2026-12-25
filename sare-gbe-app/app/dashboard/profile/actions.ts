"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/admin";

const profileSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  business_name: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(32).optional(),
});

export async function updateProfile(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = profileSchema.safeParse({
    full_name: form.get("full_name"),
    business_name: form.get("business_name") || "",
    phone: form.get("phone") || "",
  });
  if (!parsed.success) redirect("/dashboard/profile?message=Check your profile details");

  const { error } = await supabaseAdmin().from("profiles").update({
    full_name: parsed.data.full_name,
    business_name: parsed.data.business_name || null,
    phone: parsed.data.phone || null,
  }).eq("id", user.id);

  if (error) {
    console.error("Profile update failed:", error.message);
    redirect("/dashboard/profile?message=Could not update your profile");
  }
  redirect("/dashboard/profile?message=Profile updated");
}
