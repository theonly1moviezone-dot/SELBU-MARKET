
"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLogo from "@/components/BrandLogo";
import { supabase } from "@/lib/supabase";

export default function ResetPasswordPage() {
  const router = useRouter();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [validSession, setValidSession] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkRecoverySession() {
      const { data, error } = await supabase.auth.getSession();

      if (!active) return;

      setValidSession(!error && !!data.session);
      setCheckingSession(false);
    }

    checkRecoverySession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") {
        setValidSession(!!session);
      }

      if (event === "SIGNED_OUT") {
        setValidSession(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleUpdatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (password.length < 8) {
      setError("Password inatakiwa kuwa na angalau herufi 8.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Password hazifanani. Tafadhali hakiki tena.");
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) throw error;

      setMessage("Password yako imebadilishwa kikamilifu.");

      await supabase.auth.signOut();

      setTimeout(() => {
        router.push("/login?password_reset=success");
      }, 1800);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Imeshindikana kubadilisha password. Tafadhali jaribu tena."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffaf4] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Link href="/">
            <BrandLogo size="large" />
          </Link>
        </div>

        <div className="rounded-3xl border border-[#e9e1d4] bg-white p-6 shadow-sm sm:p-9">
          <div className="mb-7 text-center">
            <p className="mb-2 text-sm font-bold uppercase tracking-widest text-[#e79508]">
              Account Recovery
            </p>

            <h1 className="text-3xl font-black text-[#292622]">
              Weka Password Mpya
            </h1>

            <p className="mt-3 text-sm leading-6 text-[#777168]">
              Tengeneza password mpya kwa ajili ya akaunti yako ya SELBU MARKET.
            </p>
          </div>

          {checkingSession ? (
            <p className="py-6 text-center text-sm text-[#777168]">
              Inathibitisha link yako...
            </p>
          ) : !validSession ? (
            <div className="space-y-5">
              <div className="rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-700">
                Link hii si halali, imeisha muda wake au tayari imetumika.
                Tafadhali omba link mpya ya kubadilisha password.
              </div>

              <Link
                href="/forgot-password"
                className="block w-full rounded-xl bg-[#e79508] px-5 py-4 text-center font-black text-white transition hover:bg-[#cf8100]"
              >
                OMBA LINK MPYA
              </Link>
            </div>
          ) : (
            <form onSubmit={handleUpdatePassword} className="space-y-5">
              <div>
                <label
                  htmlFor="new-password"
                  className="mb-2 block text-sm font-bold text-[#292622]"
                >
                  Password Mpya
                </label>

                <input
                  id="new-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Weka password mpya"
                  className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none transition focus:border-[#e79508]"
                />
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="mb-2 block text-sm font-bold text-[#292622]"
                >
                  Thibitisha Password Mpya
                </label>

                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Rudia password mpya"
                  className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none transition focus:border-[#e79508]"
                />
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-700">
                  {error}
                </div>
              )}

              {message && (
                <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm leading-6 text-green-800">
                  {message}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !!message}
                className="w-full rounded-xl bg-[#e79508] px-5 py-4 font-black text-white transition hover:bg-[#cf8100] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? "Inabadilisha..." : "BADILISHA PASSWORD"}
              </button>
            </form>
          )}

          <div className="mt-7 text-center">
            <Link
              href="/login"
              className="text-sm font-bold text-[#e79508] hover:underline"
            >
              ← Rudi kwenye Login
            </Link>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-[#999187]">
          © 2026 SELBU MARKET. All rights reserved.
        </p>
      </div>
    </main>
  );
}
