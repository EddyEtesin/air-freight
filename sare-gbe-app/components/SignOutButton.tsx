"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

export default function SignOutButton(){
  const router=useRouter();const [pending,setPending]=useState(false);
  async function signOut(){
    setPending(true);
    const supabase=createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    await supabase.auth.signOut();
    router.replace("/login");router.refresh();
  }
  return <button type="button" onClick={signOut} disabled={pending} className="hover:text-amber-300 disabled:opacity-60">{pending?"Signing out…":"Sign out"}</button>;
}
