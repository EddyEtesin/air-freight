"use client";
import { useEffect, useState } from "react";

export default function Countdown({ until }: { until: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, new Date(until).getTime() - Date.now()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);

  if (left === null) return null;
  if (left === 0) return <p className="text-red-700">Quote expired</p>;
  const s = Math.floor(left / 1000);
  return <p className="text-sm">Valid for {Math.floor(s / 3600)}h {Math.floor(s / 60) % 60}m {s % 60}s</p>;
}