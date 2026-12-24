import { Suspense } from "react";
import Link from "next/link";
import { KeyRound, ShieldCheck } from "lucide-react";
import { signInStaff } from "../actions";

type Params = Promise<{ message?: string }>;

async function StaffMessage({ searchParams }: { searchParams: Params }) {
  const { message } = await searchParams;
  return message ? (
    <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      {message}
    </p>
  ) : null;
}

export default function StaffSignIn({ searchParams }: { searchParams: Params }) {
  const input = "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-100";

  return (
    <main className="flex min-h-[calc(100vh-5rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-950 text-amber-400">
            <KeyRound size={22} />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Restricted access</p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">Staff sign-in</h1>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm leading-6 text-slate-600">
            This area is for authorised Sáré-gbé personnel. Staff accounts are created by an administrator.
          </p>
          <Suspense fallback={null}><StaffMessage searchParams={searchParams} /></Suspense>
          <form action={signInStaff} className="mt-6 space-y-4">
            <label className="block text-sm font-medium text-slate-800">
              Work email
              <input name="email" type="email" autoComplete="username" required maxLength={254} className={input} placeholder="name@company.com" />
            </label>
            <label className="block text-sm font-medium text-slate-800">
              Password
              <input name="password" type="password" autoComplete="current-password" required minLength={8} maxLength={128} className={input} placeholder="Your staff password" />
            </label>
            <button className="w-full rounded-lg bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
              Continue securely
            </button>
          </form>
          <div className="mt-6 flex gap-3 rounded-lg bg-slate-50 p-3">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-amber-700" />
            <p className="text-xs leading-5 text-slate-600">
              Staff sign-in requires a password and a verified authenticator code. Customer accounts cannot access this workspace.
            </p>
          </div>
        </div>
        <p className="mt-5 text-center text-xs text-slate-500">
          <Link href="/" className="underline underline-offset-4 hover:text-slate-900">Return to the public website</Link>
        </p>
      </div>
    </main>
  );
}
