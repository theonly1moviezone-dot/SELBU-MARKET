
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLogo from "@/components/BrandLogo";
import { supabase } from "@/lib/supabase";
import {
  getAuthProviderSettings,
  DEFAULT_AUTH_PROVIDER_SETTINGS,
  type AuthProviderSettings,
} from "@/lib/auth-config";

export default function LoginPage() {
  const router = useRouter();
  const safeNextPath = useRef<string | null>(null);
  const [registrationNext, setRegistrationNext] = useState<string | null>(null);
  const getSafeNext = () => safeNextPath.current;
  const getAuthRedirectUrl = () => { const url = new URL("/auth/callback", window.location.origin); const next = getSafeNext(); if (next) url.searchParams.set("next", next); return url.toString(); };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const [settings, setSettings] =
    useState<AuthProviderSettings>(DEFAULT_AUTH_PROVIDER_SETTINGS);

  const [settingsLoading, setSettingsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const requestedNext = new URLSearchParams(window.location.search).get("next");
    const safeNext = requestedNext && requestedNext.startsWith("/") && !requestedNext.startsWith("//") && !/[\\\\\u0000-\u001f]/.test(requestedNext) ? requestedNext : null;
    safeNextPath.current = safeNext;
    queueMicrotask(() => { if (active) setRegistrationNext(safeNext); });

    async function loadSettings() {
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (active && authData.user) {
          router.replace(safeNext || "/auth/continue");
          return;
        }
        const data = await getAuthProviderSettings();
        if (active) setSettings(data);
      } catch {
        if (active) setSettings(DEFAULT_AUTH_PROVIDER_SETTINGS);
      } finally {
        if (active) setSettingsLoading(false);
      }
    }

    loadSettings();

    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) throw error;

      if (data.user) {
        router.push(getSafeNext() || "/auth/continue");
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

  async function handleGoogleLogin() {
    setError("");
    setInfo("");
    setGoogleLoading(true);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: getAuthRedirectUrl(),
        },
      });

      if (error) throw error;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Imeshindikana kuingia kwa Google. Tafadhali jaribu tena."
      );
      setGoogleLoading(false);
    }
  }

  async function handleAppleLogin() {
    setError("");
    setInfo("");

    if (!settings.apple_enabled) {
      setInfo("Kuingia kwa Apple bado hakujasanidiwa. Tafadhali tumia Email au Google kwa sasa.");
      return;
    }

    setAppleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "apple",
        options: {
          redirectTo: getAuthRedirectUrl(),
          scopes: "name email",
        },
      });
      if (error) throw error;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Imeshindikana kuingia kwa Apple. Tafadhali jaribu tena.");
      setAppleLoading(false);
    }
  }

  function handlePhoneLogin() {
    setError("");
    setInfo("");

    if (!settings.phone_enabled) {
      setInfo("Kuingia kwa Phone bado hakujasanidiwa. Tafadhali tumia Email au Google kwa sasa.");
      return;
    }

    setInfo("Huduma ya Phone OTP inahitaji kukamilisha muunganisho wake kabla ya kuingia.");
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

          {settings.email_enabled ? (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-2 block text-sm font-bold text-[#292622]"
                >
                  Email Address
                </label>

                <input
                  id="login-email"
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
                <label
                  htmlFor="login-password"
                  className="mb-2 block text-sm font-bold text-[#292622]"
                >
                  Password
                </label>

                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Ingiza password yako"
                  className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none focus:border-[#e79508]"
                />

                <div className="mt-2 text-right">
                  <Link
                    href="/forgot-password"
                    className="text-sm font-bold text-[#e79508] hover:underline"
                  >
                    Forgot Password?
                  </Link>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || googleLoading || settingsLoading}
                className="w-full rounded-xl bg-[#e79508] px-5 py-4 font-black text-white transition hover:bg-[#cf8100] disabled:opacity-60"
              >
                {loading ? "Inaingia..." : "Login →"}
              </button>
            </form>
          ) : (
            <p className="rounded-xl bg-[#fffaf4] p-4 text-center text-sm text-[#777168]">
              Kuingia kwa Email kumezimwa kwa sasa.
            </p>
          )}

          {!settingsLoading && (
            <>
              <div className="my-6 flex items-center gap-4">
                <div className="h-px flex-1 bg-[#e9e1d4]" />
                <span className="text-xs font-medium text-[#999187]">
                  AU ENDELEA NA
                </span>
                <div className="h-px flex-1 bg-[#e9e1d4]" />
              </div>

              <div className="space-y-3">
                {settings.google_enabled && (
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={loading || googleLoading}
                    className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#e9e1d4] bg-white px-5 py-3.5 font-bold text-[#292622] transition hover:bg-[#fffaf4] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <svg
                      viewBox="0 0 48 48"
                      className="h-5 w-5"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
                        transform="translate(0 5)"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.91c-.58 2.96-2.26 5.48-4.73 7.18l7.64 5.93c4.46-4.12 7.16-10.18 7.16-17.58Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.2a24 24 0 0 0 0 21.58l7.98-6.2Z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.91-5.87l-7.64-5.93c-2.13 1.43-4.86 2.27-8.27 2.27-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.2C6.51 42.62 14.62 48 24 48Z"
                      />
                    </svg>

                    {googleLoading
                      ? "Inaunganisha na Google..."
                      : "Continue with Google"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAppleLogin}
                  disabled={loading || googleLoading}
                  className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#e9e1d4] bg-white px-5 py-3.5 font-bold text-[#292622] transition hover:bg-[#fffaf4] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 fill-current"
                    aria-hidden="true"
                  >
                    <path d="M17.05 12.54c-.02-2.17 1.77-3.21 1.85-3.26-1.01-1.48-2.58-1.68-3.13-1.7-1.33-.14-2.6.79-3.28.79-.68 0-1.72-.77-2.83-.75-1.46.02-2.81.85-3.56 2.15-1.52 2.63-.39 6.52 1.09 8.65.72 1.04 1.57 2.21 2.69 2.17 1.08-.04 1.49-.7 2.8-.7 1.3 0 1.67.7 2.82.68 1.17-.02 1.91-1.06 2.63-2.11.83-1.21 1.17-2.39 1.19-2.45-.03-.01-2.27-.87-2.29-3.47ZM14.9 6.17c.59-.72.99-1.72.88-2.72-.85.03-1.88.57-2.49 1.29-.55.64-1.03 1.66-.9 2.63.95.07 1.92-.48 2.51-1.2Z" />
                  </svg>

                  {appleLoading ? "Inaunganisha na Apple..." : "Continue with Apple"}
                </button>

                <button
                  type="button"
                  onClick={handlePhoneLogin}
                  disabled={loading || googleLoading}
                  className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#e9e1d4] bg-white px-5 py-3.5 font-bold text-[#292622] transition hover:bg-[#fffaf4] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 fill-none stroke-current"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="5" y="2" width="14" height="20" rx="2.5" />
                    <path d="M10 18h4" />
                  </svg>

                  Continue with Phone
                </button>
              </div>
            </>
          )}

          {info && (
            <div
              role="status"
              className="mt-4 rounded-xl bg-[#fff7e8] p-3 text-sm text-[#80520a]"
            >
              {info}
            </div>
          )}

          {error && !settings.email_enabled && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="mt-6 text-center text-sm text-[#777168]">
            Huna akaunti bado?{" "}
            <Link
              href={registrationNext ? "/register?next=" + encodeURIComponent(registrationNext) : "/register"}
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
