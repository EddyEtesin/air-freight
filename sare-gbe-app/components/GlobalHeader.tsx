"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plane } from "lucide-react";

const links = [["/quote","Request quote"],["/dashboard","Customer"],["/ops","Staff"]] as const;

export default function GlobalHeader(){
  const pathname=usePathname();
  if(pathname==="/ops"||pathname.startsWith("/ops/"))return null;
  return <header className="bg-[#0B132B] text-white">
    <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-5 py-4">
      <Link href="/quote" className="mr-auto flex items-center gap-2 text-xl font-bold tracking-tight">
        <Plane className="text-amber-500"/> Sáré-gbé
      </Link>
      {links.map(([href,label])=><Link key={href} href={href} className="text-sm text-slate-300 transition hover:text-amber-400">{label}</Link>)}
    </div>
  </header>;
}
