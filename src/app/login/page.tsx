
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLogo from "@/components/BrandLogo";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) throw error;

      if (data.user) {
        router.push("/seller");
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Imeshindikana kuingia. Tafadhali jaribu tena."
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
              Welcome Back
            </p>
            <h1 className="text-3xl font-black text-[#292622]">
              Ingia kwenye akaunti
            </h1>
            <p className="mt-2 text-sm text-[#777168]">
              Endelea kusimamia biashara yako SELBU MARKET.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="mb-2 block text-sm font-bold text-[#292622]">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none focus:border-[#e79508]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-[#292622]">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="Ingiza password yako"
                className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none focus:border-[#e79508]"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#e79508] px-5 py-4 font-black text-white transition hover:bg-[#cf8100] disabled:opacity-60"
            >
              {loading ? "Inaingia..." : "Login →"}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-[#777168]">
            Huna akaunti bado?{" "}
            <Link
              href="/register"
              className="font-bold text-[#e79508] hover:underline"
            >
              Jisajili hapa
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
