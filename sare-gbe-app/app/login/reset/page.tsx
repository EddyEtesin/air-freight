import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

async function handlePassword(form: FormData) {
  "use server";
  const mode = form.get("mode");
  const supabase = await supabaseServer();

  if (mode === "request") {
    const parsed = z.string().email().safeParse(form.get("email"));
    if (!parsed.success) redirect("/login/reset?message=Enter a valid email address");
    const appUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) redirect("/login/reset?message=The application URL has not been configured");

    const callback = new URL("/auth/callback", appUrl);
    callback.searchParams.set("next", "/login/reset?mode=update");
    callback.searchParams.set("flow", "recovery");
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: callback.toString() });
    if (error) redirect("/login/reset?message=" + encodeURIComponent(error.message));
    redirect("/login/reset?message=Check your email for a password reset link");
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login/reset?message=Open the password reset link from your email first");

  const parsed = z.object({
    password: z.string().min(8),
    confirm: z.string().min(8),
  }).refine((value) => value.password === value.confirm).safeParse({
    password: form.get("password"),
    confirm: form.get("confirm"),
  });

  if (!parsed.success) redirect("/login/reset?mode=update&message=Passwords must match and contain at least 8 characters");
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) redirect("/login/reset?mode=update&message=" + encodeURIComponent(error.message));
  redirect("/dashboard?message=Your password has been updated");
}

type Params = Promise<{ mode?: string; message?: string }>;

async function ResetContent({ searchParams }: { searchParams: Params }) {
  await connection();
  const { mode, message } = await searchParams;
  return (
    <div className="mx-auto max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-bold">Reset your password</h1>
      {message && <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}
      {mode === "update" ? (
        <form action={handlePassword} className="space-y-3">
          <input type="hidden" name="mode" value="update" />
          <label className="block text-sm">New password
            <input name="password" type="password" minLength={8} required autoComplete="new-password" className="mt-1 w-full rounded-md border p-3" />
          </label>
          <label className="block text-sm">Confirm new password
            <input name="confirm" type="password" minLength={8} required autoComplete="new-password" className="mt-1 w-full rounded-md border p-3" />
          </label>
          <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Update password</button>
        </form>
      ) : (
        <form action={handlePassword} className="space-y-3">
          <input type="hidden" name="mode" value="request" />
          <label className="block text-sm">Email address
            <input name="email" type="email" required className="mt-1 w-full rounded-md border p-3" />
          </label>
          <button className="w-full rounded-md bg-amber-500 p-3 font-semibold">Send reset link</button>
        </form>
      )}
    </div>
  );
}

export default function ResetPassword({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<p>Loading password recovery...</p>}><ResetContent searchParams={searchParams} /></Suspense>;
}
