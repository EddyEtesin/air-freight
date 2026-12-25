import type { Metadata } from "next";
import { Space_Grotesk, IBM_Plex_Mono } from "next/font/google";
import GlobalHeader from "@/components/GlobalHeader";
import "./globals.css";

const space = Space_Grotesk({ subsets: ["latin"], variable: "--font-space" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: "400", variable: "--font-geist-mono" });

export const metadata: Metadata = { title: "Sáré-gbé" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${space.variable} ${mono.variable}`}>
      <body>
        <GlobalHeader />
        <main className="px-4 py-6">{children}</main>
      </body>
    </html>
  );
}