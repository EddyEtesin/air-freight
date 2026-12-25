import { Suspense } from "react";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

async function auth(form: FormData) {
  "use server";
  const input = z.object({
    email: z.string().email(),
    password: z.string(),
    intent: z.enum(["login", "signup", "magic"]),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) redirect("/login?message=Enter a valid email");

  const { email, password, intent } = input.data;
  if (intent !== "magic" && password.length < 8) redirect("/login?message=Password needs 8 characters");

  const supabase = await supabaseServer();
  const emailRedirectTo = `${process.env.APP_URL ?? "http://localhost:3000"}/auth/callback`;
  const { error } =
    intent === "login" ? await supabase.auth.signInWithPassword({ email, password })
    : intent === "signup" ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo } })
    : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo } });

  if (error) redirect("/login?message=" + encodeURIComponent(error.message));
  redirect(intent === "login" ? "/dashboard" : "/login?message=Check your email");
}

type Params = Promise<{ message?: string }>;

async function Message({ searchParams }: { searchParams: Params }) {
  const { message } = await searchParams;
  return message ? <p role="status">{message}</p> : null;
}

export default function Login({ searchParams }: { searchParams: Params }) {
  const input = "w-full border rounded-md p-3";
  return (
    <form action={auth} className="max-w-sm mx-auto p-6 space-y-3">
      <h1 className="text-2xl font-bold">Sáré-gbé</h1>
      <Suspense>
        <Message searchParams={searchParams} />
      </Suspense>
      <input className={input} name="email" type="email" placeholder="Email" required />
      <input className={input} name="password" type="password" placeholder="Password" />
      <button className="w-full rounded-md bg-amber-500 text-slate-900 p-3 font-semibold" name="intent" value="login">Log in</button>
      <button className="w-full border rounded-md p-3" name="intent" value="signup">Create account</button>
      <button className="w-full underline" name="intent" value="magic">Email me a login link</button>
    </form>
  );
}