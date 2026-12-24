import { connection } from "next/server";
import Link from "next/link";
import { Plane } from "lucide-react";
import { supabaseServer } from "@/lib/supabase";
import { logout } from "@/app/auth/logout";

export default async function Header() {
  await connection();
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  let role: string | null = null;

  if (user) {
    const { data } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    role = data?.role ?? null;
  }

  const isStaff = role && ["pricing_desk", "ops_agent", "finance", "admin"].includes(role);

  return (
    <header className="bg-slate-950 text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-4">
        <Link href="/" className="mr-auto flex items-center gap-2 text-xl font-bold">
          <Plane className="text-amber-400" /> Sáré-gbé
        </Link>
        <Link href="/quote" className="text-sm hover:text-amber-300">Request a quote</Link>
        {user ? (
          <>
            <Link href="/dashboard" className="text-sm hover:text-amber-300">My shipments</Link>
            {isStaff && <Link href="/ops" className="text-sm hover:text-amber-300">Operations</Link>}
            <form action={logout}>
              <button className="rounded-md border border-slate-600 px-3 py-2 text-sm hover:bg-slate-800">Sign out</button>
            </form>
          </>
        ) : (
          <Link href="/login" className="rounded-md bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950">Log in</Link>
        )}
      </div>
    </header>
  );
}
