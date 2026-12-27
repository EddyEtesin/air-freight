import Link from "next/link";
import { registerCustomer } from "./actions";

export const instant = false;

export const metadata = { title: "Create a customer account" };

export default async function RegisterPage({searchParams}:{searchParams:Promise<{message?:string}>}) {
  const {message} = await searchParams;
  const field = "mt-1 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
  return <main className="mx-auto max-w-xl px-4 py-9 sm:px-6 sm:py-14">
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
      <p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Sáré-gbé customer account</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-[#0B132B] sm:text-3xl">Create your account</h1><p className="mt-2 text-sm leading-6 text-slate-500">Register to request quotations, manage bookings and track your air-freight shipments.</p>
      {message && <p role="status" className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">{message}</p>}
      <form action={registerCustomer} className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">Full name<input className={field} name="full_name" autoComplete="name" required maxLength={120}/></label>
        <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">Business name <span className="font-normal text-slate-400">Optional</span><input className={field} name="business_name" autoComplete="organization" maxLength={160}/></label>
        <label className="block text-xs font-semibold text-slate-700">Phone number<input className={field} name="phone" type="tel" inputMode="tel" placeholder="+2348012345678" autoComplete="tel" required pattern="\+234[0-9]{10}"/></label>
        <label className="block text-xs font-semibold text-slate-700">Email address<input className={field} name="email" type="email" autoComplete="email" required/></label>
        <label className="block text-xs font-semibold text-slate-700">Password<input className={field} name="password" type="password" autoComplete="new-password" minLength={8} required/></label>
        <label className="block text-xs font-semibold text-slate-700">Confirm password<input className={field} name="confirm_password" type="password" autoComplete="new-password" minLength={8} required/></label>
        <button className="mt-2 min-h-12 rounded-xl bg-amber-500 px-4 text-sm font-bold text-[#0B132B] hover:bg-amber-400 sm:col-span-2">Create customer account</button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">Already registered? <Link href="/customer/login" className="font-semibold text-amber-800 underline underline-offset-4">Sign in</Link></p>
    </div>
  </main>;
}
