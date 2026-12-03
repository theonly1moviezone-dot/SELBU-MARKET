"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchSellerOrderItems, sellerMoney, SELLER_PAID_ORDER_STATUSES, type SellerOrderItem } from "@/lib/seller-dashboard";

type ProductRow = { id: number; name: string | null; stock: number | null; is_active: boolean | null; status: string | null; moderation_status: string | null };

export default function SellerAnalyticsPage() {
  const router = useRouter();
  const [items, setItems] = useState<SellerOrderItem[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login"); return; }
        const [orders, productResult] = await Promise.all([
          fetchSellerOrderItems(user.id),
          supabase.from("products").select("id, name, stock, is_active, status, moderation_status").eq("seller_id", user.id),
        ]);
        if (productResult.error) throw productResult.error;
        if (active) { setItems(orders); setProducts((productResult.data ?? []) as ProductRow[]); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia analytics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  const paidItems = items.filter(item => SELLER_PAID_ORDER_STATUSES.has(item.order?.status ?? ""));
  const uniqueOrders = new Set(paidItems.map(item => item.order_id));
  const productPerformance = useMemo(() => {
    const map = new Map<string, { quantity: number; value: number }>();
    for (const item of paidItems) {
      const current = map.get(item.product_name) ?? { quantity: 0, value: 0 };
      current.quantity += item.quantity;
      current.value += Number(item.seller_amount ?? 0);
      map.set(item.product_name, current);
    }
    return [...map.entries()].map(([name, data]) => ({ name, ...data })).sort((a, b) => b.value - a.value);
  }, [items]);

  const activeProducts = products.filter(p => p.is_active && p.status === "active" && p.moderation_status === "approved" && Number(p.stock ?? 0) > 0).length;
  const deliveredValue = paidItems.filter(item => item.status === "delivered").reduce((sum, item) => sum + Number(item.seller_amount ?? 0), 0);

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8"><div className="mx-auto max-w-7xl">
      <Link href="/seller" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi Dashboard</Link>
      <header className="my-7"><p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p><h1 className="mt-2 text-3xl font-black">Business Analytics</h1><p className="mt-2 text-sm text-[#777168]">Muhtasari unaotokana na bidhaa na oda zako halisi.</p></header>
      {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Bidhaa zilizo sokoni</p><p className="mt-3 text-2xl font-black">{loading ? "..." : activeProducts}</p></section>
        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Oda zilizolipiwa</p><p className="mt-3 text-2xl font-black">{loading ? "..." : uniqueOrders.size}</p></section>
        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Thamani ya bidhaa zilizopokelewa</p><p className="mt-3 text-2xl font-black">{loading ? "..." : sellerMoney(deliveredValue)}</p></section>
      </div>
      <section className="mt-6 overflow-hidden rounded-2xl border border-[#e9e1d4] bg-white">
        <div className="border-b border-[#eee7dc] p-5"><h2 className="font-black">Utendaji wa bidhaa</h2><p className="mt-1 text-xs text-[#827b72]">Hesabu zinajumuisha oda ambazo status yake imethibitishwa kuwa imelipiwa au imeendelea baada ya malipo.</p></div>
        {loading ? <p className="p-10 text-center text-sm text-[#777168]">Inapakia analytics...</p> : error ? null : productPerformance.length === 0 ? <div className="p-12 text-center"><h3 className="font-bold">Hakuna takwimu za mauzo bado</h3><p className="mt-2 text-sm text-[#777168]">Utendaji wa bidhaa utaonekana baada ya kupata oda zilizolipiwa.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-[#fafaf8] text-[#777168]"><tr><th className="p-4">Bidhaa</th><th className="p-4">Idadi iliyouzwa</th><th className="p-4">Thamani ya mauzo</th></tr></thead><tbody>{productPerformance.map(row => <tr key={row.name} className="border-t border-[#f1ebe2]"><td className="p-4 font-semibold">{row.name}</td><td className="p-4">{row.quantity}</td><td className="p-4 font-semibold">{sellerMoney(row.value)}</td></tr>)}</tbody></table></div>}
      </section>
      <div className="mt-5 flex flex-wrap gap-3"><Link href="/seller/products" className="rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm font-bold">Simamia bidhaa</Link><Link href="/seller/orders" className="rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white">Angalia oda</Link></div>
    </div></main>
  );
}
