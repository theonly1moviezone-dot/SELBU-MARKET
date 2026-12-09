"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingBag, Store } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function AccountModeChoiceClient({ sellerApproved }: { sellerApproved: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function choose(mode: "buyer" | "seller") {
    if (mode === "seller" && !sellerApproved) return;
    setBusy(true); setError("");
    const { error: updateError } = await supabase.rpc("account_set_active_mode_v1", { p_mode: mode });
    if (updateError) {
      setError(updateError.message);
      setBusy(false);
      return;
    }
    router.replace(mode === "seller" ? "/seller" : "/account");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffaf4] px-4 py-10">
      <section className="w-full max-w-2xl rounded-3xl border border-[#e9e1d4] bg-white p-7 shadow-sm sm:p-9">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#c27a00]">SELBU MARKET · ACCOUNT MODE</p>
        <h1 className="mt-3 text-3xl font-black text-[#292622]">Unataka kuendelea kama nani?</h1>
        <p className="mt-2 text-sm leading-6 text-[#716a60]">Akaunti yako inaweza kununua na kuuza. Chagua eneo unalotaka kufungua sasa; unaweza kubadilisha wakati mwingine.</p>
        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <button type="button" disabled={busy} onClick={()=>void choose("buyer")} className="rounded-2xl border border-[#e9e1d4] p-6 text-left transition hover:border-[#e79508] hover:bg-[#fffaf4] disabled:opacity-50">
            <ShoppingBag size={28} className="text-[#d58a08]"/>
            <span className="mt-4 block text-lg font-black text-[#292622]">Mnunuzi</span>
            <span className="mt-2 block text-sm leading-6 text-[#716a60]">Tafuta bidhaa, nunua na fuatilia oda zako.</span>
            <span className="mt-5 block text-sm font-bold text-[#9a6500]">Endelea kwenye Buyer Center →</span>
          </button>
          <button type="button" disabled={busy || !sellerApproved} onClick={()=>void choose("seller")} className="rounded-2xl border border-[#e9e1d4] p-6 text-left transition hover:border-[#e79508] hover:bg-[#fffaf4] disabled:cursor-not-allowed disabled:opacity-50">
            <Store size={28} className="text-[#d58a08]"/>
            <span className="mt-4 block text-lg font-black text-[#292622]">Muuzaji</span>
            <span className="mt-2 block text-sm leading-6 text-[#716a60]">{sellerApproved ? "Simamia bidhaa, oda na biashara yako." : "Seller dashboard itafunguliwa baada ya ombi lako kuidhinishwa."}</span>
            <span className="mt-5 block text-sm font-bold text-[#9a6500]">{sellerApproved ? "Endelea kwenye Seller Center →" : "Seller approval inasubiri"}</span>
          </button>
        </div>
        {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {busy && <p role="status" className="mt-4 text-center text-xs text-[#777168]">Tunabadilisha eneo lako...</p>}
        <Link href="/" className="mt-7 block text-center text-xs font-semibold text-[#777168] underline">Rudi mwanzo</Link>
      </section>
    </main>
  );
}
