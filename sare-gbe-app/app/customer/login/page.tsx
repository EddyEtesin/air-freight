import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { customerLogin } from "./actions";

export const instant = false;

export const metadata = { title: "Customer sign in" };

const staffRoles = ["pricing_desk", "ops_agent", "finance", "admin"] as const;

type Params = Promise<{ message?: string; next?: string }>;

async function CustomerLoginContent({ searchParams }: { searchParams: Params }) {
  await io();

  const {message,next} = await searchParams;
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  let activeStaffSession = false;

  if (user) {
    const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role === "shipper") redirect("/dashboard");
    activeStaffSession = !!profile && staffRoles.some((role) => role === profile.role);
  }

  const field = "mt-1 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
  return <main className="mx-auto grid min-h-[calc(100vh-64px)] max-w-6xl place-items-center px-4 py-10 sm:px-6">
    <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm md:grid-cols-[.9fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-[#0B132B] p-8 text-white md:flex"><div><span className="text-xs font-bold uppercase tracking-[.18em] text-amber-400">Sáré-gbé Express</span><h1 className="mt-6 text-3xl font-bold leading-tight">Your shipments, in one place.</h1><p className="mt-4 text-sm leading-7 text-slate-300">Manage air-freight requests, review quotations and follow shipment progress from your customer account.</p></div><p className="text-xs text-slate-400">Customer portal</p></aside>
      <div className="p-5 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Customer portal</p><h2 className="mt-2 text-2xl font-bold text-[#0B132B]">Sign in</h2><p className="mt-2 text-sm leading-6 text-slate-500">Use the email address and password linked to your customer account.</p>
        {activeStaffSession && <div role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm leading-6 text-amber-950"><p className="font-semibold">A staff account is currently signed in on this browser.</p><p className="mt-1">Enter your customer account details below to switch to the customer portal. Your staff session will be replaced after a successful customer sign-in.</p></div>}
        {message && <p role="status" className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">{message}</p>}
        <form action={customerLogin} className="mt-6 space-y-4">
          <input type="hidden" name="next" value={next ?? "/dashboard"}/>
          <label className="block text-xs font-semibold text-slate-700">Email address<input className={field} name="email" type="email" autoComplete="email" placeholder="you@example.com" required/></label>
          <label className="block text-xs font-semibold text-slate-700">Password<input className={field} name="password" type="password" autoComplete="current-password" placeholder="Your password" required/></label>
          <div className="text-right"><Link href="/customer/forgot-password" className="text-xs font-semibold text-amber-800 underline underline-offset-4">Forgot password?</Link></div>
          <button className="min-h-12 w-full rounded-xl bg-amber-500 px-4 text-sm font-bold text-[#0B132B] hover:bg-amber-400">Sign in to your account</button>
        </form>
        <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">New to Sáré-gbé? <Link href="/customer/register" className="font-semibold text-amber-800 underline underline-offset-4">Create an account</Link></p>
        <p className="mt-3 text-center text-xs text-slate-500">Sáré-gbé staff member? <Link href="/login" className="font-semibold text-slate-700 underline underline-offset-4">Open staff sign-in</Link></p>
      </div>
    </div>
  </main>;
}

export default function CustomerLoginPage({searchParams}:{searchParams:Params}) {
  return (
    <Suspense fallback={<main className="mx-auto grid min-h-[calc(100vh-64px)] max-w-6xl place-items-center px-4 py-10 text-sm text-slate-500">Loading customer sign-in...</main>}>
      <CustomerLoginContent searchParams={searchParams} />
    </Suspense>
  );
}
