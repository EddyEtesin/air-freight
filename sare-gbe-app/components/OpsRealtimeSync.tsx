"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

export default function OpsRealtimeSync() {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  ), []);

  useEffect(() => {
    const channel = supabase.channel("sare-gbe-ops-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "shipments" }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "bank_transfers" }, () => router.refresh())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [router, supabase]);

  return null;
}
