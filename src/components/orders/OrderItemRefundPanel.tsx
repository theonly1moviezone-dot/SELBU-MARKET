"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type RefundRequest = {
  id: string;
  request_reference: string;
  reason_code: string;
  explanation: string;
  refund_method: "selbu_wallet" | "mobile_money";
  item_refund_amount: number | string;
  request_status: string;
  auto_process_at: string | null;
  recovery_required: boolean;
  recovery_note: string | null;
  processed_at: string | null;
  created_at: string;
};

type Props = {
  orderItemId: string;
  itemStatus: string;
  orderStatus: string;
  estimatedAmount: number;
};

const reasons = [
  { value: "changed_mind", label: "Nimebadili mawazo" },
  { value: "wrong_order", label: "Nimepokea/kuagiza bidhaa isiyo sahihi" },
  { value: "seller_delivery_delay", label: "Kuchelewa kwa seller au delivery" },
  { value: "product_seller_issue", label: "Tatizo la bidhaa au maelezo yake" },
  { value: "payment_pricing_problem", label: "Tatizo la bei au malipo" },
  { value: "other", label: "Sababu nyingine" },
];

const statusLabels: Record<string, string> = {
  countdown_active: "Countdown ya refund inaendelea",
  return_review_required: "Inahitaji ukaguzi wa return",
  mobile_money_pending_provider: "Inasubiri Mobile Money provider",
  wallet_credited: "Refund imeongezwa kwenye SELBU Wallet",
  mobile_money_refunded: "Mobile Money refund imethibitishwa",
  rejected: "Ombi limekataliwa",
};

const money = (value: number) =>
  new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 0,
  }).format(value);

export default function OrderItemRefundPanel({
  orderItemId,
  itemStatus,
  orderStatus,
  estimatedAmount,
}: Props) {
  const [request, setRequest] = useState<RefundRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason] = useState("product_seller_issue");
  const [explanation, setExplanation] = useState("");
  const [method, setMethod] = useState<"selbu_wallet" | "mobile_money">("selbu_wallet");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now());

  const loadRequest = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from("order_item_refund_requests")
      .select("id, request_reference, reason_code, explanation, refund_method, item_refund_amount, request_status, auto_process_at, recovery_required, recovery_note, processed_at, created_at")
      .eq("order_item_id", orderItemId)
      .neq("request_status", "rejected")
      .maybeSingle();

    if (queryError) throw queryError;
    setRequest((data as RefundRequest | null) ?? null);
  }, [orderItemId]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        await loadRequest();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia taarifa za refund.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    const refresh = window.setInterval(() => {
      if (active) void loadRequest().catch(() => undefined);
    }, 15000);
    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, [orderItemId, loadRequest]);

  useEffect(() => {
    if (request?.request_status !== "countdown_active" || !request.auto_process_at) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [request?.request_status, request?.auto_process_at]);

  const remaining = useMemo(() => {
    if (!request?.auto_process_at) return 0;
    return Math.max(0, Math.ceil((new Date(request.auto_process_at).getTime() - now) / 1000));
  }, [request?.auto_process_at, now]);

  const eligibleOrder = ["paid", "processing", "shipped", "delivered"].includes(orderStatus);
  const eligibleItem = ["pending", "processing", "shipped", "delivered"].includes(itemStatus);
  const canRequest = eligibleOrder && eligibleItem && !request;

  async function submitRequest() {
    const trimmed = explanation.trim();
    if (trimmed.length < 10 || trimmed.length > 1000 || (reason === "other" && trimmed.length < 20)) {
      setError("Eleza sababu kwa herufi 10 hadi 1,000. Kwa sababu nyingine, angalau herufi 20.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const { data, error: rpcError } = await supabase.rpc("submit_order_item_refund_request", {
        p_order_item_id: orderItemId,
        p_reason_code: reason,
        p_explanation: trimmed,
        p_refund_method: method,
      });
      if (rpcError) throw rpcError;
      if (!data || data.success !== true) throw new Error("Ombi halikuthibitishwa na mfumo.");
      setMessage("Ombi lako limepokelewa na kurekodiwa.");
      setShowForm(false);
      setExplanation("");
      await loadRequest();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kutuma ombi la refund.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border border-[#eadfce] bg-[#fffdf9] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-bold text-[#292622]">Refund ya bidhaa hii</h4>
          <p className="mt-1 text-xs text-[#777168]">Unaweza kuomba refund ya bidhaa hii bila kughairi bidhaa nyingine kwenye oda.</p>
        </div>
        <span className="text-sm font-bold text-[#9a6200]">{money(estimatedAmount)}</span>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      {loading ? <p className="mt-3 text-sm text-[#777168]">Inakagua refund...</p> : request ? (
        <div className="mt-4 rounded-lg border border-[#eadfce] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black">{statusLabels[request.request_status] ?? request.request_status}</p>
            <span className="text-xs text-[#777168]">{request.request_reference}</span>
          </div>
          <p className="mt-2 text-sm text-[#625d55]">{request.explanation}</p>
          <p className="mt-2 text-xs text-[#777168]">
            Njia: {request.refund_method === "selbu_wallet" ? "SELBU Wallet" : "Mobile Money"} • Kiasi: {money(Number(request.item_refund_amount))}
          </p>
          {request.request_status === "countdown_active" && (
            <div className="mt-3 rounded-lg bg-amber-50 p-3">
              <p className="text-xs font-bold text-amber-900">Muda uliobaki kabla mfumo haujachakata ombi</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-amber-950">
                {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
              </p>
              <p className="mt-1 text-xs text-amber-800">Muda rasmi unasimamiwa na database. Ukifika sifuri, worker itachakata ombi. Hali itajisasisha yenyewe.</p>
            </div>
          )}
          {request.request_status === "mobile_money_pending_provider" && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Dakika 15 zimeisha. Ombi linasubiri kuunganishwa na kuthibitishwa na provider wa Mobile Money; fedha hazijatumwa bado.</p>
          )}
          {request.request_status === "return_review_required" && (
            <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">Bidhaa hii imefika hatua ya ukaguzi wa return. Refund ya moja kwa moja imesimamishwa hadi hatua ya return ikamilike.</p>
          )}
          {request.request_status === "wallet_credited" && (
            <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Kiasi kimeongezwa kwenye SELBU Wallet. Angalia salio na ledger kwenye Payment Center.</p>
          )}
          {request.recovery_required && <p className="mt-3 text-xs font-semibold text-amber-800">{request.recovery_note || "Seller anatakiwa kuratibu kurejesha mzigo uliokuwa safarini."}</p>}
          {request.processed_at && <p className="mt-2 text-xs text-[#777168]">Imeshughulikiwa: {new Date(request.processed_at).toLocaleString("sw-TZ")}</p>}
        </div>
      ) : canRequest ? (
        <>
          {!showForm ? (
            <button type="button" onClick={() => setShowForm(true)} className="mt-4 rounded-xl border border-[#dca13c] px-4 py-2.5 text-sm font-bold text-[#855500] hover:bg-[#fff3dc]">
              Omba refund ya bidhaa hii
            </button>
          ) : (
            <div className="mt-4 space-y-3">
              <label className="block text-sm font-semibold text-[#292622]">
                Sababu ya refund
                <select value={reason} onChange={event => setReason(event.target.value)} className="mt-1 w-full rounded-lg border border-[#e9e1d4] bg-white p-3 font-normal">
                  {reasons.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold text-[#292622]">
                Eleza tatizo
                <textarea value={explanation} onChange={event => setExplanation(event.target.value)} rows={3} maxLength={1000} placeholder="Eleza kwa uwazi kwa nini unaomba refund..." className="mt-1 w-full rounded-lg border border-[#e9e1d4] bg-white p-3 font-normal" />
              </label>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Unataka refund ipitie njia gani?</legend>
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#e9e1d4] bg-white p-3 text-sm">
                  <input type="radio" name={`refund-method-${orderItemId}`} checked={method === "selbu_wallet"} onChange={() => setMethod("selbu_wallet")} className="mt-1" />
                  <span><strong>SELBU Wallet</strong><span className="block text-xs text-[#777168]">Credit ya ndani ya SELBU itaongezwa baada ya countdown na uthibitisho wa malipo.</span></span>
                </label>
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#e9e1d4] bg-white p-3 text-sm">
                  <input type="radio" name={`refund-method-${orderItemId}`} checked={method === "mobile_money"} onChange={() => setMethod("mobile_money")} className="mt-1" />
                  <span><strong>Mobile Money</strong><span className="block text-xs text-[#777168]">Baada ya dakika 15, ombi litasubiri provider. Uhamisho halisi haupatikani mpaka provider aunganishwe.</span></span>
                </label>
              </fieldset>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={saving} onClick={() => void submitRequest()} className="rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{saving ? "Inatuma..." : "Tuma ombi la refund"}</button>
                <button type="button" disabled={saving} onClick={() => setShowForm(false)} className="rounded-xl border border-[#e9e1d4] px-4 py-3 text-sm font-semibold">Ghairi</button>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="mt-3 text-xs text-[#777168]">Refund ya bidhaa hii haiwezi kuombwa katika hali ya sasa.</p>
      )}
    </section>
  );
}
