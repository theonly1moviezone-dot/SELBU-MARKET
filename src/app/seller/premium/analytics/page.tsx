"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchSellerOrderItems, isSellerSaleItem, sellerMoney, type SellerOrderItem } from "@/lib/seller-dashboard";
import { ArrowLeft, BarChart3, Download, Eye, MousePointerClick, ShoppingCart, ShoppingBag, ShieldAlert } from "lucide-react";

type Subscription = { starts_at: string | null; expires_at: string | null; status: string };

function exportCsv(rows: Array<{ product: string; paidItems: number; quantity: number; value: number }>) {
  const header = ["Product", "Paid line items", "Quantity", "Seller amount TZS"];
  const body = rows.map(row => [row.product, row.paidItems, row.quantity, row.value]);
  const csv = [header, ...body].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "selbu-premium-sales-performance.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function PremiumAnalyticsPage() {
  const router = useRouter();
  const [items, setItems] = useState<SellerOrderItem[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [range, setRange] = useState("30");
  const [currentTime, setCurrentTime] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setCurrentTime(Date.now());
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login"); return; }
        const [orders, subscriptionResult] = await Promise.all([
          fetchSellerOrderItems(),
          supabase.from("premium_subscriptions").select("starts_at,expires_at,status").eq("seller_id", user.id).maybeSingle(),
        ]);
        if (subscriptionResult.error) throw subscriptionResult.error;
        if (active) {
          setItems(orders);
          setSubscription(subscriptionResult.data as Subscription | null);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia Premium analytics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  const filtered = useMemo(() => {
    const now = currentTime;
    let start = 0;
    if (range === "period" && subscription?.starts_at) start = new Date(subscription.starts_at).getTime();
    else if (range !== "all") start = now - Number(range) * 86400000;
    return items.filter(item => {
      const time = new Date(item.created_at).getTime();
      return Number.isFinite(time) && time <= now && (start === 0 || time >= start);
    });
  }, [items, range, subscription, currentTime]);

  const paidItems = filtered.filter(isSellerSaleItem);
  const verifiedOrders = new Set(paidItems.map(item => item.order_id)).size;
  const deliveredItems = paidItems.filter(item => item.status === "delivered");
  const cancelledItems = filtered.filter(item => ["cancelled", "expired"].includes((item.status ?? "").toLowerCase()));
  const refundedItems = filtered.filter(item => (item.status ?? "").toLowerCase() === "refunded");
  const deliveredValue = deliveredItems.reduce((sum, item) => sum + Number(item.seller_amount ?? 0), 0);

  const productRows = (() => {
    const map = new Map<string, { paidItems: number; quantity: number; value: number }>();
    for (const item of paidItems) {
      const current = map.get(item.product_name) ?? { paidItems: 0, quantity: 0, value: 0 };
      current.paidItems += 1;
      current.quantity += Number(item.quantity ?? 0);
      current.value += Number(item.seller_amount ?? 0);
      map.set(item.product_name, current);
    }
    return [...map.entries()]
      .map(([product, values]) => ({ product, ...values }))
      .sort((a, b) => b.value - a.value);
  })();

  const rangeLabel = range === "period"
    ? "Current membership period (from recorded activation date)"
    : range === "all" ? "All available order history"
      : `Last ${range} days`;

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-7 text-[#292622] sm:px-7 md:py-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/seller/premium" className="inline-flex items-center gap-2 text-sm font-semibold text-[#827b72] hover:text-[#a36b05]"><ArrowLeft size={16} /> Rudi Premium Membership</Link>
        <header className="my-7 flex flex-wrap items-end justify-between gap-4">
          <div><p className="flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-[#a36b05]"><BarChart3 size={16} /> PREMIUM SELLER</p><h1 className="mt-2 text-3xl font-black">YOUR PREMIUM PERFORMANCE</h1><p className="mt-2 text-sm text-[#777168]">Takwimu za oda halisi za bidhaa zako. Hizi siyo uthibitisho kwamba mauzo yalisababishwa na Premium.</p></div>
          <select value={range} onChange={event => setRange(event.target.value)} className="h-11 rounded-xl border border-[#e9e1d4] bg-white px-3 text-sm font-semibold">
            <option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="period">Membership period</option><option value="all">All history</option>
          </select>
        </header>
        <p className="mb-5 text-xs text-[#827b72]">Kipindi: {rangeLabel}</p>
        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><div className="flex items-center justify-between"><p className="text-sm text-[#777168]">Verified paid orders</p><ShoppingBag size={19} className="text-[#a36b05]" /></div><p className="mt-4 text-3xl font-black">{loading ? "…" : verifiedOrders}</p><p className="mt-1 text-xs text-[#8a8175]">Distinct orders with paid/fulfillment status</p></article>
          <article className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><div className="flex items-center justify-between"><p className="text-sm text-[#777168]">Delivered items</p><ShoppingCart size={19} className="text-emerald-700" /></div><p className="mt-4 text-3xl font-black">{loading ? "…" : deliveredItems.length}</p><p className="mt-1 text-xs text-[#8a8175]">Line items marked delivered</p></article>
          <article className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Delivered seller amount</p><p className="mt-4 text-2xl font-black">{loading ? "…" : sellerMoney(deliveredValue)}</p><p className="mt-1 text-xs text-[#8a8175]">Not a payout confirmation</p></article>
          <article className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><p className="text-sm text-[#777168]">Cancelled / refunded items</p><p className="mt-4 text-3xl font-black">{loading ? "…" : cancelledItems.length + refundedItems.length}</p><p className="mt-1 text-xs text-[#8a8175]">Cancelled/expired: {cancelledItems.length} · Refunded: {refundedItems.length}</p></article>
        </div>

        <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3"><ShieldAlert size={20} className="mt-0.5 shrink-0 text-amber-700" /><div><h2 className="font-black text-amber-950">Exposure analytics are not connected yet</h2><p className="mt-2 text-sm leading-6 text-amber-900">SELBU MARKET haijaanza kurekodi impressions, product clicks au add-to-cart events kwa mfumo wa server-verified. Kwa hiyo CTR, add-to-cart rate, conversion rate na Premium-attributed orders hazionyeshwi. Hatutengenezi namba za kubuni. Event pipeline salama na attribution vitahitaji kutekelezwa kabla ya vipimo hivyo kuonekana.</p></div></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-amber-200 bg-white/70 p-3"><div className="flex items-center gap-2 text-xs font-bold text-amber-900"><Eye size={15} /> Impressions</div><p className="mt-2 text-sm font-bold">Not collected</p></div>
            <div className="rounded-xl border border-amber-200 bg-white/70 p-3"><div className="flex items-center gap-2 text-xs font-bold text-amber-900"><MousePointerClick size={15} /> Product clicks</div><p className="mt-2 text-sm font-bold">Not collected</p></div>
            <div className="rounded-xl border border-amber-200 bg-white/70 p-3"><div className="flex items-center gap-2 text-xs font-bold text-amber-900"><ShoppingCart size={15} /> Add to cart</div><p className="mt-2 text-sm font-bold">Not collected</p></div>
          </div>
        </section>

        <section className="mt-6 overflow-hidden rounded-2xl border border-[#e9e1d4] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee7dc] p-5"><div><h2 className="font-black">Product-level sales report</h2><p className="mt-1 text-xs text-[#827b72]">Bidhaa zenye oda zilizolipiwa; siyo product views au Premium attribution.</p></div><button type="button" disabled={productRows.length === 0} onClick={() => exportCsv(productRows)} className="inline-flex items-center gap-2 rounded-xl border border-[#e9d1aa] px-4 py-2.5 text-xs font-bold text-[#875500] hover:bg-[#fff7e9] disabled:cursor-not-allowed disabled:opacity-40"><Download size={15} /> Export CSV</button></div>
          {loading ? <p className="p-10 text-center text-sm text-[#777168]">Inapakia...</p> : error ? null : productRows.length === 0 ? <p className="p-10 text-center text-sm text-[#777168]">Hakuna oda zilizolipiwa katika kipindi hiki.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-[#fafaf8] text-[#777168]"><tr><th className="p-4">Product</th><th className="p-4">Paid line items</th><th className="p-4">Quantity</th><th className="p-4">Seller amount</th></tr></thead><tbody>{productRows.map(row => <tr key={row.product} className="border-t border-[#f1ebe2]"><td className="p-4 font-semibold">{row.product}</td><td className="p-4">{row.paidItems}</td><td className="p-4">{row.quantity}</td><td className="p-4 font-semibold">{sellerMoney(row.value)}</td></tr>)}</tbody></table></div>}
        </section>
      </div>
    </main>
  );
}
