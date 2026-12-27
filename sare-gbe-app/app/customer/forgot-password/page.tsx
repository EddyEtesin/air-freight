import Link from "next/link";
import { sendPasswordReset } from "./actions";

export const instant = false;

export const metadata = { title: "Reset customer password" };

export default async function ForgotPasswordPage({searchParams}:{searchParams:Promise<{message?:string}>}) {
  const {message} = await searchParams;
  return <main className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16"><div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Customer account</p><h1 className="mt-2 text-2xl font-bold text-[#0B132B]">Reset your password</h1><p className="mt-2 text-sm leading-6 text-slate-500">Enter the email address associated with your account. We will send a reset link if an account exists.</p>{message && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}<form action={sendPasswordReset} className="mt-6 space-y-4"><label className="block text-xs font-semibold text-slate-700">Email address<input className="mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" type="email" name="email" autoComplete="email" required/></label><button className="min-h-12 w-full rounded-xl bg-amber-500 px-4 text-sm font-bold text-[#0B132B]">Send reset link</button></form><p className="mt-5 text-center text-sm"><Link href="/customer/login" className="font-semibold text-amber-800 underline underline-offset-4">Return to sign in</Link></p></div></main>;
}
