"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchSellerOrderItems, sellerMoney, isSellerSaleItem, type SellerOrderItem } from "@/lib/seller-dashboard";

type PayoutEligibility = {
  id: string;
  order_id: string;
  order_item_id: string;
  gross_amount: number | string;
  commission_amount: number | string;
  net_amount: number | string;
  eligibility_status: string;
  hold_reason: string | null;
  created_at: string;
};

export default function SellerPayoutsPage() {
  const router = useRouter();
  const [items, setItems] = useState<SellerOrderItem[]>([]);
  const [eligibility, setEligibility] = useState<PayoutEligibility[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login"); return; }

        const [orderItems, payoutResult] = await Promise.all([
          fetchSellerOrderItems(),
          supabase
            .from("seller_payout_eligibility")
            .select("id, order_id, order_item_id, gross_amount, commission_amount, net_amount, eligibility_status, hold_reason, created_at")
            .eq("seller_id", user.id)
            .order("created_at", { ascending: false })
            .limit(100),
        ]);

        if (payoutResult.error) throw payoutResult.error;
        if (active) {
          setItems(orderItems);
          setEligibility((payoutResult.data ?? []) as PayoutEligibility[]);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupata taarifa za payout.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  const deliveredValue = items.filter(item => item.status === "delivered" && isSellerSaleItem(item)).reduce((sum, item) => sum + Number(item.seller_amount ?? 0), 0);
  const awaitingReview = eligibility.filter(row => row.eligibility_status === "awaiting_financial_review");
  const onHold = eligibility.filter(row => row.eligibility_status === "on_hold");
  const awaitingReviewTotal = awaitingReview.reduce((sum, row) => sum + Number(row.net_amount ?? 0), 0);
  const onHoldTotal = onHold.reduce((sum, row) => sum + Number(row.net_amount ?? 0), 0);

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8"><div className="mx-auto max-w-5xl">
      <Link href="/seller" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi Dashboard</Link>
      <header className="my-7"><p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p><h1 className="mt-2 text-3xl font-black">Payouts</h1><p className="mt-2 text-sm text-[#777168]">Hali ya malipo yanayohusiana na mauzo yako.</p></header>
      {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <div className="mb-5"><Link href="/seller/settings/payment-methods" className="inline-flex items-center rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white">Manage payout destination</Link></div>
      <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6">
        <p className="text-sm text-[#777168]">Thamani ya bidhaa zilizothibitishwa kupokelewa</p>
        <p className="mt-3 text-3xl font-black">{loading ? "..." : sellerMoney(deliveredValue)}</p>
        <p className="mt-2 text-xs leading-5 text-[#827b72]">Hii ni jumla ya seller_amount kwa bidhaa zenye status ya delivered. Si uthibitisho wa kuwa fedha zimehamishwa au zipo tayari kutolewa.</p>
      </section>

      <section className="mt-5 rounded-2xl border border-[#e9e1d4] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black">Payout eligibility</h2>
            <p className="mt-1 text-sm text-[#777168]">Bidhaa ambazo mnunuzi amethibitisha kupokea na zimewekwa kwenye ukaguzi wa kifedha.</p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">{loading ? "..." : awaitingReview.length + " zinahitaji ukaguzi"}</span>
        </div>
        <p className="mt-4 text-2xl font-black">{loading ? "..." : sellerMoney(awaitingReviewTotal)}</p>
        <p className="mt-1 text-xs leading-5 text-[#827b72]">Jumla ya net amount inayosubiri ukaguzi wa kifedha. Hii si salio linaloweza kutolewa wala uthibitisho wa fedha kupatikana.</p>
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold text-red-900">Payout zilizosimamishwa</p><p className="text-lg font-black text-red-900">{loading ? "..." : sellerMoney(onHoldTotal)}</p></div>
          <p className="mt-1 text-xs leading-5 text-red-800">{loading ? "..." : onHold.length + " bidhaa"} zimesimamishwa kutokana na ombi linalohitaji kushughulikiwa. Hizi si fedha zilizolipwa.</p>
        </div>

        {loading ? (
          <p className="mt-5 text-sm text-[#777168]">Inapakia taarifa...</p>
        ) : eligibility.length === 0 ? (
          <p className="mt-5 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#777168]">Bado hakuna bidhaa zilizofikia hatua ya payout eligibility.</p>
        ) : (
          <div className="mt-5 divide-y divide-[#eee8de]">
            {eligibility.map(row => (
              <article key={row.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">Order item: {row.order_item_id.slice(0, 8)}</p>
                    <p className="mt-1 text-xs text-[#827b72]">{new Date(row.created_at).toLocaleString("sw-TZ")}</p>
                  </div>
                  <span className={row.eligibility_status === "on_hold" ? "rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-900" : "rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900"}>
                    {row.eligibility_status === "awaiting_financial_review" ? "Inasubiri ukaguzi" : row.eligibility_status === "on_hold" ? "Imesimamishwa — kuna ombi la refund" : row.eligibility_status}
                  </span>
                </div>
                {row.hold_reason && (
                  <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800">
                    {row.hold_reason}
                  </p>
                )}
                <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                  <div><p className="text-xs text-[#827b72]">Gross amount</p><p className="mt-1 font-bold">{sellerMoney(Number(row.gross_amount))}</p></div>
                  <div><p className="text-xs text-[#827b72]">Commission</p><p className="mt-1 font-bold">{sellerMoney(Number(row.commission_amount))}</p></div>
                  <div><p className="text-xs text-[#827b72]">Net amount</p><p className="mt-1 font-bold">{sellerMoney(Number(row.net_amount))}</p></div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h2 className="font-black text-amber-950">Payment provider haijaunganishwa bado</h2>
        <p className="mt-2 text-sm leading-6 text-amber-900">SELBU MARKET bado haijaunganishwa na mtoa huduma wa malipo ya wauzaji. Rekodi za payout eligibility ni za ufuatiliaji na ukaguzi tu; hakuna historia ya uhamisho wa fedha inayoweza kuthibitishwa. Hatutaonyesha malipo ya kubuniwa au kudai kuwa fedha zimetumwa.</p>
      </section>
      <div className="mt-5"><Link href="/seller/sales" className="inline-flex rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white">Angalia Sales & Earnings</Link></div>
    </div></main>
  );
}
