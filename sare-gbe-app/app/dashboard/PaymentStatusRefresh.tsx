"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function PaymentStatusRefresh({ active }: { active: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }, 5000);

    return () => window.clearInterval(interval);
  }, [active, router]);

  return (
    <p className="text-xs text-amber-800" aria-live="polite">
      This page refreshes automatically. Use the button above to verify the transaction directly with Paystack.
    </p>
  );
}
