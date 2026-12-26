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
    <header className="sticky top-0 z-40 border-b border-[#E9E5F0] bg-white/95 text-slate-800 shadow-[0_1px_3px_rgba(23,19,41,.04)] backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" onClick={() => setOpen(false)}>
          <span className="grid size-9 place-items-center rounded-xl bg-[#6D28D9] text-white shadow-sm"><Plane size={19} /></span>
          <span className="text-lg font-bold tracking-tight text-[#4C1D95] sm:text-xl">Sáré-gbé</span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={"text-sm font-medium transition-colors hover:text-[#6D28D9] " + (pathname === href ? "text-[#6D28D9]" : "text-slate-600")}>
              {label}
            </Link>
          ))}
          <Link href="/quote" className="rounded-lg bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5B21B6]">
            Request a quote
          </Link>
        </nav>

        <button
          type="button"
          className="grid size-10 place-items-center rounded-lg border border-[#DDD6FE] text-[#4C1D95] transition hover:bg-[#F3E8FF] md:hidden"
          aria-label={open ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>

      {open && (
        <nav className="border-t border-[#E9E5F0] bg-white px-4 py-3 shadow-lg md:hidden" aria-label="Mobile navigation">
          <div className="mx-auto flex max-w-7xl flex-col">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setOpen(false)} className={"border-b border-slate-100 py-3 text-sm font-medium last:border-0 " + (pathname === href ? "text-[#6D28D9]" : "text-slate-700")}>
                {label}
              </Link>
            ))}
            <Link href="/quote" onClick={() => setOpen(false)} className="mt-3 rounded-lg bg-[#6D28D9] px-4 py-3 text-center text-sm font-semibold text-white">
              Request a quote
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
