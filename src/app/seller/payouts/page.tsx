"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchSellerOrderItems, sellerMoney, isSellerSaleItem, type SellerOrderItem } from "@/lib/seller-dashboard";

export default function SellerPayoutsPage() {
  const router = useRouter();
  const [items, setItems] = useState<SellerOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login"); return; }
        const rows = await fetchSellerOrderItems(user.id);
        if (active) setItems(rows);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupata taarifa za mapato.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  const deliveredValue = items.filter(item => item.status === "delivered" && isSellerSaleItem(item)).reduce((sum, item) => sum + Number(item.seller_amount ?? 0), 0);

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8"><div className="mx-auto max-w-5xl">
      <Link href="/seller" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi Dashboard</Link>
      <header className="my-7"><p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p><h1 className="mt-2 text-3xl font-black">Payouts</h1><p className="mt-2 text-sm text-[#777168]">Hali ya malipo yanayohusiana na mauzo yako.</p></header>
      {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6">
        <p className="text-sm text-[#777168]">Thamani ya bidhaa zilizothibitishwa kupokelewa</p>
        <p className="mt-3 text-3xl font-black">{loading ? "..." : sellerMoney(deliveredValue)}</p>
        <p className="mt-2 text-xs leading-5 text-[#827b72]">Hii ni jumla ya seller_amount kwa bidhaa zenye status ya delivered. Si uthibitisho wa kuwa fedha zimehamishwa au zipo tayari kutolewa.</p>
      </section>
      <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h2 className="font-black text-amber-950">Payment provider haijaunganishwa bado</h2>
        <p className="mt-2 text-sm leading-6 text-amber-900">SELBU MARKET bado haijaunganishwa na mtoa huduma wa malipo ya wauzaji. Kwa hiyo hakuna historia ya payout inayoweza kuthibitishwa kwenye mfumo kwa sasa. Hatutaonyesha malipo ya kubuniwa au kudai kuwa fedha zimetumwa.</p>
      </section>
      <div className="mt-5"><Link href="/seller/sales" className="inline-flex rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white">Angalia Sales & Earnings</Link></div>
    </div></main>
  );
}
