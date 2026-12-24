import Link from "next/link";
import { Plane } from "lucide-react";

const links = [["/quote", "Request quote"], ["/dashboard", "Customer"], ["/ops", "Staff"]];

export default function Header() {
  return (
    <header className="bg-slate-900 text-white">
      <div className="max-w-7xl mx-auto p-4 flex flex-wrap items-center gap-4">
        <Link href="/quote" className="flex items-center gap-2 text-xl font-bold mr-auto">
          <Plane className="text-amber-500" />Sáré-gbé
        </Link>
        {links.map(([href, label]) => (
          <Link key={href} href={href} className="text-sm hover:text-amber-400">{label}</Link>
        ))}
      </div>
    </header>
  );
}