
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import BrandLogo from "@/components/BrandLogo";
import { supabase } from "@/lib/supabase";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleResetRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setError("");
    setLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/reset-password`,
        }
      );

      if (error) throw error;

      setMessage(
        "Kama email hii imesajiliwa, utapokea link ya kubadilisha password. Tafadhali angalia Inbox na Spam."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Imeshindikana kutuma ombi. Tafadhali jaribu tena."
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
              Umesahau Password?
            </h1>

            <p className="mt-3 text-sm leading-6 text-[#777168]">
              Ingiza email uliyotumia kufungua akaunti yako. Tutakutumia
              link ya kuweka password mpya.
            </p>
          </div>

          <form onSubmit={handleResetRequest} className="space-y-5">
            <div>
              <label
                htmlFor="recovery-email"
                className="mb-2 block text-sm font-bold text-[#292622]"
              >
                Email Address
              </label>

              <input
                id="recovery-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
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
              disabled={loading}
              className="w-full rounded-xl bg-[#e79508] px-5 py-4 font-black text-white transition hover:bg-[#cf8100] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Inatuma..." : "TUMA RESET LINK →"}
            </button>
          </form>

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
