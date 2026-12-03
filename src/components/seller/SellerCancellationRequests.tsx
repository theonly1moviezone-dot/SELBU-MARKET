"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type SellerRequest = {
  id: string;
  request_reference: string;
  order_id: string;
  reason_code: string;
  explanation: string;
  order_stage: string;
  request_status: string;
  decision_reason: string;
  seller_response: string | null;
  created_at: string;
};

const reasonLabels: Record<string, string> = {
  changed_mind: "Nimebadili mawazo",
  wrong_order: "Oda si sahihi",
  seller_delivery_delay: "Kuchelewa kwa seller/delivery",
  product_seller_issue: "Tatizo la bidhaa au seller",
  payment_pricing_problem: "Tatizo la malipo/bei",
  other: "Sababu nyingine",
};

export default function SellerCancellationRequests() {
  const [rows, setRows] = useState<SellerRequest[]>([]);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load(): Promise<SellerRequest[]> {
    const { data, error: queryError } = await supabase
      .from("order_cancellation_requests")
      .select("id, request_reference, order_id, reason_code, explanation, order_stage, request_status, decision_reason, seller_response, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (queryError) throw queryError;
    return (data ?? []) as SellerRequest[];
  }

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const nextRows = await load();
        if (active) setRows(nextRows);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia maombi.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  async function respond(id: string) {
    const response = responses[id]?.trim() ?? "";
    if (response.length < 10 || response.length > 1000) {
      setError("Jibu liwe na herufi 10 hadi 1,000.");
      return;
    }
    setSavingId(id);
    setError("");
    setMessage("");
    try {
      const { error: rpcError } = await supabase.rpc("seller_respond_to_order_cancellation_request", {
        p_request_id: id,
        p_response: response,
      });
      if (rpcError) throw rpcError;
      setRows(await load());
      setResponses(current => ({ ...current, [id]: "" }));
      setMessage("Jibu lako limehifadhiwa kwenye historia ya ombi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kuhifadhi jibu.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="mb-7 rounded-2xl border border-[#e9e1d4] bg-white p-5 md:p-6">
      <div>
        <p className="text-xs font-bold tracking-widest text-[#e79508]">SELLER SUPPORT</p>
        <h2 className="mt-1 text-xl font-black text-[#292622]">Cancellation & Return Requests</h2>
        <p className="mt-1 text-sm text-[#777168]">Ombi litaonekana tu ikiwa linahusiana na bidhaa zako. Unaweza kutoa maelezo au ushahidi; uamuzi wa refund unabaki kwa utaratibu wa SELBU MARKET.</p>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      {loading ? <p className="mt-5 text-sm text-[#777168]">Inapakia maombi...</p> : rows.length === 0 ? (
        <p className="mt-5 rounded-xl bg-[#faf7f1] p-4 text-sm text-[#777168]">Hakuna cancellation request inayohusiana na bidhaa zako.</p>
      ) : (
        <div className="mt-5 space-y-4">
          {rows.map(row => (
            <article key={row.id} className="rounded-xl border border-[#eee8df] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-black">{row.request_reference}</p>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">{row.request_status.replaceAll("_", " ").toUpperCase()}</span>
              </div>
              <p className="mt-2 text-xs text-[#827b72]">Order ID: {row.order_id} • {new Date(row.created_at).toLocaleString("sw-TZ")}</p>
              <p className="mt-3 text-sm font-bold">{reasonLabels[row.reason_code] ?? row.reason_code}</p>
              <p className="mt-1 text-sm leading-6 text-[#625d55]">{row.explanation}</p>
              <p className="mt-2 text-xs text-[#827b72]">{row.decision_reason}</p>
              {row.seller_response && <p className="mt-3 rounded-lg bg-[#faf7f1] p-3 text-sm"><strong>Jibu lako la awali:</strong> {row.seller_response}</p>}
              {["under_review", "auto_approved_refund_pending", "return_refund_required"].includes(row.request_status) && (
                <div className="mt-4">
                  <label className="text-sm font-bold" htmlFor={`seller-cancel-${row.id}`}>Maelezo / ushahidi wako</label>
                  <textarea id={`seller-cancel-${row.id}`} rows={2} maxLength={1000} value={responses[row.id] ?? ""} onChange={event => setResponses(current => ({...current, [row.id]: event.target.value}))} placeholder="Eleza hali ya bidhaa, maandalizi au delivery..." className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-2 text-sm" />
                  <button type="button" disabled={savingId === row.id} onClick={() => void respond(row.id)} className="mt-2 rounded-lg bg-[#292622] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingId === row.id ? "Inahifadhi..." : "Tuma jibu kwa SELBU MARKET"}</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
