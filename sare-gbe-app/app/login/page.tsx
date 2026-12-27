import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { Plane, ShieldCheck } from "lucide-react";
import { supabaseServer } from "@/lib/supabase";

const staffRoles = ["pricing_desk", "ops_agent", "finance", "admin"] as const;

function safeStaffPath(value?: string) {
  if (!value) return "/ops";
  try {
    const parsed = new URL(value, "http://localhost");
    if (parsed.origin !== "http://localhost") return "/ops";
    if (parsed.pathname !== "/ops" && !parsed.pathname.startsWith("/ops/")) return "/ops";
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return "/ops";
  }
}

async function auth(form: FormData) {
  "use server";
  const input = z.object({
    email: z.string().email(),
    password: z.string(),
    intent: z.enum(["login", "magic"]),
    next: z.string().optional(),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) redirect("/login?message=Enter a valid email address");

  const { email, password, intent } = input.data;
  const nextPath = safeStaffPath(input.data.next);
  const supabase = await supabaseServer();
  const callbackUrl = new URL("/auth/callback", process.env.APP_URL ?? "http://localhost:3000");
  callbackUrl.searchParams.set("next", nextPath);

  if (intent === "login") {
    if (password.length < 8) redirect("/login?message=Password must contain at least 8 characters");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) redirect("/login?message=" + encodeURIComponent(error.message));
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
    if (!profile || !staffRoles.includes(profile.role as typeof staffRoles[number])) {
      await supabase.auth.signOut();
      redirect("/login?message=This portal is for authorised Sáré-gbé staff accounts");
    }
    redirect(nextPath);
  }

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: callbackUrl.toString() },
  });
  if (error) redirect("/login?message=" + encodeURIComponent(error.message));
  redirect("/login?message=Check your email for the staff sign-in link");
}

type Params = Promise<{ message?: string; next?: string }>;

async function Message({ searchParams }: { searchParams: Params }) {
  const { message } = await searchParams;
  return message ? <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">{message}</p> : null;
}

async function NextTarget({ searchParams }: { searchParams: Params }) {
  const { next } = await searchParams;
  return <input type="hidden" name="next" value={safeStaffPath(next)} />;
}

export default function Login({ searchParams }: { searchParams: Params }) {
  const input = "mt-1 w-full min-h-12 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none transition focus:border-[#6D28D9] focus:ring-2 focus:ring-[#F3E8FF]";
  return (
    <main className="grid min-h-screen place-items-center bg-[#F8F7FC] px-4 py-10 sm:px-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[28px] border border-[#E9E5F0] bg-white shadow-[0_20px_70px_rgba(76,29,149,.10)] md:min-h-[570px] md:grid-cols-[1fr_1fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#4C1D95] p-9 text-white md:flex lg:p-12">
          <div className="pointer-events-none absolute -right-24 -top-20 size-80 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -bottom-32 -left-20 size-96 rounded-full border border-white/10" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-white/15 text-white"><Plane size={21} /></span>
              <span className="text-lg font-bold tracking-tight">Sáré-gbé</span>
            </div>
            <p className="mt-16 text-[10px] font-bold uppercase tracking-[.22em] text-violet-200">Internal operations</p>
            <h1 className="mt-4 max-w-sm text-4xl font-bold leading-[1.12] tracking-tight">The work behind every shipment.</h1>
            <p className="mt-5 max-w-sm text-sm leading-7 text-violet-100/85">A connected workspace for pricing, cargo handling, dispatch and shipment control.</p>
            <div className="mt-10 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-4">
              <span className="grid size-10 place-items-center rounded-xl bg-white/10"><ShieldCheck size={19} /></span>
              <span><span className="block text-xs font-semibold">Authorised staff access</span><span className="mt-1 block text-[10px] text-violet-200">Internal workspace</span></span>
            </div>
          </div>
          <p className="relative text-[10px] text-violet-200">Sáré-gbé Express · Operations</p>
        </aside>

        <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-12">
          <div className="mb-8 md:hidden">
            <span className="grid size-11 place-items-center rounded-xl bg-[#6D28D9] text-white"><Plane size={21}/></span>
          </div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#6D28D9]">Sáré-gbé / Internal</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#4C1D95]">Welcome back.</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">Sign in with the staff account issued by your administrator.</p>
          <Suspense fallback={null}><div className="mt-5"><Message searchParams={searchParams}/></div></Suspense>
          <form action={auth} className="mt-7 space-y-5">
            <Suspense fallback={null}><NextTarget searchParams={searchParams}/></Suspense>
            <label className="block text-xs font-semibold text-slate-700">Work email
              <input className={input} name="email" type="email" placeholder="name@company.com" autoComplete="username" required/>
            </label>
            <label className="block text-xs font-semibold text-slate-700">Password
              <input className={input} name="password" type="password" placeholder="Your password" autoComplete="current-password"/>
            </label>
            <button className="min-h-12 w-full rounded-xl bg-[#6D28D9] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5B21B6]" name="intent" value="login">Sign in to workspace</button>
            <div className="border-t border-slate-100 pt-4 text-center">
              <button className="text-xs font-semibold text-[#6D28D9] underline decoration-[#DDD6FE] underline-offset-4 hover:text-[#4C1D95]" name="intent" value="magic">Email me a staff sign-in link</button>
            </div>
          </form>
          <p className="mt-6 text-center text-xs text-slate-500">Looking for your shipments? <Link href="/customer/login" className="font-semibold text-[#6D28D9] underline underline-offset-4">Customer portal sign-in</Link></p>
        </div>
      </div>
    </main>
  );
}
