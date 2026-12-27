import type { Metadata } from "next";
import { Suspense } from "react";
import { Manrope, Sora, JetBrains_Mono } from "next/font/google";
import GlobalHeader from "@/components/GlobalHeader";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Sáré-gbé Express | Air Freight", template: "%s | Sáré-gbé Express" },
  description: "Request air-freight quotations, manage bookings, make payments and track cargo with Sáré-gbé Express.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={manrope.variable + " " + sora.variable + " " + mono.variable}>
      <body className="min-h-screen bg-[#F8F7FC] text-slate-900 antialiased">
        <Suspense fallback={null}><GlobalHeader /></Suspense>
        {children}
      </body>
    </html>
  );
}
