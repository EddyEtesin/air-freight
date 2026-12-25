import { Suspense } from "react";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

const staffRoles=["pricing_desk","ops_agent","finance","admin"] as const;

function safeStaffPath(value?:string){
  if(!value)return "/ops";
  try{
    const parsed=new URL(value,"http://localhost");
    if(parsed.origin!=="http://localhost")return "/ops";
    if(parsed.pathname!=="/ops"&&!parsed.pathname.startsWith("/ops/"))return "/ops";
    return parsed.pathname+parsed.search+parsed.hash;
  }catch{return "/ops";}
}

async function auth(form:FormData){
  "use server";
  const input=z.object({
    email:z.string().email(),
    password:z.string(),
    intent:z.enum(["login","magic"]),
    next:z.string().optional(),
  }).safeParse(Object.fromEntries(form));
  if(!input.success)redirect("/login?message=Enter a valid email address");

  const {email,password,intent}=input.data;
  const nextPath=safeStaffPath(input.data.next);
  const supabase=await supabaseServer();

  const callbackUrl=new URL("/auth/callback",process.env.APP_URL??"http://localhost:3000");
  callbackUrl.searchParams.set("next",nextPath);

  if(intent==="login"){
    if(password.length<8)redirect("/login?message=Password must contain at least 8 characters");
    const {data,error}=await supabase.auth.signInWithPassword({email,password});
    if(error)redirect("/login?message="+encodeURIComponent(error.message));
    const user=data.user;
    const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
    if(!profile||!staffRoles.includes(profile.role as typeof staffRoles[number])){
      await supabase.auth.signOut();
      redirect("/login?message=This portal is for authorised Sáré-gbé staff accounts");
    }
    redirect(nextPath);
  }

  const {error}=await supabase.auth.signInWithOtp({
    email,
    options:{shouldCreateUser:false,emailRedirectTo:callbackUrl.toString()},
  });
  if(error)redirect("/login?message="+encodeURIComponent(error.message));
  redirect("/login?message=Check your email for the staff sign-in link");
}

type Params=Promise<{message?:string;next?:string}>;

async function Message({searchParams}:{searchParams:Params}){
  const {message}=await searchParams;
  return message?<p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{message}</p>:null;
}

async function NextTarget({searchParams}:{searchParams:Params}){
  const {next}=await searchParams;
  return <input type="hidden" name="next" value={safeStaffPath(next)}/>;
}

export default function Login({searchParams}:{searchParams:Params}){
  const input="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
  return (
    <main className="grid min-h-[calc(100vh-72px)] place-items-center bg-[#F8FAFC] px-5 py-12">
      <form action={auth} className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-amber-600">Sáré-gbé / Internal</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">Staff sign in</h1>
          <p className="mt-1 text-sm text-slate-500">Sign in with the account issued by your administrator.</p>
        </div>
        <Suspense fallback={null}><Message searchParams={searchParams}/></Suspense>
        <Suspense fallback={null}><NextTarget searchParams={searchParams}/></Suspense>
        <label className="block text-xs font-semibold text-slate-600">Work email
          <input className={input+" mt-1"} name="email" type="email" placeholder="name@company.com" autoComplete="username" required/>
        </label>
        <label className="block text-xs font-semibold text-slate-600">Password
          <input className={input+" mt-1"} name="password" type="password" placeholder="Your password" autoComplete="current-password"/>
        </label>
        <button className="w-full rounded-lg bg-amber-500 p-3 text-sm font-semibold text-[#0B132B] transition hover:bg-amber-600" name="intent" value="login">Sign in to workspace</button>
        <div className="border-t border-slate-100 pt-4 text-center">
          <button className="text-xs font-semibold text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-slate-900" name="intent" value="magic">Email me a staff sign-in link</button>
        </div>
      </form>
    </main>
  );
}
