"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type AdminRefundRow = {
  id: string;
  request_reference: string;
  order_id: string;
  order_item_id: string;
  buyer_id: string;
  reason_code: string;
  explanation: string;
  refund_method: string;
  item_refund_amount: number | string;
  request_status: string;
  auto_process_at: string | null;
  recovery_required: boolean;
  recovery_note: string | null;
  created_at: string;
  product_name?: string;
};

const labels: Record<string, string> = {
  countdown_active: "Countdown inaendelea",
  return_review_required: "Inahitaji ukaguzi wa return",
  mobile_money_pending_provider: "Inasubiri provider",
  wallet_credited: "Wallet credit imekamilika",
  mobile_money_refunded: "Mobile Money imethibitishwa",
  rejected: "Limekataliwa",
};

export default function AdminItemRefundReview() {
  const [rows, setRows] = useState<AdminRefundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("needs_review");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        let query = supabase
          .from("order_item_refund_requests")
          .select("id, request_reference, order_id, order_item_id, buyer_id, reason_code, explanation, refund_method, item_refund_amount, request_status, auto_process_at, recovery_required, recovery_note, created_at")
          .order("created_at", { ascending: false })
          .limit(200);
        if (filter === "needs_review") query = query.eq("request_status", "return_review_required");
        else if (filter === "pending") query = query.in("request_status", ["countdown_active", "mobile_money_pending_provider"]);
        const { data, error: queryError } = await query;
        if (queryError) throw queryError;
        const requests = (data ?? []) as AdminRefundRow[];
        const itemIds = [...new Set(requests.map(row => row.order_item_id))];
        const { data: itemData, error: itemError } = itemIds.length
          ? await supabase.from("order_items").select("id, product_name").in("id", itemIds)
          : { data: [], error: null };
        if (itemError) throw itemError;
        const itemMap = new Map((itemData ?? []).map(row => [row.id, row.product_name]));
        if (active) setRows(requests.map(row => ({ ...row, product_name: itemMap.get(row.order_item_id) ?? "Bidhaa" })));
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia admin item refunds.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [filter]);

  return (
    <section className="mt-7 rounded-2xl border border-[#e9e1d4] bg-white p-5 md:p-6">
      <p className="text-xs font-black tracking-widest text-[#e79508]">ITEM-LEVEL REFUND DESK</p>
      <h2 className="mt-1 text-xl font-black">Ukaguzi wa refund za bidhaa</h2>
      <p className="mt-1 text-sm text-[#777168]">Hapa admin anaona maombi ya bidhaa moja moja. Maombi ya return review yanahitaji ukaguzi wa bidhaa; hakuna kitufe cha kuidhinisha malipo kwa mkono katika UI hii.</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#777168]">{rows.length} requests</p>
        <select value={filter} onChange={event => setFilter(event.target.value)} className="rounded-xl border border-[#e9e1d4] bg-white px-3 py-2 text-sm">
          <option value="needs_review">Zinazohitaji return review</option>
          <option value="pending">Countdown / provider pending</option>
          <option value="all">Maombi yote</option>
        </select>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="mt-4 text-sm text-[#777168]">Inapakia...</p> : rows.length === 0 ? (
        <p className="mt-4 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#777168]">Hakuna maombi kwenye kundi hili.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {rows.map(row => (
            <article key={row.id} className="rounded-xl border border-[#eee8df] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-black">{row.product_name}</p>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold">{labels[row.request_status] ?? row.request_status}</span>
              </div>
              <p className="mt-1 text-xs text-[#777168]">{row.request_reference} • Buyer {row.buyer_id} • Item {row.order_item_id}</p>
              <p className="mt-3 text-sm">{row.explanation}</p>
              <p className="mt-2 text-xs text-[#777168]">Kiasi: TSh {Number(row.item_refund_amount).toLocaleString("en-TZ")} • Njia: {row.refund_method}</p>
              {row.recovery_required && <p className="mt-3 rounded-lg bg-orange-50 p-3 text-sm text-orange-900">{row.recovery_note}</p>}
              <p className="mt-2 text-xs text-[#777168]">Iliombwa: {new Date(row.created_at).toLocaleString("sw-TZ")}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
