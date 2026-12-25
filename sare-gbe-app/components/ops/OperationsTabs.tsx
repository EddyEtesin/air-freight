"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Section = { href: string; label: string };

export default function OperationsTabs({ sections }: { sections: Section[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Staff workspace navigation" className="-mb-px flex min-w-0 gap-1 overflow-x-auto border-b border-slate-200">
      {sections.map((section) => {
        const active = pathname === section.href
          || (section.href !== "/ops" && pathname.startsWith(section.href + "/"));

        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={active ? "page" : undefined}
            className={[
              "relative -mb-px shrink-0 border-b-2 px-3 py-3 text-sm font-medium transition-colors",
              active
                ? "border-amber-500 text-slate-950"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900",
            ].join(" ")}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
