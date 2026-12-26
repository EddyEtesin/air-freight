import { updateCustomerPassword } from "./actions";

export const instant = false;

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({searchParams}:{searchParams:Promise<{message?:string}>}) {
  const {message} = await searchParams;
  const field = "mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
  return <main className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16"><div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Customer account</p><h1 className="mt-2 text-2xl font-bold text-[#0B132B]">Choose a new password</h1>{message && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}<form action={updateCustomerPassword} className="mt-6 space-y-4"><label className="block text-xs font-semibold text-slate-700">New password<input className={field} name="password" type="password" minLength={8} autoComplete="new-password" required/></label><label className="block text-xs font-semibold text-slate-700">Confirm new password<input className={field} name="confirm_password" type="password" minLength={8} autoComplete="new-password" required/></label><button className="min-h-12 w-full rounded-xl bg-amber-500 text-sm font-bold text-[#0B132B]">Update password</button></form></div></main>;
}
