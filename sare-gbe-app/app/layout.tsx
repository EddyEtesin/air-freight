import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import GlobalHeader from "@/components/GlobalHeader";
import "./globals.css";

const inter=Inter({subsets:["latin"],variable:"--font-inter"});
const mono=JetBrains_Mono({subsets:["latin"],variable:"--font-jetbrains"});

export const metadata:Metadata={
  title:{default:"Sáré-gbé Express | Air Freight",template:"%s | Sáré-gbé Express"},
  description:"Request air-freight quotations, manage bookings, make payments and track cargo with Sáré-gbé Express.",
};

export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en" className={inter.variable+" "+mono.variable}>
    <body className="min-h-screen bg-[#F8FAFC] text-slate-900 antialiased">
      <Suspense fallback={null}><GlobalHeader/></Suspense>
      {children}
    </body>
  </html>;
}
