
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import BrandLogo from "@/components/BrandLogo";
import {
  getAuthProviderSettings,
  DEFAULT_AUTH_PROVIDER_SETTINGS,
  type AuthProviderSettings,
} from "@/lib/auth-config";

export default function RegisterPage() {
  const router = useRouter();
  const safeNextPath = useRef<string | null>(null);
  const getSafeNext = () => safeNextPath.current;
  const getAuthRedirectUrl = () => { const url = new URL("/auth/callback", window.location.origin); const next = getSafeNext(); if (next) url.searchParams.set("next", next); return url.toString(); };

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [accountType, setAccountType] = useState<
    "buyer" | "seller" | "both"
  >("buyer");

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [settings, setSettings] =
    useState<AuthProviderSettings>(DEFAULT_AUTH_PROVIDER_SETTINGS);

  const [settingsLoading, setSettingsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const requestedNext = new URLSearchParams(window.location.search).get("next");
    const safeNext = requestedNext && requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : null;
    safeNextPath.current = safeNext;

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

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setErrorMessage("");

    if (!settings.email_enabled) {
      setErrorMessage("Usajili kwa Email umezimwa kwa sasa.");
      return;
    }

    if (!fullName.trim() || !email.trim() || !password || !confirmPassword) {
      setErrorMessage("Tafadhali jaza sehemu zote.");
      return;
    }

    if (password.length < 6) {
      setErrorMessage("Password inatakiwa kuwa na angalau herufi 6.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Password hazifanani. Tafadhali hakiki tena.");
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            account_type: accountType,
          },
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      if (data.session) {
        if (accountType === "buyer" || accountType === "both") {
          const { error: roleError } = await supabase.rpc("account_enable_buyer_v1");
          if (roleError) {
            setErrorMessage("Akaunti imetengenezwa lakini buyer access haikuweza kuwashwa. Ingia tena au wasiliana na Customer Care.");
            return;
          }
        }

        router.push(getSafeNext() || (accountType === "seller" || accountType === "both" ? "/sell" : "/auth/continue"));
        router.refresh();
      } else {
        setMessage(
          "Akaunti yako imetengenezwa. Tafadhali fungua email yako na uthibitishe akaunti kabla ya kuingia."
        );
      }
    } catch (error) {
      console.error("Registration error:", error);
      setErrorMessage("Kuna tatizo limetokea. Tafadhali jaribu tena.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleRegister() {
    setMessage("");
    setErrorMessage("");

    if (!settings.google_enabled) {
      setErrorMessage("Usajili kwa Google umezimwa kwa sasa.");
      return;
    }

    setGoogleLoading(true);

    try {
      const redirectUrl = new URL(
        "/auth/callback",
        window.location.origin
      );

      redirectUrl.searchParams.set("account_type", accountType);
      if (getSafeNext()) redirectUrl.searchParams.set("next", getSafeNext()!);

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl.toString(),
        },
      });

      if (error) throw error;
    } catch (error) {
      console.error("Google registration error:", error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Imeshindikana kujisajili kwa Google. Tafadhali jaribu tena."
      );

      setGoogleLoading(false);
    }
  }

  async function handleAppleRegister() {
    setMessage("");
    setErrorMessage("");

    if (!settings.apple_enabled) {
      setMessage(
        "Usajili kwa Apple bado haujawezeshwa. Tafadhali tumia Email au Google kwa sasa."
      );
      return;
    }

    setAppleLoading(true);
    try {
      const redirectUrl = new URL("/auth/callback", window.location.origin);
      redirectUrl.searchParams.set("account_type", accountType);
      if (getSafeNext()) redirectUrl.searchParams.set("next", getSafeNext()!);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "apple",
        options: {
          redirectTo: redirectUrl.toString(),
          scopes: "name email",
        },
      });
      if (error) throw error;
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Imeshindikana kujisajili kwa Apple. Tafadhali jaribu tena.");
      setAppleLoading(false);
    }
  }

  function handlePhoneRegister() {
    setMessage("");
    setErrorMessage("");

    if (!settings.phone_enabled) {
      setMessage(
        "Usajili kwa Phone bado haujawezeshwa. Tafadhali tumia Email au Google kwa sasa."
      );
      return;
    }

    setMessage(
      "Muunganisho wa Phone OTP bado unahitaji kukamilishwa kabla ya usajili."
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffaf4] px-4 py-10 text-[#25221f]">
      <div className="grid w-full max-w-[1050px] overflow-hidden rounded-3xl border border-[#eadbca] bg-white shadow-xl md:grid-cols-2">
        {/* LEFT BRAND PANEL */}
        <section className="relative flex flex-col justify-between overflow-hidden bg-[#f8ecdf] p-7 sm:p-10">
          <div className="relative z-10">
            <Link href="/" className="inline-flex">
              <BrandLogo size="large" />
            </Link>

            <div className="mt-16 max-w-[420px]">
              <p className="text-[11px] font-bold tracking-[0.18em] text-[#d88a08]">
                KARIBU SELBU MARKET
              </p>

              <h1 className="mt-4 font-serif text-4xl font-bold leading-tight tracking-[-0.04em] text-[#25221f] sm:text-5xl">
                Jiunge nasi na anza kufanya biashara.
              </h1>

              <p className="mt-5 text-sm leading-7 text-[#625b53]">
                Fungua akaunti yako ya SELBU MARKET ili uweze kujiunga na
                soko letu la mtandaoni, kununua bidhaa na kujiandaa kuuza
                bidhaa zako.
              </p>
            </div>
          </div>

          <div className="relative z-10 mt-16">
            <div className="flex flex-wrap gap-3">
              <span className="rounded-full border border-[#e6c9a7] bg-white/70 px-4 py-2 text-xs font-semibold text-[#51463a]">
                Nunua bidhaa
              </span>

              <span className="rounded-full border border-[#e6c9a7] bg-white/70 px-4 py-2 text-xs font-semibold text-[#51463a]">
                Uza bidhaa
              </span>

              <span className="rounded-full border border-[#e6c9a7] bg-white/70 px-4 py-2 text-xs font-semibold text-[#51463a]">
                Fanya biashara
              </span>
            </div>

            <p className="mt-8 text-[11px] text-[#746b61]">
              © {new Date().getFullYear()} SELBU MARKET. Haki zote zimehifadhiwa.
            </p>
          </div>

          <div className="pointer-events-none absolute -bottom-24 -right-20 h-72 w-72 rounded-full bg-[#e79508]/10 blur-2xl" />
        </section>

        {/* REGISTRATION FORM */}
        <section className="flex items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-[420px]">
            <div className="mb-8">
              <p className="text-[11px] font-bold tracking-[0.16em] text-[#d88a08]">
                TENGENEZA AKAUNTI
              </p>

              <h2 className="mt-2 font-serif text-3xl font-bold text-[#25221f]">
                Karibu!
              </h2>

              <p className="mt-2 text-sm leading-6 text-[#746b61]">
                Jaza taarifa zako hapa chini ili kutengeneza akaunti yako.
              </p>
            </div>

            {/* ACCOUNT TYPE */}
            <div className="mb-6">
              <label className="mb-3 block text-xs font-bold text-[#51463a]">
                Unataka kutumia SELBU MARKET kama:
              </label>

              <div className="space-y-3">
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                    accountType === "buyer"
                      ? "border-[#e79508] bg-[#fff8ec] ring-2 ring-[#e79508]/15"
                      : "border-[#e6d9ca] bg-[#fffdfa] hover:border-[#e79508]/60"
                  }`}
                >
                  <input
                    type="radio"
                    name="accountType"
                    value="buyer"
                    checked={accountType === "buyer"}
                    onChange={() => setAccountType("buyer")}
                    className="mt-1 accent-[#e79508]"
                  />

                  <span>
                    <span className="block text-sm font-bold text-[#51463a]">
                      Mnunuzi (Buyer)
                    </span>

                    <span className="mt-1 block text-xs leading-5 text-[#746b61]">
                      Nataka kununua bidhaa kutoka kwa wauzaji mbalimbali.
                    </span>
                  </span>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                    accountType === "seller"
                      ? "border-[#e79508] bg-[#fff8ec] ring-2 ring-[#e79508]/15"
                      : "border-[#e6d9ca] bg-[#fffdfa] hover:border-[#e79508]/60"
                  }`}
                >
                  <input
                    type="radio"
                    name="accountType"
                    value="seller"
                    checked={accountType === "seller"}
                    onChange={() => setAccountType("seller")}
                    className="mt-1 accent-[#e79508]"
                  />

                  <span>
                    <span className="block text-sm font-bold text-[#51463a]">
                      Muuzaji (Seller)
                    </span>

                    <span className="mt-1 block text-xs leading-5 text-[#746b61]">
                      Nataka kuuza bidhaa zangu. Ninaweza kuwa mtu binafsi
                      au kuwa na biashara.
                    </span>
                  </span>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                    accountType === "both"
                      ? "border-[#e79508] bg-[#fff8ec] ring-2 ring-[#e79508]/15"
                      : "border-[#e6d9ca] bg-[#fffdfa] hover:border-[#e79508]/60"
                  }`}
                >
                  <input
                    type="radio"
                    name="accountType"
                    value="both"
                    checked={accountType === "both"}
                    onChange={() => setAccountType("both")}
                    className="mt-1 accent-[#e79508]"
                  />

                  <span>
                    <span className="block text-sm font-bold text-[#51463a]">
                      Mnunuzi na Muuzaji (Buyer & Seller)
                    </span>

                    <span className="mt-1 block text-xs leading-5 text-[#746b61]">
                      Nataka kununua bidhaa na pia kuuza bidhaa zangu.
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {/* EMAIL REGISTRATION */}
            {settings.email_enabled ? (
              <form onSubmit={handleRegister} className="space-y-5">
                <div>
                  <label
                    htmlFor="fullName"
                    className="mb-2 block text-xs font-bold text-[#51463a]"
                  >
                    Jina kamili
                  </label>

                  <input
                    id="fullName"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Andika jina lako kamili"
                    className="h-12 w-full rounded-xl border border-[#e6d9ca] bg-[#fffdfa] px-4 text-sm outline-none transition placeholder:text-[#aaa198] focus:border-[#e79508] focus:ring-2 focus:ring-[#e79508]/15"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-xs font-bold text-[#51463a]"
                  >
                    Email address
                  </label>

                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="mfano@email.com"
                    className="h-12 w-full rounded-xl border border-[#e6d9ca] bg-[#fffdfa] px-4 text-sm outline-none transition placeholder:text-[#aaa198] focus:border-[#e79508] focus:ring-2 focus:ring-[#e79508]/15"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-2 block text-xs font-bold text-[#51463a]"
                  >
                    Password
                  </label>

                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Weka password yako"
                      className="h-12 w-full rounded-xl border border-[#e6d9ca] bg-[#fffdfa] px-4 pr-20 text-sm outline-none transition placeholder:text-[#aaa198] focus:border-[#e79508] focus:ring-2 focus:ring-[#e79508]/15"
                      required
                      minLength={6}
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#b87913] hover:text-[#292622]"
                    >
                      {showPassword ? "Ficha" : "Onyesha"}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="mb-2 block text-xs font-bold text-[#51463a]"
                  >
                    Thibitisha password
                  </label>

                  <input
                    id="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    placeholder="Rudia password yako"
                    className="h-12 w-full rounded-xl border border-[#e6d9ca] bg-[#fffdfa] px-4 text-sm outline-none transition placeholder:text-[#aaa198] focus:border-[#e79508] focus:ring-2 focus:ring-[#e79508]/15"
                    required
                    minLength={6}
                  />
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-700"
                  >
                    {errorMessage}
                  </div>
                )}

                {message && (
                  <div
                    role="status"
                    className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm leading-6 text-green-800"
                  >
                    {message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || googleLoading || settingsLoading}
                  className="flex h-13 w-full items-center justify-center rounded-full bg-[#e79508] px-6 text-sm font-bold text-white shadow-md transition hover:bg-[#c77e00] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? "Inatengeneza akaunti..." : "TENGENEZA AKAUNTI"}
                </button>
              </form>
            ) : (
              <p className="rounded-xl border border-[#e6d9ca] bg-[#fffdfa] p-4 text-center text-sm text-[#746b61]">
                Usajili kwa Email umezimwa kwa sasa.
              </p>
            )}

            {/* ALTERNATIVE REGISTRATION PROVIDERS */}
            {!settingsLoading && (
              <>
                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#eee4d9]" />

                  <span className="text-[10px] font-semibold text-[#999187]">
                    AU JISAJILI KWA
                  </span>

                  <div className="h-px flex-1 bg-[#eee4d9]" />
                </div>

                <div className="space-y-3">
                  {settings.google_enabled && (
                    <button
                      type="button"
                      onClick={handleGoogleRegister}
                      disabled={loading || googleLoading}
                      className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#e6d9ca] bg-white px-5 py-3.5 text-sm font-bold text-[#51463a] transition hover:bg-[#fff8ec] disabled:cursor-not-allowed disabled:opacity-60"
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
                    onClick={handleAppleRegister}
                    disabled={loading || googleLoading}
                    className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#e6d9ca] bg-white px-5 py-3.5 text-sm font-bold text-[#51463a] transition hover:bg-[#fff8ec] disabled:cursor-not-allowed disabled:opacity-60"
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
                    onClick={handlePhoneRegister}
                    disabled={loading || googleLoading}
                    className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#e6d9ca] bg-white px-5 py-3.5 text-sm font-bold text-[#51463a] transition hover:bg-[#fff8ec] disabled:cursor-not-allowed disabled:opacity-60"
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

            {message && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-[#ead9b9] bg-[#fff8ec] p-3 text-sm leading-6 text-[#80520a]"
              >
                {message}
              </div>
            )}

            {errorMessage && !settings.email_enabled && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-700"
              >
                {errorMessage}
              </div>
            )}

            <div className="mt-7 text-center">
              <p className="text-sm text-[#746b61]">
                Tayari una akaunti?
                <Link
                  href="/login"
                  className="ml-1 font-bold text-[#d88a08] hover:text-[#292622]"
                >
                  Ingia hapa
                </Link>
              </p>
            </div>

            <div className="mt-8 border-t border-[#eee4d9] pt-5 text-center">
              <Link
                href="/"
                className="text-xs font-semibold text-[#746b61] transition hover:text-[#d88a08]"
              >
                ← Rudi kwenye SELBU MARKET
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
