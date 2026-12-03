"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import BrandLogo from "@/components/BrandLogo";

type Receipt = {
  id: string;
  receipt_number: string;
  order_id: string;
  order_number: string;
  buyer_name: string | null;
  buyer_email: string | null;
  buyer_phone_masked: string | null;
  provider_name: string;
  payment_method: string;
  provider_transaction_reference: string;
  amount_paid: number | string;
  currency: string;
  paid_at: string;
  generated_at: string;
  items_snapshot: Array<{
    product_name: string;
    quantity: number;
    unit_price: number | string;
    gross_amount: number | string | null;
    commission_amount: number | string | null;
  }>;
  verification_statement: string;
};

const money = (amount: number) => new Intl.NumberFormat("en-TZ", {
  style: "currency", currency: "TZS", maximumFractionDigits: 2,
}).format(amount);

export default function PaymentReceiptPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        router.replace("/login");
        return;
      }
      const { data, error: receiptError } = await supabase
        .from("marketplace_payment_receipts")
        .select("*")
        .eq("id", params.id)
        .maybeSingle();
      if (!active) return;
      if (receiptError || !data) {
        setError("Risiti haijapatikana au huna ruhusa ya kuiona. Risiti huundwa baada ya payment provider kuthibitisha malipo.");
      } else {
        setReceipt(data as Receipt);
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [params.id, router]);

  async function shareReceipt() {
    if (!receipt) return;
    const shareData = {
      title: "SELBU MARKET Payment Receipt",
      text: `Receipt ${receipt.receipt_number} • Order ${receipt.order_number} • ${money(Number(receipt.amount_paid))}`,
      url: window.location.href,
    };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch { /* User cancelled sharing. */ }
    } else {
      await navigator.clipboard.writeText(window.location.href);
      window.alert("Kiungo cha risiti kimenakiliwa.");
    }
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#fffaf4]">Inapakia risiti...</main>;
  if (error || !receipt) return (
    <main className="min-h-screen bg-[#fffaf4] p-6 text-[#292622]">
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-6">
        <p role="alert" className="text-sm text-red-700">{error || "Risiti haipatikani."}</p>
        <Link href="/account/payments" className="mt-5 inline-flex font-bold text-[#a56800]">← Rudi Malipo Yangu</Link>
      </div>
    </main>
  );

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href="/account/payments" className="text-sm font-bold text-[#777168]">← Malipo Yangu</Link>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => window.print()} className="rounded-xl bg-[#292622] px-4 py-2.5 text-sm font-bold text-white">Download / Print PDF</button>
            <button onClick={() => void shareReceipt()} className="rounded-xl bg-[#e79508] px-4 py-2.5 text-sm font-bold text-white">Share receipt</button>
          </div>
        </div>
        <article className="rounded-3xl border border-[#e9e1d4] bg-white p-6 shadow-sm sm:p-10 print:rounded-none print:border-0 print:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-5 border-b border-dashed border-[#ddd4c7] pb-6">
            <BrandLogo size="medium" showTagline />
            <div className="text-right">
              <p className="text-xs font-black tracking-[0.16em] text-[#b97900]">DIGITAL PAYMENT RECEIPT</p>
              <p className="mt-2 text-sm font-black">{receipt.receipt_number}</p>
              <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">PAYMENT VERIFIED</span>
            </div>
          </div>

          <div className="grid gap-6 border-b border-[#eee8df] py-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[#8a8175]">Buyer</p>
              <p className="mt-2 font-bold">{receipt.buyer_name || "SELBU MARKET Customer"}</p>
              {receipt.buyer_email && <p className="mt-1 text-sm text-[#777168]">{receipt.buyer_email}</p>}
              {receipt.buyer_phone_masked && <p className="mt-1 text-sm text-[#777168]">{receipt.buyer_phone_masked}</p>}
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-bold uppercase tracking-wide text-[#8a8175]">Order information</p>
              <p className="mt-2 font-bold">{receipt.order_number}</p>
              <p className="mt-1 text-sm text-[#777168]">Paid: {new Date(receipt.paid_at).toLocaleString("sw-TZ")}</p>
              <p className="mt-1 text-sm text-[#777168]">Generated: {new Date(receipt.generated_at).toLocaleString("sw-TZ")}</p>
            </div>
          </div>

          <section className="py-6">
            <h2 className="mb-4 font-black">Purchased items</h2>
            <div className="space-y-3">
              {receipt.items_snapshot.map((item, index) => (
                <div key={index} className="flex justify-between gap-4 border-b border-[#f0ebe3] pb-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-bold">{item.product_name}</p>
                    <p className="mt-1 text-[#777168]">{item.quantity} × {money(Number(item.unit_price))}</p>
                  </div>
                  <p className="shrink-0 font-bold">{money(Number(item.gross_amount ?? Number(item.unit_price) * item.quantity))}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl bg-[#faf7f1] p-5">
            <div className="flex justify-between gap-3 text-sm"><span>Payment provider</span><strong>{receipt.provider_name}</strong></div>
            <div className="mt-3 flex justify-between gap-3 text-sm"><span>Payment method</span><strong>{receipt.payment_method}</strong></div>
            <div className="mt-3 flex justify-between gap-3 text-sm"><span>Provider transaction reference</span><strong className="max-w-[55%] break-all text-right">{receipt.provider_transaction_reference}</strong></div>
            <div className="mt-4 flex justify-between gap-3 border-t border-[#e8dfd1] pt-4"><span className="font-black">Total paid ({receipt.currency})</span><strong className="text-xl font-black text-[#b97900]">{money(Number(receipt.amount_paid))}</strong></div>
          </section>

          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
            {receipt.verification_statement}
          </div>
          <p className="mt-5 text-center text-xs text-[#8a8175]">Receipt ID: {receipt.id}</p>
        </article>
      </div>
      <style jsx global>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          body { background: white !important; }
        }
      `}</style>
    </main>
  );
}
