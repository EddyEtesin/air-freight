import { Suspense } from "react";
import Link from "next/link";
import { Chrome, Plane, ArrowLeft } from "lucide-react";
import { authenticateCustomer, signInCustomerWithGoogle } from "./actions";

type Params = Promise<{ message?: string; next?: string }>;

async function LoginMessage({ searchParams }: { searchParams: Params }) {
  const { message } = await searchParams;
  if (!message) return null;

  return (
    <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-950">
      {message}
    </p>
  );
}

async function NextPath({ searchParams }: { searchParams: Params }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/ops") && !next.startsWith("/staff")
    ? next
    : "/dashboard";
  return <input type="hidden" name="next" value={safeNext} />;
}

function Divider() {
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="h-px flex-1 bg-slate-200" />
      <span className="text-xs font-medium uppercase tracking-wider text-slate-400">or continue with email</span>
      <div className="h-px flex-1 bg-slate-200" />
    </div>
  );
}

export default function Login({ searchParams }: { searchParams: Params }) {
  const input = "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-100";

  return (
    <main className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-7xl items-center gap-10 px-4 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
      <section className="hidden min-h-[610px] flex-col justify-between overflow-hidden rounded-3xl bg-slate-950 p-10 text-white lg:flex">
        <div>
          <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold">
            <Plane className="text-amber-400" size={24} /> Sáré-gbé Express
          </Link>
          <p className="mt-16 text-xs font-semibold uppercase tracking-[0.22em] text-amber-400">Your cargo, in motion</p>
          <h1 className="mt-4 max-w-lg text-5xl font-bold leading-tight tracking-tight">
            Keep every shipment moving.
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-slate-300">
            Request quotations, approve charges, make payments and follow your cargo from collection to delivery.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-6">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            <div><p className="text-xs uppercase tracking-wider text-slate-400">From</p><p className="mt-1 text-3xl font-bold">LOS</p><p className="text-sm text-slate-400">Lagos</p></div>
            <Plane className="text-amber-400" size={22} />
            <div className="text-right"><p className="text-xs uppercase tracking-wider text-slate-400">To</p><p className="mt-1 text-3xl font-bold">ABV</p><p className="text-sm text-slate-400">Abuja</p></div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-md">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-slate-950">
          <ArrowLeft size={16} /> Back to Sáré-gbé
        </Link>
        <div className="mb-7 lg:hidden">
          <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold text-slate-950">
            <Plane className="text-amber-600" size={23} /> Sáré-gbé Express
          </Link>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-7">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Customer account</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Welcome back</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Sign in to manage your freight requests and shipments.</p>
          </div>

          <Suspense fallback={null}><LoginMessage searchParams={searchParams} /></Suspense>

          <form action={signInCustomerWithGoogle} className="mt-5">
            <button className="flex w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
              <Chrome size={18} /> Continue with Google
            </button>
          </form>

          <div className="my-5"><Divider /></div>

          <form action={authenticateCustomer} className="space-y-4">
            <Suspense fallback={null}><NextPath searchParams={searchParams} /></Suspense>
            <label className="block text-sm font-medium text-slate-800">
              Email address
              <input className={input} name="email" type="email" placeholder="you@example.com" autoComplete="email" maxLength={254} required />
            </label>
            <label className="block text-sm font-medium text-slate-800">
              Password
              <input className={input} name="password" type="password" placeholder="Enter your password" autoComplete="current-password" minLength={8} />
            </label>
            <div className="flex justify-end">
              <Link href="/login/reset" className="text-xs font-semibold text-slate-600 underline underline-offset-4 hover:text-amber-800">Forgot password?</Link>
            </div>
            <button name="intent" value="login" className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
              Sign in
            </button>
            <button name="intent" value="signup" className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
              Create customer account
            </button>
            <button name="intent" value="magic" className="w-full py-1 text-sm font-medium text-slate-600 underline underline-offset-4 hover:text-amber-800">
              Email me a sign-in link
            </button>
          </form>
        </div>
        <p className="mt-5 text-center text-xs leading-5 text-slate-500">
          By signing in, you agree to use Sáré-gbé Express in accordance with its service terms and privacy policy.
        </p>
      </section>
    </main>
  );
}
