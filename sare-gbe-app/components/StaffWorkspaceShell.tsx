"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity, ArrowRightLeft, BadgeDollarSign, Building2, ChevronDown,
  CircleUserRound, ClipboardCheck, FileClock, LayoutDashboard, LogOut,
  Menu, PackageSearch, Plane, ScrollText, Users, X
} from "lucide-react";
import SignOutButton from "@/components/SignOutButton";

type Role = "shipper" | "pricing_desk" | "ops_agent" | "finance" | "admin";

const tabs = [
  { href: "/ops", label: "Overview", icon: LayoutDashboard, roles: ["pricing_desk", "ops_agent", "finance", "admin"] },
  { href: "/ops/rfqs", label: "RFQ pricing", icon: FileClock, roles: ["pricing_desk", "admin"] },
  { href: "/ops/legacy", label: "Legacy requests", icon: FileClock, roles: ["pricing_desk", "admin"] },
  { href: "/ops/tariffs", label: "Tariff manager", icon: BadgeDollarSign, roles: ["pricing_desk", "admin"] },
  { href: "/ops/airlines", label: "Airline data", icon: Building2, roles: ["pricing_desk", "admin"] },
  { href: "/ops/transfers", label: "Bank transfers", icon: ArrowRightLeft, roles: ["finance", "admin"] },
  { href: "/ops/verification", label: "Cargo verification", icon: ClipboardCheck, roles: ["ops_agent", "finance", "admin"] },
  { href: "/ops/shipments", label: "Shipment control", icon: PackageSearch, roles: ["ops_agent", "finance", "admin"] },
  { href: "/ops/dispatch", label: "Dispatch", icon: Plane, roles: ["ops_agent", "admin"] },
  { href: "/ops/staff", label: "Staff access", icon: Users, roles: ["admin"] },
  { href: "/ops/audit", label: "Audit logs", icon: ScrollText, roles: ["admin"] },
] as const;

const roleLabels: Record<Role, string> = {
  shipper: "Customer",
  pricing_desk: "Pricing desk",
  ops_agent: "Operations",
  finance: "Finance",
  admin: "Administrator",
};

export default function StaffWorkspaceShell({
  children,
  role = "ops_agent",
  fullName,
  email,
}: {
  children: React.ReactNode;
  role?: Role;
  fullName?: string | null;
  email?: string | null;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const visibleTabs = tabs.filter((tab) => tab.roles.some((allowedRole) => allowedRole === role));
  const displayName = fullName?.trim() || email?.split("@")[0] || "Staff account";
  const initials = displayName.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "SG";

  useEffect(() => {
    setAccountOpen(false);
  }, [pathname]);

  const navigationLinks = (mobile = false) => visibleTabs.map(({ href, label, icon: Icon }) => {
    const active = href === "/ops"
      ? pathname === href
      : pathname === href || pathname.startsWith(href + "/");
    return (
      <Link
        key={href}
        href={href}
        onClick={() => mobile && setMobileOpen(false)}
        aria-current={active ? "page" : undefined}
        className={
          "group flex min-h-11 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors " +
          (active
            ? "bg-[#F3E8FF] text-[#5B21B6]"
            : "text-slate-600 hover:bg-[#F8F7FC] hover:text-[#4C1D95]")
        }
      >
        <Icon size={17} strokeWidth={1.55} className={active ? "text-[#6D28D9]" : "text-slate-400 group-hover:text-[#6D28D9]"} />
        <span className="flex-1">{label}</span>
        {active && <span className="size-1.5 rounded-full bg-[#6D28D9]" />}
      </Link>
    );
  });

  const renderSidebarBrand = () => (
    <Link href="/ops" className="flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-xl bg-[#6D28D9] text-white shadow-sm">
        <Plane size={19} strokeWidth={1.5} />
      </span>
      <span className="min-w-0">
        <span className="block text-[16px] font-bold tracking-tight text-[#4C1D95]">Sáré-gbé</span>
        <span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[.17em] text-slate-400">Express · Operations</span>
      </span>
    </Link>
  );

  const renderSidebarNavigation = (mobile = false) => (
    <>
      <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.17em] text-slate-400">Workspace</div>
      <nav aria-label="Staff workspace navigation" className="space-y-1">
        {navigationLinks(mobile)}
      </nav>
    </>
  );

  return (
    <div className="min-h-screen bg-[#F8F7FC] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col border-r border-[#E9E5F0] bg-white lg:flex">
        <div className="flex h-[76px] items-center border-b border-slate-100 px-6">{renderSidebarBrand()}</div>
        <div className="flex-1 overflow-y-auto px-4 py-6">{renderSidebarNavigation()}</div>
        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center gap-2.5 rounded-xl bg-[#F8F7FC] px-3 py-3">
            <span className="grid size-8 place-items-center rounded-lg bg-[#F3E8FF] text-[#6D28D9]"><Activity size={15} strokeWidth={1.5} /></span>
            <span>
              <span className="block text-[11px] font-semibold text-slate-700">Operations workspace</span>
              <span className="mt-0.5 block text-[10px] text-slate-400">Authorised staff access</span>
            </span>
          </div>
        </div>
      </aside>

      <div className="min-h-screen lg:pl-[264px]">
        <header className="sticky top-0 z-20 border-b border-[#E9E5F0] bg-white/95 shadow-[0_1px_3px_rgba(23,19,41,.03)] backdrop-blur">
          <div className="flex h-[68px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open workspace navigation"
                aria-expanded={mobileOpen}
                className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#DDD6FE] text-[#5B21B6] hover:bg-[#F3E8FF] lg:hidden"
              >
                <Menu size={19} strokeWidth={1.5} />
              </button>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800">Operations workspace</p>
                <p className="mt-0.5 hidden text-[11px] text-slate-400 sm:block">Sáré-gbé Express / Internal</p>
              </div>
            </div>

            <div className="relative flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => setAccountOpen((open) => !open)}
                aria-label="Open account menu"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                className="flex min-h-11 items-center gap-2 rounded-full border border-[#E9E5F0] bg-white py-1 pl-1 pr-2.5 transition hover:border-[#DDD6FE] hover:bg-[#FAF9FF] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
              >
                <span className="grid size-9 place-items-center rounded-full bg-[#F3E8FF] text-[#6D28D9]">
                  <CircleUserRound size={22} strokeWidth={1.45} />
                </span>
                <span className="hidden max-w-[150px] text-left sm:block">
                  <span className="block truncate text-xs font-semibold text-slate-800">{displayName}</span>
                  <span className="mt-0.5 block text-[10px] text-slate-500">{roleLabels[role]}</span>
                </span>
                <ChevronDown size={15} strokeWidth={1.6} className={"text-slate-400 transition-transform " + (accountOpen ? "rotate-180" : "")} />
              </button>

              {accountOpen && (
                <>
                  <button type="button" aria-label="Close account menu" onClick={() => setAccountOpen(false)} className="fixed inset-0 z-30 cursor-default" />
                  <div role="menu" className="absolute right-0 top-[calc(100%+10px)] z-40 w-[min(290px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#E9E5F0] bg-white shadow-[0_16px_50px_rgba(30,20,55,.14)]">
                    <div className="border-b border-slate-100 p-4">
                      <div className="flex items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#F3E8FF] text-sm font-semibold text-[#6D28D9]">{initials}</span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-900">{displayName}</span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">{email || "Staff account"}</span>
                        </span>
                      </div>
                      <span className="mt-3 inline-flex rounded-full bg-[#F3E8FF] px-2.5 py-1 text-[10px] font-semibold text-[#5B21B6]">{roleLabels[role]}</span>
                    </div>
                    <div className="p-2">
                      <SignOutButton />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 sm:py-7 lg:px-8">{children}</main>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close workspace navigation" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-slate-950/40" />
          <aside className="relative flex h-full w-[min(86vw,320px)] flex-col border-r border-[#E9E5F0] bg-white shadow-2xl">
            <div className="flex h-[76px] items-center justify-between border-b border-slate-100 px-5">
              {renderSidebarBrand()}
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
                <X size={19} strokeWidth={1.5} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-6">{renderSidebarNavigation(true)}</div>
            <div className="border-t border-slate-100 p-4">
              <div className="mb-3 flex items-center gap-3 rounded-xl bg-[#F8F7FC] px-3 py-3">
                <span className="grid size-9 place-items-center rounded-full bg-[#F3E8FF] text-[#6D28D9]"><CircleUserRound size={21} strokeWidth={1.45} /></span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-slate-800">{displayName}</span>
                  <span className="mt-0.5 block text-[10px] text-slate-500">{roleLabels[role]}</span>
                </span>
              </div>
              <SignOutButton />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
