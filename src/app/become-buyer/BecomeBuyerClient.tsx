"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function BecomeBuyerClient() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function activate() {
    setBusy(true);
    setError("");
    try {
      const { error: activationError } = await supabase.rpc("account_enable_buyer_v1");
      if (activationError) {
        setError(activationError.message || "Buyer access haikuweza kuwashwa.");
        setBusy(false);
        return;
      }
      router.replace("/account");
      router.refresh();
    } catch {
      setError("Muunganisho umekatika. Hakikisha intaneti ipo kisha ujaribu tena.");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffaf4] px-4 py-10 text-[#292622]">
      <section className="w-full max-w-xl rounded-3xl border border-[#e9e1d4] bg-white p-7 shadow-sm sm:p-9">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#bd7807]">SELBU MARKET · BUYER ACTIVATION</p>
        <h1 className="mt-3 text-3xl font-black">Washa uwezo wa kununua</h1>
        <p className="mt-3 text-sm leading-7 text-[#716a60]">
          Utaongeza Buyer role kwenye akaunti hii hii. Seller profile, bidhaa,
          historia ya biashara na taarifa zako hazitafutwa. Hutahitaji email au akaunti nyingine.
        </p>
        <button type="button" onClick={() => void activate()} disabled={busy}
          className="mt-7 w-full rounded-xl bg-[#e79508] px-5 py-4 text-sm font-black text-white transition hover:bg-[#cf8100] disabled:opacity-60">
          {busy ? "Tunawasha Buyer access..." : "Become a Buyer"}
        </button>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <Link href="/" className="mt-5 block text-center text-sm font-semibold text-[#8a8175] underline">Go to Marketplace</Link>
      </section>
    </main>
  );
}
