import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase";

const staffRoles=["pricing_desk","ops_agent","finance","admin"];

function safeStaffPath(value:string|null){
  if(!value)return "/ops";
  try{
    const parsed=new URL(value,"http://localhost");
    if(parsed.origin!=="http://localhost")return "/ops";
    if(parsed.pathname!=="/ops"&&!parsed.pathname.startsWith("/ops/"))return "/ops";
    return parsed.pathname+parsed.search+parsed.hash;
  }catch{return "/ops";}
}

export async function GET(request:Request){
  const url=new URL(request.url);
  const code=url.searchParams.get("code");
  const supabase=await supabaseServer();

  if(!code){
    return NextResponse.redirect(new URL("/login?message=The sign-in link is invalid or expired",request.url));
  }

  const {error}=await supabase.auth.exchangeCodeForSession(code);
  if(error){
    return NextResponse.redirect(new URL("/login?message="+encodeURIComponent(error.message),request.url));
  }

  const {data:{user}}=await supabase.auth.getUser();
  if(!user){
    return NextResponse.redirect(new URL("/login?message=Unable to verify your staff session",request.url));
  }

  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!staffRoles.includes(profile.role)){
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/login?message=This portal is for authorised Sáré-gbé staff accounts",request.url));
  }

  return NextResponse.redirect(new URL(safeStaffPath(url.searchParams.get("next")),request.url));
}
