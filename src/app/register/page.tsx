
"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import BrandLogo from "@/components/BrandLogo";

export default function RegisterPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setErrorMessage("");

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
          },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      if (data.session) {
        router.push("/seller");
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
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-700">
                  {errorMessage}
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
                className="flex h-13 w-full items-center justify-center rounded-full bg-[#e79508] px-6 text-sm font-bold text-white shadow-md transition hover:bg-[#c77e00] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? "Inatengeneza akaunti..." : "TENGENEZA AKAUNTI"}
              </button>
            </form>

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
