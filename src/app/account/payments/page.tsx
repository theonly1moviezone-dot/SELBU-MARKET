"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ClipboardList, CreditCard, ReceiptText } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type RefundRow = {
  id: string;
  order_id: string;
  provider_name: string;
  provider_refund_reference: string;
  amount: number | string;
  currency: string;
  verified_at: string;
};

type ReceiptRow = {
  id: string;
  receipt_number: string;
  order_id: string;
  order_number: string;
  provider_name: string;
  payment_method: string;
  provider_transaction_reference: string;
  amount_paid: number | string;
  currency: string;
  paid_at: string;
};

const money = (amount: number) => new Intl.NumberFormat("en-TZ", {
  style: "currency", currency: "TZS", maximumFractionDigits: 2,
}).format(amount);

export default function AccountPaymentsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [receiptsLoading, setReceiptsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadReceipts() {
      const [receiptResult, refundResult] = await Promise.all([
        supabase
          .from("marketplace_payment_receipts")
          .select("id, receipt_number, order_id, order_number, provider_name, payment_method, provider_transaction_reference, amount_paid, currency, paid_at")
          .eq("buyer_id", user!.id)
          .order("paid_at", { ascending: false })
          .limit(100),
        supabase
          .from("marketplace_refund_transactions")
          .select("id, order_id, provider_name, provider_refund_reference, amount, currency, verified_at")
          .eq("buyer_id", user!.id)
          .order("verified_at", { ascending: false })
          .limit(100),
      ]);
      if (!active) return;
      if (receiptResult.error) setError(receiptResult.error.message);
      else setReceipts((receiptResult.data ?? []) as ReceiptRow[]);
      const refundError = refundResult.error;
      if (refundError) setError(current => current || refundError.message);
      else setRefunds((refundResult.data ?? []) as RefundRow[]);
      setReceiptsLoading(false);
    }
    void loadReceipts();
    return () => { active = false; };
  }, [user]);

  if (loading || !user) {
    return <main className="flex min-h-screen items-center justify-center bg-[#fffaf4]"><p className="text-sm font-semibold text-[#777168]">Inapakia taarifa za akaunti...</p></main>;
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:py-12">
      <div className="mx-auto max-w-4xl">
        <Link href="/account" className="mb-7 inline-flex items-center gap-2 text-sm font-bold text-[#777168] transition hover:text-[#bd7900]"><ArrowLeft size={17} /> Rudi Account Center</Link>
        <header className="mb-7 rounded-3xl bg-[#292622] p-6 text-white sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff3dc] text-[#d98b00]"><CreditCard size={25} /></div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-[#f5b942]">Payment Center</p>
          <h1 className="mt-2 text-3xl font-black">Malipo Yangu</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#e0d9ce]">Risiti rasmi huonekana hapa baada ya SELBU MARKET kuthibitisha malipo kupitia payment provider.</p>
        </header>

        <section className="rounded-3xl border border-[#eee5d8] bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3"><ReceiptText className="text-[#d98b00]" size={23} /><h2 className="text-xl font-black">Verified payment receipts</h2></div>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">Imeshindikana kupakia risiti: {error}</p>}
          {receiptsLoading ? <p className="mt-5 text-sm text-[#777168]">Inapakia risiti...</p> : receipts.length === 0 ? (
            <div className="mt-5 rounded-2xl bg-[#faf7f1] p-5">
              <p className="font-bold">Bado hakuna risiti iliyothibitishwa.</p>
              <p className="mt-2 text-sm leading-6 text-[#777168]">Oda zinazosubiri malipo hazitengenezi risiti ya malipo yaliyofanikiwa. Risiti itaongezwa hapa baada ya uthibitisho salama wa provider.</p>
            </div>
          ) : (
            <div className="mt-5 divide-y divide-[#eee8df]">
              {receipts.map(receipt => (
                <article key={receipt.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                  <div>
                    <p className="font-black">{receipt.receipt_number}</p>
                    <p className="mt-1 text-sm text-[#777168]">Oda {receipt.order_number} • {receipt.provider_name} / {receipt.payment_method}</p>
                    <p className="mt-1 text-xs text-[#8a8175]">{new Date(receipt.paid_at).toLocaleString("sw-TZ")} • Ref: {receipt.provider_transaction_reference}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-black">{money(Number(receipt.amount_paid))}</p>
                    <Link href={`/account/payments/receipt/${receipt.id}`} className="rounded-xl bg-[#e79508] px-3 py-2 text-xs font-black text-white">VIEW RECEIPT</Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="mt-5 rounded-3xl border border-[#eee5d8] bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-black">Verified refund confirmations</h2>
          <p className="mt-1 text-sm text-[#777168]">Refund huonekana hapa baada ya uthibitisho wa provider. Ombi lililoidhinishwa pekee si refund iliyokamilika.</p>
          {receiptsLoading ? <p className="mt-4 text-sm text-[#777168]">Inapakia...</p> : refunds.length === 0 ? (
            <p className="mt-4 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#777168]">Bado hakuna refund iliyothibitishwa.</p>
          ) : (
            <div className="mt-4 divide-y divide-[#eee8df]">
              {refunds.map(refund => (
                <article key={refund.id} className="flex flex-wrap justify-between gap-3 py-4 first:pt-0 last:pb-0">
                  <div><p className="font-bold">Order {refund.order_id}</p><p className="mt-1 text-xs text-[#827b72]">{refund.provider_name} • {refund.provider_refund_reference}</p><p className="mt-1 text-xs text-[#827b72]">{new Date(refund.verified_at).toLocaleString("sw-TZ")}</p></div>
                  <p className="font-black text-emerald-700">{money(Number(refund.amount))}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="mt-5"><Link href="/account/payments/wallet" className="relative z-20 isolate inline-flex items-center gap-2 rounded-xl bg-[#292622] px-5 py-3 text-sm font-bold !text-[#fff3dc] shadow-md ring-1 ring-[#f5b942]/40 transition-colors hover:bg-[#3b3731] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e79508]"><CreditCard size={17} /> Fungua SELBU Wallet</Link></div>

        <div className="mt-5"><Link href="/orders" className="inline-flex items-center gap-2 rounded-xl border border-[#e9e1d4] bg-white px-5 py-3 text-sm font-bold"><ClipboardList size={17} /> Angalia oda zangu <ArrowRight size={16} /></Link></div>
      </div>
    </main>
  );
}
