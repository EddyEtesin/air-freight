import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";
import { updateCustomerProfile } from "./actions";

export const instant = false;

export const metadata = { title: "Customer profile" };

export default async function ProfilePage({searchParams}:{searchParams:Promise<{message?:string}>}) {
  const {message} = await searchParams;
  const db = await supabaseServer();
  const {data:{user}} = await db.auth.getUser();
  const {data:profile} = await db.from("profiles").select("full_name,business_name,phone").eq("id",user!.id).single();
  const field = "mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
  return <main className="mx-auto max-w-2xl px-4 py-9 sm:px-6 sm:py-12"><Link href="/dashboard" className="text-sm font-semibold text-amber-800 underline underline-offset-4">Back to My shipments</Link><div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-700">Customer profile</p><h1 className="mt-2 text-2xl font-bold text-[#0B132B]">Your details</h1><p className="mt-2 text-sm text-slate-500">Keep your contact information current for shipment updates.</p>{message && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}<form action={updateCustomerProfile} className="mt-6 space-y-4"><label className="block text-xs font-semibold text-slate-700">Full name<input className={field} name="full_name" defaultValue={profile?.full_name ?? ""} required maxLength={120}/></label><label className="block text-xs font-semibold text-slate-700">Business name <span className="font-normal text-slate-400">Optional</span><input className={field} name="business_name" defaultValue={profile?.business_name ?? ""} maxLength={160}/></label><label className="block text-xs font-semibold text-slate-700">Phone number<input className={field} name="phone" type="tel" defaultValue={profile?.phone ?? ""} placeholder="+2348012345678" required pattern="\+234[0-9]{10}"/></label><label className="block text-xs font-semibold text-slate-700">Email address<input className={field+" bg-slate-50 text-slate-500"} value={user?.email ?? ""} readOnly/></label><button className="min-h-12 w-full rounded-xl bg-amber-500 text-sm font-bold text-[#0B132B]">Save profile</button></form></div></main>;
}
