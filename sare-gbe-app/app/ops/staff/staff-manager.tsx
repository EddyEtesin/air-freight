"use client";

import { useState,useTransition,type FormEvent } from "react";
import { MailPlus,ShieldCheck,Users } from "lucide-react";
import { inviteStaff,updateStaffRole } from "./actions";

type StaffRole="pricing_desk"|"ops_agent"|"finance"|"admin";
type Staff={id:string;email:string|null;full_name:string|null;phone:string|null;role:StaffRole};
type Props={staff:Staff[];currentUserId:string;loadError?:string};

const roleOptions:{value:StaffRole;label:string;description:string}[]=[
  {value:"pricing_desk",label:"Pricing desk",description:"Quotes, legacy requests and tariffs"},
  {value:"ops_agent",label:"Operations",description:"Cargo verification and dispatch"},
  {value:"finance",label:"Finance",description:"Payment reconciliation and adjustments"},
  {value:"admin",label:"Administrator",description:"All modules and staff access"},
];
const input="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100";

export default function StaffManager({staff,currentUserId,loadError}:Props){
  const [busy,start]=useTransition();
  const [notice,setNotice]=useState("");
  const [invite,setInvite]=useState({email:"",full_name:"",role:"ops_agent" as StaffRole});
  const [roles,setRoles]=useState<Record<string,StaffRole>>(
    Object.fromEntries(staff.map(member=>[member.id,member.role])) as Record<string,StaffRole>
  );

  function submitInvite(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    start(async()=>{
      const result=await inviteStaff(form);
      if(result.error){setNotice(result.error);return;}
      setNotice("Invitation sent and staff role assigned.");
      window.location.reload();
    });
  }

  function saveRole(member:Staff){
    const form=new FormData();
    form.set("user_id",member.id);
    form.set("role",roles[member.id]??member.role);
    start(async()=>{
      const result=await updateStaffRole(form);
      if(result.error){setNotice(result.error);return;}
      setNotice("Staff role updated.");
      window.location.reload();
    });
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">Administration</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Staff access</h1>
        <p className="mt-1 text-sm text-slate-500">Invite staff accounts and control which operational areas they can use.</p>
      </div>
      <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <Users size={17} className="text-amber-600"/>
        <span className="font-mono text-lg font-semibold">{staff.length}</span>
        <span className="text-xs text-slate-500">staff accounts</span>
      </div>
    </div>

    {loadError&&<p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
      <div className="mb-4 flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-lg bg-amber-50 text-amber-700"><MailPlus size={17}/></span>
        <div><h2 className="text-sm font-bold">Invite a staff member</h2><p className="mt-1 text-xs text-slate-500">An invitation email will be sent. The account will receive the selected role.</p></div>
      </div>
      <form onSubmit={submitInvite} className="grid gap-3 md:grid-cols-4">
        <label className="text-xs font-semibold text-slate-600">Full name<input required name="full_name" className={input} value={invite.full_name} onChange={e=>setInvite({...invite,full_name:e.target.value})} placeholder="Staff name"/></label>
        <label className="text-xs font-semibold text-slate-600">Work email<input required type="email" name="email" className={input} value={invite.email} onChange={e=>setInvite({...invite,email:e.target.value})} placeholder="name@company.com"/></label>
        <label className="text-xs font-semibold text-slate-600">Role<select name="role" className={input} value={invite.role} onChange={e=>setInvite({...invite,role:e.target.value as StaffRole})}>{roleOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <div className="flex items-end"><button disabled={busy} className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B132B] disabled:opacity-50">{busy?"Sending...":"Send invitation"}</button></div>
      </form>
      <p className="mt-3 text-[11px] text-slate-400">Invitations depend on Supabase Auth email delivery settings. New public sign-ups should remain disabled while this is the staff-only portal.</p>
    </section>

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)]">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div><h2 className="text-sm font-bold">Staff directory</h2><p className="mt-1 text-xs text-slate-500">Role changes are recorded in the audit log.</p></div>
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700"><ShieldCheck size={14}/> Administrator only</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400"><tr>{["Staff member","Current role","Change role","Action"].map(label=><th key={label} className="px-5 py-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {staff.map(member=><tr key={member.id}>
              <td className="px-5 py-4"><p className="text-sm font-semibold text-slate-800">{member.full_name??"Staff member"}</p><p className="mt-1 text-xs text-slate-500">{member.email??member.id}</p></td>
              <td className="px-5 py-4"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">{roleOptions.find(option=>option.value===member.role)?.label??member.role}</span></td>
              <td className="px-5 py-4"><select disabled={member.id===currentUserId||busy} className="w-48 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-amber-500" value={roles[member.id]??member.role} onChange={e=>setRoles({...roles,[member.id]:e.target.value as StaffRole})}>{roleOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>{member.id===currentUserId&&<p className="mt-1 text-[10px] text-slate-400">Your own role is locked here.</p>}</td>
              <td className="px-5 py-4"><button disabled={member.id===currentUserId||busy||roles[member.id]===member.role} onClick={()=>saveRole(member)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-amber-400 disabled:cursor-not-allowed disabled:opacity-40">Save role</button></td>
            </tr>)}
            {!staff.length&&<tr><td colSpan={4} className="px-5 py-12 text-center text-sm text-slate-400">No staff accounts have been invited yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    {notice&&<div role="status" className="fixed bottom-5 right-5 z-[60] max-w-md rounded-xl bg-[#0B132B] px-4 py-3 text-sm text-white shadow-xl">{notice}</div>}
  </div>;
}
