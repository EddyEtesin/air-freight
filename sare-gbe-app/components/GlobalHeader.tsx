"use client";

import { usePathname } from "next/navigation";
import Header from "@/components/Header";

export default function GlobalHeader() {
  const pathname = usePathname();
  if (pathname === "/ops" || pathname.startsWith("/ops/")) return null;
  return <Header />;
}
