"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

export async function logout() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/");
}
