"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity,ArrowRightLeft,BadgeDollarSign,Building2,ClipboardCheck,FileClock,LayoutDashboard,PackageSearch,Plane,ScrollText,Users } from "lucide-react";
import SignOutButton from "@/components/SignOutButton";

type Role="shipper"|"pricing_desk"|"ops_agent"|"finance"|"admin";
const tabs=[
  {href:"/ops",label:"Overview",icon:LayoutDashboard,exact:true,roles:["pricing_desk","ops_agent","finance","admin"]},
  {href:"/ops/rfqs",label:"RFQ pricing",icon:FileClock,roles:["pricing_desk","admin"]},
  {href:"/ops/legacy",label:"Legacy requests",icon:FileClock,roles:["pricing_desk","admin"]},
  {href:"/ops/tariffs",label:"Tariff manager",icon:BadgeDollarSign,roles:["pricing_desk","admin"]},
  {href:"/ops/airlines",label:"Airline data",icon:Building2,roles:["pricing_desk","admin"]},
  {href:"/ops/transfers",label:"Bank transfers",icon:ArrowRightLeft,roles:["finance","admin"]},
  {href:"/ops/verification",label:"Cargo verification",icon:ClipboardCheck,roles:["ops_agent","finance","admin"]},
  {href:"/ops/shipments",label:"Shipment control",icon:PackageSearch,roles:["ops_agent","finance","admin"]},
  {href:"/ops/dispatch",label:"Dispatch",icon:Plane,roles:["ops_agent","admin"]},
  {href:"/ops/staff",label:"Staff access",icon:Users,roles:["admin"]},
  {href:"/ops/audit",label:"Audit logs",icon:ScrollText,roles:["admin"]},
] as const;

export default function StaffWorkspaceShell({children,role="ops_agent"}:{children:React.ReactNode;role?:Role}){
  const pathname=usePathname();
  const visibleTabs=tabs.filter(tab=>tab.roles.some(allowedRole=>allowedRole===role));
  return <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
    <header className="sticky top-0 z-30 border-b border-slate-800/70 bg-[#0B132B] text-white shadow-sm">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center px-5 lg:px-8">
        <Link href="/ops" className="flex items-center gap-2.5 font-semibold tracking-tight"><span className="grid size-8 place-items-center rounded-lg bg-amber-400 text-[#0B132B]"><Plane size={17}/></span><span>Sáré-gbé <span className="font-normal text-slate-400">/ Internal</span></span></Link>
        <div className="ml-auto flex items-center gap-5 text-xs font-medium text-slate-300"><span className="hidden items-center gap-2 sm:inline-flex"><Activity size={14} className="text-emerald-400"/> Operations</span>{role==="admin"&&<Link href="/ops/audit" className="hover:text-white">Admin</Link>}<SignOutButton/></div>
      </div>
    </header>
    <nav className="sticky top-14 z-20 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-[1600px] gap-1 overflow-x-auto px-5 lg:px-8">
        {visibleTabs.map(({href,label,icon:Icon})=>{
          const active=href==="/ops"?pathname===href:pathname===href||pathname.startsWith(href+"/");
          return <Link key={href} href={href} className={"relative flex shrink-0 items-center gap-2 px-3 py-4 text-[12px] font-semibold transition-colors "+(active?"text-slate-950":"text-slate-500 hover:text-slate-900")}><Icon size={15} strokeWidth={1.8}/>{label}{active&&<span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-amber-500"/>}</Link>;
        })}
      </div>
    </nav>
    <main className="mx-auto max-w-[1600px] px-5 py-7 lg:px-8">{children}</main>
  </div>;
}
