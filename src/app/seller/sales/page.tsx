"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchSellerOrderItems, sellerMoney, sellerOrderStatusLabel, SELLER_PAID_ORDER_STATUSES, type SellerOrderItem } from "@/lib/seller-dashboard";

export default function SellerSalesPage() {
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
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia mauzo.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  const eligible = items.filter(item => item.status === "delivered" && SELLER_PAID_ORDER_STATUSES.has(item.order?.status ?? ""));
  const totalDelivered = eligible.reduce((sum, item) => sum + Number(item.seller_amount ?? 0), 0);
  const paidOrders = items.filter(item => SELLER_PAID_ORDER_STATUSES.has(item.order?.status ?? ""));
  const totalSales = paidOrders.reduce((sum, item) => sum + Number(item.seller_amount ?? 0), 0);

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8">
      <div className="mx-auto max-w-7xl">
        <Link href="/seller" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi Dashboard</Link>
        <header className="my-7">
          <p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p>
          <h1 className="mt-2 text-3xl font-black">Sales & Earnings</h1>
          <p className="mt-2 text-sm text-[#777168]">Takwimu zinatokana na oda zako halisi zilizohifadhiwa kwenye SELBU MARKET.</p>
        </header>
        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        <div className="grid gap-4 sm:grid-cols-3">
          <section className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Thamani ya oda zilizolipiwa</p><p className="mt-3 text-2xl font-black">{loading ? "..." : sellerMoney(totalSales)}</p></section>
          <section className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Thamani ya bidhaa zilizopokelewa</p><p className="mt-3 text-2xl font-black text-emerald-700">{loading ? "..." : sellerMoney(totalDelivered)}</p></section>
          <section className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Vipengele vya oda zilizolipiwa</p><p className="mt-3 text-2xl font-black">{loading ? "..." : paidOrders.length}</p></section>
        </div>
        <section className="mt-6 overflow-hidden rounded-2xl border border-[#e9e1d4] bg-white">
          <div className="border-b border-[#eee7dc] p-5"><h2 className="font-black">Historia ya mauzo</h2></div>
          {loading ? <p className="p-10 text-center text-sm text-[#777168]">Inapakia mauzo...</p> : error ? null : paidOrders.length === 0 ? <div className="p-12 text-center"><h3 className="font-bold">Bado hakuna mauzo yaliyolipiwa</h3><p className="mt-2 text-sm text-[#777168]">Mauzo yataonekana hapa baada ya oda za bidhaa zako kuthibitishwa kuwa zimelipiwa.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-[#fafaf8] text-[#777168]"><tr><th className="p-4">Oda</th><th className="p-4">Bidhaa</th><th className="p-4">Idadi</th><th className="p-4">Sehemu yako</th><th className="p-4">Hali</th><th className="p-4">Tarehe</th></tr></thead><tbody>{paidOrders.map(item => <tr key={item.id} className="border-t border-[#f1ebe2]"><td className="p-4 font-semibold">{item.order?.order_number ?? "—"}</td><td className="p-4">{item.product_name}</td><td className="p-4">{item.quantity}</td><td className="p-4 font-semibold">{sellerMoney(Number(item.seller_amount ?? 0))}</td><td className="p-4">{sellerOrderStatusLabel(item.status)}</td><td className="p-4">{new Date(item.created_at).toLocaleDateString("sw-TZ")}</td></tr>)}</tbody></table></div>}
        </section>
        <p className="mt-4 text-xs leading-5 text-[#827b72]">Thamani hizi ni hesabu za bidhaa kwa mujibu wa oda. Hazimaanishi kuwa fedha zimehamishwa kwenda kwenye akaunti yako; malipo ya wauzaji bado yanahitaji payment provider na rekodi zake rasmi.</p>
      </div>
    </main>
  );
}
