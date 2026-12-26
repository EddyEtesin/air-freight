"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, Plane, X } from "lucide-react";

const links = [
  ["/about", "About"],
  ["/services/air-freight", "Air freight"],
  ["/how-it-works", "How it works"],
  ["/track", "Track shipment"],
  ["/contact", "Contact"],
  ["/customer/login", "Customer portal"],
] as const;

export default function GlobalHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  if (pathname === "/login" || pathname === "/ops" || pathname.startsWith("/ops/")) return null;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B132B] text-white shadow-sm">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" onClick={() => setOpen(false)}>
          <span className="grid size-9 place-items-center rounded-xl bg-amber-500 text-[#0B132B]"><Plane size={19} /></span>
          <span className="text-lg font-bold tracking-tight sm:text-xl">Sáré-gbé</span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={"text-sm transition hover:text-amber-400 " + (pathname === href ? "text-amber-400" : "text-slate-300")}>
              {label}
            </Link>
          ))}
          <Link href="/quote" className="rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-[#0B132B] transition hover:bg-amber-400">
            Request a quote
          </Link>
        </nav>

        <button
          type="button"
          className="grid size-10 place-items-center rounded-lg border border-white/15 text-white md:hidden"
          aria-label={open ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>

      {open && (
        <nav className="border-t border-white/10 bg-[#0B132B] px-4 py-3 md:hidden" aria-label="Mobile navigation">
          <div className="mx-auto flex max-w-7xl flex-col">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setOpen(false)} className="border-b border-white/10 py-3 text-sm text-slate-200 last:border-0">
                {label}
              </Link>
            ))}
            <Link href="/quote" onClick={() => setOpen(false)} className="mt-3 rounded-lg bg-amber-500 px-4 py-3 text-center text-sm font-semibold text-[#0B132B]">
              Request a quote
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
