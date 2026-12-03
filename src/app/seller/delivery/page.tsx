"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchSellerOrderItems, sellerOrderStatusLabel, SELLER_PAID_ORDER_STATUSES, type SellerOrderItem } from "@/lib/seller-dashboard";

export default function SellerDeliveryPage() {
  const router = useRouter();
  const [items, setItems] = useState<SellerOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("active");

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
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia taarifa za usafirishaji.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  const deliveryItems = useMemo(() => items.filter(item => SELLER_PAID_ORDER_STATUSES.has(item.order?.status ?? "") && ["pending", "processing", "shipped", "delivered"].includes((item.status ?? "").toLowerCase())), [items]);
  const filtered = deliveryItems.filter(item => filter === "all" || (filter === "active" ? ["pending", "processing", "shipped"].includes((item.status ?? "").toLowerCase()) : item.status === filter));

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8">
      <div className="mx-auto max-w-7xl">
        <Link href="/seller" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi Dashboard</Link>
        <header className="my-7"><p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p><h1 className="mt-2 text-3xl font-black">Delivery Tracking</h1><p className="mt-2 text-sm text-[#777168]">Fuatilia maandalizi na usafirishaji wa bidhaa zako kwa taarifa zilizopo kwenye oda.</p></header>
        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        <section className="overflow-hidden rounded-2xl border border-[#e9e1d4] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee7dc] p-5"><h2 className="font-black">Oda za usafirishaji</h2><select value={filter} onChange={e => setFilter(e.target.value)} className="rounded-xl border border-[#e9e1d4] bg-white px-3 py-2 text-sm"><option value="active">Zinazoendelea</option><option value="all">Zote</option><option value="processing">Zinaandaliwa</option><option value="shipped">Zilizosafirishwa</option><option value="delivered">Zilizopokelewa</option></select></div>
          {loading ? <p className="p-10 text-center text-sm text-[#777168]">Inapakia taarifa...</p> : error ? null : filtered.length === 0 ? <div className="p-12 text-center"><h3 className="font-bold">Hakuna taarifa za delivery</h3><p className="mt-2 text-sm text-[#777168]">Oda zitakapoingia na kuanza kushughulikiwa, taarifa zake zitaonekana hapa.</p></div> : <div className="divide-y divide-[#eee7dc]">{filtered.map(item => <article key={item.id} className="grid gap-3 p-5 sm:grid-cols-[1.3fr_1fr_1fr] sm:items-center"><div><p className="text-xs font-semibold text-[#a66c09]">{item.order?.order_number ?? "Oda"}</p><h3 className="mt-1 font-bold">{item.product_name}</h3><p className="mt-1 text-xs text-[#827b72]">Idadi: {item.quantity}</p></div><div><span className="rounded-full bg-[#fff3dc] px-3 py-1 text-xs font-semibold text-[#8b5b13]">{sellerOrderStatusLabel(item.status)}</span><p className="mt-2 text-xs text-[#827b72]">{item.delivery_provider ? `Mtoa huduma: ${item.delivery_provider}` : "Mtoa huduma hajawekwa"}</p></div><div><p className="text-xs text-[#827b72]">Namba ya ufuatiliaji</p><p className="mt-1 break-all text-sm font-semibold">{item.tracking_number || "Bado haijawekwa"}</p></div></article>)}</div>}
        </section>
        <p className="mt-4 text-xs text-[#827b72]">Taarifa za delivery zinaonyesha tu namba na mtoa huduma waliohifadhiwa kwenye oda. SELBU haibuni tracking number wala kuthibitisha hatua ambayo haijawekwa kwenye mfumo.</p>
      </div>
    </main>
  );
}
