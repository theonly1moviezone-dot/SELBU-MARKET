
"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Save,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

export default function AccountProfilePage() {
  const { user, loading, refreshUser } = useAuth();
  const router = useRouter();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;

    let active = true;

    void Promise.resolve().then(() => {
      if (!active) return;

      const metadata = user.user_metadata ?? {};
      const full = String(metadata.full_name || metadata.name || "");
      const parts = full.trim().split(/\s+/).filter(Boolean);

      setFirstName(
        String(metadata.first_name || parts[0] || "")
      );

      setLastName(
        String(metadata.last_name || parts.slice(1).join(" ") || "")
      );

      setPhone(
        String(metadata.phone || metadata.phone_number || "")
      );

      setEmail(user.email || "");
    });

    return () => {
      active = false;
    };
  }, [user]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user) return;

    setBusy(true);
    setMessage("");
    setError("");

    const fullName = [
      firstName.trim(),
      lastName.trim(),
    ]
      .filter(Boolean)
      .join(" ");

    const { error: profileError } =
      await supabase.auth.updateUser({
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: fullName,
          phone: phone.trim(),
        },
      });

    if (profileError) {
      setError(profileError.message);
      setBusy(false);
      return;
    }

    if (
      email.trim().toLowerCase() !==
      user.email?.toLowerCase()
    ) {
      const { error: emailError } =
        await supabase.auth.updateUser({
          email: email.trim(),
        });

      if (emailError) {
        setError(
          "Wasifu umehifadhiwa, lakini ombi la kubadilisha email limeshindwa: " +
            emailError.message
        );

        await refreshUser();
        setBusy(false);
        return;
      }

      setMessage(
        "Wasifu umehifadhiwa. Angalia email mpya ili kuthibitisha mabadiliko ya barua pepe."
      );
    } else {
      setMessage(
        "Taarifa za wasifu zimehifadhiwa kikamilifu."
      );
    }

    await refreshUser();
    setBusy(false);
  }

  if (loading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        Inapakia wasifu...
      </main>
    );
  }

  const created = user.created_at
    ? new Date(user.created_at).toLocaleDateString(
        "sw-TZ",
        {
          day: "numeric",
          month: "long",
          year: "numeric",
        }
      )
    : "Haijulikani";

  const input =
    "mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm outline-none focus:border-[#e79508]";

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#777168]"
        >
          <ArrowLeft size={17} />
          Rudi Account Center
        </Link>

        <header className="my-7 rounded-3xl bg-[#292622] p-7 text-white">
          <UserRound
            size={32}
            className="text-[#f5b942]"
          />

          <p className="mt-4 text-xs font-bold tracking-widest text-[#f5b942]">
            MY PROFILE
          </p>

          <h1 className="mt-2 text-3xl font-black">
            Wasifu Wangu
          </h1>

          <p className="mt-2 text-sm text-[#d5cec3]">
            Angalia na sasisha taarifa zako binafsi.
          </p>
        </header>

        <form
          onSubmit={save}
          className="rounded-3xl border border-[#eee5d8] bg-white p-6 sm:p-8"
        >
          <div className="mb-6 flex items-center gap-3">
            <div className="rounded-xl bg-[#fff3dc] p-3 text-[#d98b00]">
              <UserRound />
            </div>

            <div>
              <h2 className="font-black">
                Taarifa binafsi
              </h2>

              <p className="text-xs text-[#777168]">
                Taarifa hizi zinahifadhiwa kwenye authenticated Supabase user metadata.
              </p>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="text-sm font-bold">
              Jina la kwanza

              <input
                className={input}
                required
                value={firstName}
                onChange={(event) =>
                  setFirstName(event.target.value)
                }
              />
            </label>

            <label className="text-sm font-bold">
              Jina la mwisho

              <input
                className={input}
                value={lastName}
                onChange={(event) =>
                  setLastName(event.target.value)
                }
              />
            </label>

            <label className="text-sm font-bold sm:col-span-2">
              Barua pepe

              <input
                className={input}
                type="email"
                required
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
              />
            </label>

            <label className="text-sm font-bold sm:col-span-2">
              Namba ya simu

              <input
                className={input}
                type="tel"
                value={phone}
                onChange={(event) =>
                  setPhone(event.target.value)
                }
                placeholder="07XXXXXXXX"
              />
            </label>
          </div>

          <div className="mt-5 flex items-center gap-3 rounded-xl bg-[#f8f6f1] p-4">
            <CalendarDays className="text-[#d98b00]" />

            <div>
              <p className="text-xs text-[#777168]">
                Tarehe ya usajili
              </p>

              <p className="text-sm font-bold">
                {created}
              </p>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          {message && (
            <p
              role="status"
              className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700"
            >
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white disabled:opacity-50"
          >
            <Save size={17} />
            {busy ? "Inahifadhi..." : "Hifadhi mabadiliko"}
          </button>

          <p className="mt-5 text-xs leading-5 text-[#8b8378]">
            Picha ya wasifu, jinsia, tarehe ya kuzaliwa na nchi hazijaongezwa hapa kwa sababu hatujathibitisha profile storage/bucket au fields zake kwenye schema iliyopo. Mabadiliko ya email yanahitaji uthibitisho kupitia Supabase Auth.
          </p>
        </form>
      </div>
    </main>
  );
}
