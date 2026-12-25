import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import Header from "@/components/Header";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetBrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: "Sáré-gbé Express | Air Freight",
  description: "Request air-freight quotations and follow your shipment through Sáré-gbé Express.",
};

function HeaderFallback() {
  return <header className="h-16 bg-[#0B132B]" aria-label="Loading navigation" />;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetBrains.variable}`}>
      <body className="min-h-screen bg-[#F8FAFC] font-sans text-slate-900 antialiased">
        <Suspense fallback={<HeaderFallback />}>
          <Header />
        </Suspense>
        <main className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer className="border-t border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
          Sáré-gbé Express. Air freight services across supported hubs.
        </footer>
      </body>
    </html>
  );
}
