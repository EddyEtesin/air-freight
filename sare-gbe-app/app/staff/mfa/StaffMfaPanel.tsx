"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import {
  enrollStaffAuthenticator,
  verifyStaffAuthenticator,
} from "../actions";

type EnrollmentResult =
  | { ok: true; factorId: string; qrCodeDataUrl: string; secret: string }
  | { ok: false; message: string };

export default function StaffMfaPanel({
  factorId,
  email,
  message,
}: {
  factorId: string | null;
  email: string;
  message: string | null;
}) {
  const [enrollment, setEnrollment] = useState<Extract<EnrollmentResult, { ok: true }> | null>(null);
  const [error, setError] = useState(message ?? "");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function beginEnrollment() {
    setError("");
    startTransition(async () => {
      const result = await enrollStaffAuthenticator();
      if (!result.ok) {
        setError(result.message);
        router.refresh();
        return;
      }
      setEnrollment(result);
    });
  }

  const activeFactorId = enrollment?.factorId ?? factorId;
  const isSetup = Boolean(enrollment);

  return (
    <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
        {factorId ? <KeyRound size={22} /> : <ShieldCheck size={22} />}
      </div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Staff security</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
        {factorId ? "Verify your authenticator" : "Set up your authenticator"}
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Signed in as <strong className="font-semibold text-slate-800">{email}</strong>. A current six-digit code is required before Operations can open.
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-950">
          {error}
        </p>
      )}

      {!factorId && !enrollment && (
        <div className="mt-6 space-y-4">
          <div className="flex gap-3 rounded-lg bg-slate-50 p-4">
            <Smartphone size={20} className="mt-0.5 shrink-0 text-slate-600" />
            <div className="text-sm leading-6 text-slate-600">
              <p className="font-semibold text-slate-900">Use an authenticator app</p>
              <p>Open Google Authenticator, Microsoft Authenticator, 1Password or another TOTP app on your phone.</p>
            </div>
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={beginEnrollment}
            className="w-full rounded-lg bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
          >
            {pending ? "Preparing secure setup..." : "Set up authenticator"}
          </button>
        </div>
      )}

      {enrollment && (
        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="mb-3 text-sm font-semibold text-slate-900">1. Scan this QR code</p>
            <div className="mx-auto flex h-52 w-52 items-center justify-center rounded-lg bg-white p-3">
              {/* Supabase returns SVG QR content. A regular img tag renders its data URL directly. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={enrollment.qrCodeDataUrl}
                alt="Authenticator setup QR code"
                width={208}
                height={208}
                className="h-full w-full object-contain"
              />
            </div>
            <p className="mt-3 text-center text-xs text-slate-500">Scan with your authenticator app.</p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-900">Cannot scan the QR code?</p>
            <p className="mt-1 text-xs text-slate-500">Enter this setup key manually in your authenticator app.</p>
            <code className="mt-2 block break-all rounded-md bg-slate-50 p-3 text-sm tracking-wider text-slate-800">{enrollment.secret}</code>
          </div>
        </div>
      )}

      {activeFactorId && (
        <form action={verifyStaffAuthenticator} className="mt-6 space-y-3">
          <input type="hidden" name="factorId" value={activeFactorId} />
          <label className="block text-sm font-semibold text-slate-800">
            {isSetup ? "2. Enter the six-digit code from your app" : "Enter the six-digit code from your app"}
            <input
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              required
              placeholder="000000"
              className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 text-center text-xl tracking-[0.45em] outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-100"
            />
          </label>
          <button className="w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2">
            Verify and open Operations
          </button>
        </form>
      )}

      <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">
        Keep your authenticator device secure. If you lose access to it, contact your Sáré-gbé administrator to recover your staff account.
      </p>
    </section>
  );
}
