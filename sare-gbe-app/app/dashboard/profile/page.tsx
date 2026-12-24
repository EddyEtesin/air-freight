import { Suspense } from "react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { updateProfile } from "./actions";

type Params = Promise<{ message?: string }>;

async function ProfileContent({ searchParams }: { searchParams: Params }) {
  await connection();
  const { message } = await searchParams;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <p>Please sign in to manage your profile.</p>;

  const { data: profile } = await supabase.from("profiles")
    .select("full_name, business_name, phone")
    .eq("id", user.id)
    .single();

  return (
    <form action={updateProfile} className="mx-auto max-w-xl space-y-4 p-6">
      <div><h1 className="text-2xl font-bold">Your profile</h1><p className="text-sm text-slate-600">Update the contact details associated with your account.</p></div>
      {message && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm">{message}</p>}
      <label className="block text-sm">Full name
        <input name="full_name" required minLength={2} maxLength={120} defaultValue={profile?.full_name ?? ""} className="mt-1 w-full rounded-md border p-3" />
      </label>
      <label className="block text-sm">Business name
        <input name="business_name" maxLength={160} defaultValue={profile?.business_name ?? ""} className="mt-1 w-full rounded-md border p-3" />
      </label>
      <label className="block text-sm">Phone
        <input name="phone" maxLength={32} defaultValue={profile?.phone ?? ""} className="mt-1 w-full rounded-md border p-3" />
      </label>
      <p className="text-xs text-slate-500">Account email: {user.email}</p>
      <button className="rounded-md bg-amber-500 px-5 py-3 font-semibold">Save profile</button>
    </form>
  );
}

export default function Profile({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading profile...</p>}><ProfileContent searchParams={searchParams} /></Suspense>;
}
