"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";

function isVerifiedFactorStatus(status: string): boolean {
  return status === "verified";
}

function isUnverifiedFactorStatus(status: string): boolean {
  return status === "unverified";
}

export default function CustomerCareMfaSetupPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [hasUnverifiedFactor, setHasUnverifiedFactor] = useState(false);
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [factorId, setFactorId] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const { data: userData, error: authError } =
          await supabase.auth.getUser();

        if (authError || !userData.user) {
          router.replace("/customer-care/login");
          return;
        }

        const { data: membership, error: membershipError } = await supabase
          .from("support_staff_memberships")
          .select("user_id,is_active")
          .eq("user_id", userData.user.id)
          .eq("is_active", true)
          .maybeSingle();

        if (membershipError || !membership) {
          await supabase.auth.signOut();
          router.replace("/customer-care/login");
          return;
        }

        const { data: assurance, error: assuranceError } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

        if (assuranceError) throw assuranceError;

        if (assurance.currentLevel === "aal2") {
          router.replace("/customer-care/dashboard");
          return;
        }

        const { data: factors, error: factorsError } =
          await supabase.auth.mfa.listFactors();

        if (factorsError) throw factorsError;

        const verifiedFactor = factors.totp.find(
          (factor) => isVerifiedFactorStatus(factor.status),
        );

        if (verifiedFactor) {
          router.replace("/customer-care/login");
          return;
        }

        if (active) {
          setHasUnverifiedFactor(
            factors.totp.some((factor) => isUnverifiedFactorStatus(factor.status)),
          );
          setReady(true);
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Imeshindikana kuandaa usajili wa MFA.",
          );
          setReady(true);
        }
      }
    }

    void initialize();

    return () => {
      active = false;
    };
  }, [router]);

  async function startEnrollment() {
    setStarting(true);
    setError("");
    setSuccess("");
    setQrCode("");
    setSecret("");
    setCode("");

    try {
      const { data: userData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !userData.user) {
        router.replace("/customer-care/login");
        return;
      }

      const { data: membership, error: membershipError } = await supabase
        .from("support_staff_memberships")
        .select("user_id,is_active")
        .eq("user_id", userData.user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (membershipError || !membership) {
        await supabase.auth.signOut();
        router.replace("/customer-care/login");
        return;
      }

      const { data: existingFactors, error: listError } =
        await supabase.auth.mfa.listFactors();

      if (listError) throw listError;

      if (
        existingFactors.totp.some((factor) => isVerifiedFactorStatus(factor.status))
      ) {
        router.replace("/customer-care/login");
        return;
      }

      // An unverified factor cannot be completed after its original QR secret
      // is lost. Remove only abandoned, unverified TOTP factors before a retry.
      for (const factor of existingFactors.totp) {
        if (isUnverifiedFactorStatus(factor.status)) {
          const { error: removeError } = await supabase.auth.mfa.unenroll({
            factorId: factor.id,
          });
          if (removeError) throw removeError;
        }
      }

      const { data: enrollment, error: enrollmentError } =
        await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: "SELBU Customer Care",
          issuer: "SELBU MARKET",
        });

      if (enrollmentError) throw enrollmentError;

      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({
          factorId: enrollment.id,
        });

      if (challengeError) throw challengeError;

      setFactorId(enrollment.id);
      setChallengeId(challenge.id);
      setQrCode(enrollment.totp.qr_code);
      setSecret(enrollment.totp.secret);
      setHasUnverifiedFactor(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Imeshindikana kuanzisha usajili wa authenticator.",
      );
    } finally {
      setStarting(false);
    }
  }

  async function verifyEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVerifying(true);
    setError("");
    setSuccess("");

    try {
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId,
        code: code.trim(),
      });

      if (verifyError) throw verifyError;

      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

      if (assuranceError) throw assuranceError;

      if (assurance.currentLevel !== "aal2") {
        throw new Error(
          "Authenticator haijathibitishwa kuwa AAL2. Hakikisha code ni sahihi kisha jaribu tena.",
        );
      }

      setSuccess("MFA imesajiliwa na kuthibitishwa kikamilifu.");
      router.replace("/customer-care/dashboard");
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Imeshindikana kuthibitisha authenticator.",
      );
    } finally {
      setVerifying(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#fffaf4] px-4 py-10 text-[#292622]">
      <div className="w-full max-w-xl">
        <Link
          href="/customer-care/login"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#8a6a3d]"
        >
          <ArrowLeft size={16} />
          Rudi kwenye login
        </Link>

        <section className="mt-5 rounded-3xl border border-[#eee5d8] bg-white p-6 shadow-sm sm:p-9">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#292622] text-[#f5b942]">
            <ShieldCheck size={28} />
          </div>

          <p className="mt-5 text-xs font-black tracking-widest text-[#bd7900]">
            STAFF SECURITY SETUP
          </p>
          <h1 className="mt-2 text-2xl font-black">
            Sajili Authenticator
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#777168]">
            Akaunti yako ya staff imethibitishwa. Kabla ya kutumia Customer
            Care, unahitaji kuunganisha authenticator kwenye akaunti hii.
          </p>

          {!ready ? (
            <p className="mt-6 rounded-xl bg-[#fff7e8] p-4 text-sm text-[#72521d]">
              Inakagua ruhusa za akaunti yako...
            </p>
          ) : (
            <>
              {error && (
                <p
                  role="alert"
                  className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700"
                >
                  {error}
                </p>
              )}

              {success && (
                <p
                  role="status"
                  className="mt-5 flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-800"
                >
                  <CheckCircle2 size={17} />
                  {success}
                </p>
              )}

              {!qrCode ? (
                <div className="mt-6 space-y-4">
                  {hasUnverifiedFactor && (
                    <p className="rounded-xl bg-[#fff7e8] p-4 text-sm leading-6 text-[#72521d]">
                      Kuna usajili wa awali ambao haukukamilika. Ukianza upya,
                      mfumo utaondoa factor za TOTP ambazo hazijathibitishwa
                      pekee, kisha utatengeneza QR code mpya.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => void startEnrollment()}
                    disabled={starting}
                    className="w-full rounded-xl bg-[#e79508] px-5 py-3.5 font-black text-white disabled:opacity-50"
                  >
                    {starting
                      ? "Inaandaa authenticator..."
                      : hasUnverifiedFactor
                        ? "Anza upya usajili"
                        : "Anza kusajili authenticator"}
                  </button>
                </div>
              ) : (
                <div className="mt-6 space-y-5">
                  <div className="rounded-2xl border border-[#eee5d8] bg-[#fffaf4] p-4">
                    <h2 className="font-black">1. Scan QR code</h2>
                    <p className="mt-1 text-sm leading-6 text-[#777168]">
                      Fungua Google Authenticator au Microsoft Authenticator
                      kwenye simu yako, chagua kuongeza akaunti, kisha scan QR
                      code hii.
                    </p>
                    <div className="mt-4 flex justify-center rounded-xl bg-white p-4">
                      {/* Supabase returns this QR as a data URL. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrCode}
                        alt="QR code ya kusajili SELBU Customer Care MFA"
                        className="h-56 w-56 max-w-full object-contain"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#eee5d8] p-4">
                    <h2 className="font-black">2. Hifadhi setup key</h2>
                    <p className="mt-1 text-sm leading-6 text-[#777168]">
                      Ikiwa huwezi kuscan QR, ingiza key hii mwenyewe kwenye
                      authenticator. Usimshirikishe mtu mwingine.
                    </p>
                    <code className="mt-3 block select-all break-all rounded-lg bg-[#f5f1eb] p-3 text-sm font-bold tracking-wide">
                      {secret}
                    </code>
                  </div>

                  <form onSubmit={verifyEnrollment} className="space-y-4">
                    <label className="block text-sm font-bold">
                      3. Ingiza code ya tarakimu 6
                      <input
                        required
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        minLength={6}
                        maxLength={6}
                        value={code}
                        onChange={(event) =>
                          setCode(
                            event.target.value.replace(/\D/g, "").slice(0, 6),
                          )
                        }
                        className="mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-center text-2xl tracking-[0.4em] outline-none focus:border-[#e79508]"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={verifying || code.length !== 6}
                      className="w-full rounded-xl bg-[#e79508] px-5 py-3.5 font-black text-white disabled:opacity-50"
                    >
                      {verifying
                        ? "Inathibitisha..."
                        : "Thibitisha na fungua Customer Care"}
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={() => {
                      setQrCode("");
                      setSecret("");
                      setFactorId("");
                      setChallengeId("");
                      setCode("");
                      setError("");
                    }}
                    className="w-full text-sm font-bold text-[#8a6a3d]"
                  >
                    Funga QR na anza upya
                  </button>
                </div>
              )}
            </>
          )}

          <p className="mt-6 border-t border-[#eee5d8] pt-4 text-xs leading-5 text-[#777168]">
            Usishiriki QR code, setup key, au code za authenticator. SELBU
            haitakuomba uzitume kwa mtu mwingine. Usajili huu unahusu akaunti
            yako mwenyewe ya Supabase Auth.
          </p>
        </section>
      </div>
    </main>
  );
}
