import Link from "next/link";
import { Plane } from "lucide-react";
import { connection } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { logout } from "@/app/auth/logout";

const STAFF_ROLES = ["pricing_desk", "ops_agent", "finance", "admin"];

export default async function Header() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  let role: string | null = null;

  if (user) {
    const { data } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    role = data?.role ?? null;
  }

  const isCustomer = role === "shipper";
  const isStaff = role !== null && STAFF_ROLES.includes(role);
  const isAdmin = role === "admin";

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0B132B] text-white shadow-sm">
      <div className="mx-auto flex min-h-16 max-w-[1600px] flex-wrap items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="mr-auto flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500 text-[#0B132B]">
            <Plane size={19} strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[15px] font-bold tracking-tight">Sáré-gbé Express</span>
            <span className="hidden text-[10px] font-medium uppercase tracking-[0.15em] text-slate-400 sm:block">Air freight workspace</span>
          </span>
        </Link>

        {!user && (
          <>
            <Link href="/quote" className="text-sm text-slate-200 transition hover:text-amber-300">Request a quote</Link>
            <Link href="/login" className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-[#0B132B] transition hover:bg-amber-400">Log in</Link>
          </>
        )}

        {user && isCustomer && (
          <>
            <Link href="/quote" className="text-sm text-slate-200 transition hover:text-amber-300">Request a quote</Link>
            <Link href="/dashboard" className="text-sm text-slate-200 transition hover:text-amber-300">My shipments</Link>
          </>
        )}

        {user && isStaff && (
          <div className="flex items-center gap-4">
            <Link href="/ops" className="text-sm font-medium text-slate-200 transition hover:text-amber-300">Operations</Link>
            {isAdmin && <Link href="/ops/audit" className="text-sm font-medium text-slate-200 transition hover:text-amber-300">Admin</Link>}
            <form action={logout}>
              <button className="rounded-lg border border-white/20 px-3 py-2 text-sm font-medium text-white transition hover:border-amber-400 hover:bg-white/5">
                Sign out
              </button>
            </form>
          </div>
        )}

        {user && !isStaff && !isCustomer && (
          <form action={logout}>
            <button className="rounded-lg border border-white/20 px-3 py-2 text-sm font-medium text-white transition hover:border-amber-400 hover:bg-white/5">
              Sign out
            </button>
          </form>
        )}
      </div>
    </header>
  );
}
