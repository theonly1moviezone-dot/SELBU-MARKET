"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type RefundRow = {
  id: string;
  request_reference: string;
  order_id: string;
  order_item_id: string;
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
  item_status?: string;
  order_number?: string;
};

const statusLabels: Record<string, string> = {
  countdown_active: "Countdown inaendelea",
  return_review_required: "Inahitaji ukaguzi wa return",
  mobile_money_pending_provider: "Inasubiri Mobile Money provider",
  wallet_credited: "Wallet refund imekamilika",
  mobile_money_refunded: "Mobile Money refund imethibitishwa",
  rejected: "Limekataliwa",
};

const money = (value: number) => new Intl.NumberFormat("en-TZ", {
  style: "currency", currency: "TZS", maximumFractionDigits: 0,
}).format(value);

export default function SellerItemRefundRequests() {
  const [rows, setRows] = useState<RefundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error: queryError } = await supabase
          .from("order_item_refund_requests")
          .select("id, request_reference, order_id, order_item_id, reason_code, explanation, refund_method, item_refund_amount, request_status, auto_process_at, recovery_required, recovery_note, created_at")
          .order("created_at", { ascending: false })
          .limit(100);
        if (queryError) throw queryError;
        const requests = (data ?? []) as RefundRow[];
        const itemIds = [...new Set(requests.map(row => row.order_item_id))];
        const orderIds = [...new Set(requests.map(row => row.order_id))];
        const [itemResult, orderResult] = await Promise.all([
          itemIds.length ? supabase.from("order_items").select("id, product_name, status").in("id", itemIds) : Promise.resolve({ data: [], error: null }),
          orderIds.length ? supabase.from("orders").select("id, order_number").in("id", orderIds) : Promise.resolve({ data: [], error: null }),
        ]);
        if (itemResult.error) throw itemResult.error;
        if (orderResult.error) throw orderResult.error;
        const itemMap = new Map((itemResult.data ?? []).map(row => [row.id, row]));
        const orderMap = new Map((orderResult.data ?? []).map(row => [row.id, row]));
        const enriched = requests.map(row => ({
          ...row,
          product_name: itemMap.get(row.order_item_id)?.product_name ?? "Bidhaa",
          item_status: itemMap.get(row.order_item_id)?.status ?? "unknown",
          order_number: orderMap.get(row.order_id)?.order_number ?? row.order_id,
        }));
        if (active) setRows(enriched);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia item refund requests.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    const interval = window.setInterval(() => { if (active) void load(); }, 30000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.clearInterval(clock);
    };
  }, []);

  return (
    <section className="mb-7 rounded-2xl border border-[#e9e1d4] bg-white p-5 md:p-6">
      <p className="text-xs font-black tracking-widest text-[#e79508]">ITEM REFUND CONTROL</p>
      <h2 className="mt-1 text-xl font-black text-[#292622]">Refund requests za bidhaa zako</h2>
      <p className="mt-1 text-sm text-[#777168]">Ombi la refund linafungwa kwenye bidhaa husika. Usijaribu kuendelea na maandalizi au kusafirisha bidhaa yenye ombi linalosubiri.</p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="mt-5 text-sm text-[#777168]">Inapakia...</p> : rows.length === 0 ? (
        <p className="mt-5 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#777168]">Hakuna item-level refund request kwa bidhaa zako.</p>
      ) : (
        <div className="mt-5 space-y-4">
          {rows.map(row => {
            const seconds = row.auto_process_at ? Math.max(0, Math.ceil((new Date(row.auto_process_at).getTime() - now) / 1000)) : 0;
            return (
              <article key={row.id} className="rounded-xl border border-[#eee8df] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="font-black">{row.product_name}</p><p className="mt-1 text-xs text-[#777168]">Oda {row.order_number} • {row.request_reference}</p></div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">{statusLabels[row.request_status] ?? row.request_status}</span>
                </div>
                <p className="mt-3 text-sm font-semibold">{money(Number(row.item_refund_amount))} • {row.refund_method === "selbu_wallet" ? "SELBU Wallet" : "Mobile Money"}</p>
                <p className="mt-2 text-sm text-[#625d55]">{row.explanation}</p>
                <p className="mt-2 text-xs text-[#777168]">Hali ya bidhaa: {row.item_status} • {new Date(row.created_at).toLocaleString("sw-TZ")}</p>
                {row.request_status === "countdown_active" && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-bold text-amber-900">Muda uliobaki: {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</p>}
                {row.recovery_required && <p className="mt-3 rounded-lg bg-orange-50 p-3 text-sm text-orange-900">{row.recovery_note || "Panga kurejesha/kuzuia mzigo uliokuwa safarini. Usiongeze bidhaa hii kwenye stock mpaka iwe imerudi na kukaguliwa."}</p>}
                {row.request_status === "return_review_required" && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">Bidhaa imefika hatua ya return review. Wasiliana na SELBU MARKET support kwa uratibu wa kurejesha na kukagua bidhaa.</p>}
                {row.request_status === "mobile_money_pending_provider" && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Countdown imeisha; refund inasubiri provider. Hakuna uhamisho wa Mobile Money uliothibitishwa bado.</p>}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
