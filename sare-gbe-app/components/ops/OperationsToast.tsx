"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";

export default function OperationsToast() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();
  const message = searchParams.get("message");

  function dismiss() {
    const params = new URLSearchParams(queryString);
    params.delete("message");
    const query = params.toString();
    router.replace(query ? pathname + "?" + query : pathname, { scroll: false });
  }

  useEffect(() => {
    if (!message) return;

    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(queryString);
      params.delete("message");
      const query = params.toString();
      router.replace(query ? pathname + "?" + query : pathname, { scroll: false });
    }, 4800);
    return () => window.clearTimeout(timer);
  }, [message, pathname, queryString, router]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[100] flex max-w-[min(92vw,26rem)] items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800 shadow-xl"
    >
      <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600" size={18} aria-hidden="true" />
      <p className="min-w-0 flex-1 leading-5">{message}</p>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={dismiss}
        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
