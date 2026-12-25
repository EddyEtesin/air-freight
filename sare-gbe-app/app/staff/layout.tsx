import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "Staff access | Sáré-gbé Express",
    template: "%s | Sáré-gbé Staff",
  },
  robots: {
    index: false,
    follow: false,
    noarchive: true,
  },
};

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-[calc(100vh-5rem)] bg-slate-50">{children}</div>;
}
