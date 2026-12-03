"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Wallet, ArrowDownLeft, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type WalletAccount = { id: string; balance: number | string; currency: string; updated_at: string };
type WalletTransaction = {
  id: string;
  amount: number | string;
  currency: string;
  balance_after: number | string;
  description: string;
  transaction_type: string;
  created_at: string;
};

const money = (amount: number) => new Intl.NumberFormat("en-TZ", {
  style: "currency", currency: "TZS", maximumFractionDigits: 0,
}).format(amount);

export default function SelbuWalletPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  const loadWallet = useCallback(async () => {
    if (!user) return;
    try {
      const [accountResult, transactionResult] = await Promise.all([
        supabase.from("selbu_wallet_accounts").select("id, balance, currency, updated_at").eq("user_id", user.id).maybeSingle(),
        supabase.from("selbu_wallet_transactions").select("id, amount, currency, balance_after, description, transaction_type, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
      ]);
      if (accountResult.error) throw accountResult.error;
      if (transactionResult.error) throw transactionResult.error;
      setAccount((accountResult.data as WalletAccount | null) ?? null);
      setTransactions((transactionResult.data ?? []) as WalletTransaction[]);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia wallet.");
    } finally {
      setBusy(false);
    }
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const fetchWallet = async () => {
      try {
        const [accountResult, transactionResult] = await Promise.all([
          supabase.from("selbu_wallet_accounts").select("id, balance, currency, updated_at").eq("user_id", user.id).maybeSingle(),
          supabase.from("selbu_wallet_transactions").select("id, amount, currency, balance_after, description, transaction_type, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
        ]);
        if (accountResult.error) throw accountResult.error;
        if (transactionResult.error) throw transactionResult.error;
        if (!active) return;
        setAccount((accountResult.data as WalletAccount | null) ?? null);
        setTransactions((transactionResult.data ?? []) as WalletTransaction[]);
        setError("");
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia wallet.");
      } finally {
        if (active) setBusy(false);
      }
    };
    void fetchWallet();
    return () => { active = false; };
  }, [user]);

  if (loading || !user) return <main className="grid min-h-screen place-items-center bg-[#fffaf4] text-sm text-[#777168]">Inapakia SELBU Wallet...</main>;

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:py-12">
      <div className="mx-auto max-w-4xl">
        <Link href="/account/payments" className="mb-7 inline-flex items-center gap-2 text-sm font-bold text-[#777168]"><ArrowLeft size={17} /> Rudi Payment Center</Link>
        <header className="mb-6 rounded-3xl bg-[#292622] p-6 text-white sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff3dc] text-[#d98b00]"><Wallet size={25} /></div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-[#f5b942]">SELBU MARKET</p>
          <h1 className="mt-2 text-3xl font-black">SELBU Wallet</h1>
          <p className="mt-2 text-sm text-[#e0d9ce]">Salio na historia ya credit za refund zilizorekodiwa ndani ya SELBU MARKET.</p>
        </header>
        <section className="rounded-3xl border border-[#eee5d8] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm text-[#777168]">Salio la sasa</p><p className="mt-2 text-3xl font-black text-[#292622]">{busy ? "..." : money(Number(account?.balance ?? 0))}</p></div>
            <button type="button" onClick={() => { setBusy(true); void loadWallet(); }} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-[#e9e1d4] px-4 py-2 text-sm font-bold disabled:opacity-50"><RefreshCw size={15} /> Sasisha</button>
          </div>
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Wallet ni salio la ndani la SELBU MARKET. Kwa sasa linaonyesha refund credits pekee; matumizi, withdrawals na kutuma Mobile Money bado hayajaunganishwa.</p>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">Imeshindikana kupakia wallet: {error}</p>}
        </section>
        <section className="mt-5 rounded-3xl border border-[#eee5d8] bg-white p-6 shadow-sm">
          <h2 className="text-xl font-black">Historia ya miamala</h2>
          {busy ? <p className="mt-5 text-sm text-[#777168]">Inapakia miamala...</p> : transactions.length === 0 ? (
            <p className="mt-5 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#777168]">Bado hakuna refund credit kwenye SELBU Wallet yako.</p>
          ) : (
            <div className="mt-4 divide-y divide-[#eee8df]">
              {transactions.map(tx => (
                <article key={tx.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex items-start gap-3"><span className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><ArrowDownLeft size={18} /></span><div><p className="font-bold">{tx.description}</p><p className="mt-1 text-xs text-[#777168]">{new Date(tx.created_at).toLocaleString("sw-TZ")}</p><p className="mt-1 text-xs text-[#777168]">Salio baada ya muamala: {money(Number(tx.balance_after))}</p></div></div>
                  <p className="font-black text-emerald-700">+{money(Number(tx.amount))}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
