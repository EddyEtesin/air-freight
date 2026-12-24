import type { Metadata } from "next";
import { Suspense } from "react";
import { Space_Grotesk, IBM_Plex_Mono } from "next/font/google";
import Header from "@/components/Header";
import "./globals.css";

const space = Space_Grotesk({ subsets: ["latin"], variable: "--font-space" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: "400", variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Sáré-gbé Express | Air Freight",
  description: "Request air-freight quotations and follow your shipment through Sáré-gbé Express.",
};

function HeaderFallback() {
  return <header className="h-16 bg-slate-950" aria-label="Loading navigation" />;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${space.variable} ${mono.variable}`}>
      <body>
        <Suspense fallback={<HeaderFallback />}>
          <Header />
        </Suspense>
        <main className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-[1600px] px-4 py-6">{children}</main>
        <footer className="border-t border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
          Sáré-gbé Express. Air freight services across supported hubs.
        </footer>
      </body>
    </html>
  );
}
