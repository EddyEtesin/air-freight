"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";
import { isStaffRole } from "@/lib/staff-auth-core.mjs";

const signInSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});

export async function signInStaff(form: FormData) {
  const parsed = signInSchema.safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });

  if (!parsed.success) {
    redirect("/staff/sign-in?message=Enter your work email and password");
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    redirect("/staff/sign-in?message=Unable to sign in with those details");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError || !isStaffRole(profile?.role)) {
    await supabase.auth.signOut();
    redirect("/staff/sign-in?message=This account is not authorised for staff access");
  }

  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel === "aal2") {
    redirect("/ops");
  }

  redirect("/staff/mfa");
}

async function currentStaffClient() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return { supabase, user: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!isStaffRole(profile?.role)) return { supabase, user: null };

  return { supabase, user };
}

export type EnrollmentResult =
  | { ok: true; factorId: string; qrCodeDataUrl: string; secret: string }
  | { ok: false; message: string };

export async function enrollStaffAuthenticator(): Promise<EnrollmentResult> {
  const { supabase, user } = await currentStaffClient();
  if (!user) return { ok: false, message: "Please sign in through the staff portal again." };

  const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) return { ok: false, message: "We could not check your authenticator setup. Please try again." };

  const verified = factors?.totp?.find((factor) => factor.status === "verified");
  if (verified) return { ok: false, message: "An authenticator is already enrolled. Enter its current code below." };

  const unverified = factors?.totp?.filter((factor) => factor.status === "unverified") ?? [];
  for (const factor of unverified) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (error) {
      return { ok: false, message: "An earlier authenticator setup could not be cleared. Please contact an administrator." };
    }
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Sáré-gbé Express",
    friendlyName: "Sáré-gbé staff authenticator",
  });

  if (error || !data?.totp?.qr_code || !data.totp.secret) {
    console.error("Staff authenticator enrollment failed:", error?.message);
    return { ok: false, message: "We could not start authenticator setup. Please try again." };
  }

  const qrCodeDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data.totp.qr_code)}`;

  return {
    ok: true,
    factorId: data.id,
    qrCodeDataUrl,
    secret: data.totp.secret,
  };
}

const verificationSchema = z.object({
  factorId: z.string().uuid(),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the six-digit code from your authenticator"),
});

export async function verifyStaffAuthenticator(form: FormData) {
  const { supabase, user } = await currentStaffClient();
  if (!user) redirect("/staff/sign-in?message=Please sign in again");

  const parsed = verificationSchema.safeParse({
    factorId: form.get("factorId"),
    code: form.get("code"),
  });
  if (!parsed.success) {
    redirect("/staff/mfa?message=Enter the six-digit code from your authenticator");
  }

  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
    factorId: parsed.data.factorId,
  });
  if (challengeError || !challenge?.id) {
    console.error("Staff MFA challenge failed:", challengeError?.message);
    redirect("/staff/mfa?message=We could not verify your authenticator. Please try again.");
  }

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId: parsed.data.factorId,
    challengeId: challenge.id,
    code: parsed.data.code,
  });
  if (verifyError) {
    redirect("/staff/mfa?message=That code was not accepted. Check your authenticator and try again.");
  }

  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel !== "aal2") {
    redirect("/staff/mfa?message=Authenticator verification did not complete. Please try again.");
  }

  redirect("/ops");
}
