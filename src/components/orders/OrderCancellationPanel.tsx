"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type RequestHistoryRow = {
  id: string;
  old_status: string | null;
  new_status: string;
  note: string;
  created_at: string;
};

type RequestRow = {
  id: string;
  request_reference: string;
  reason_code: string;
  explanation: string;
  order_stage: string;
  request_status: string;
  decision_reason: string;
  seller_response: string | null;
  appeal_explanation: string | null;
  created_at: string;
};

const reasons = [
  { value: "changed_mind", label: "Nimebadili mawazo", detail: "Sihitaji tena bidhaa hii." },
  { value: "wrong_order", label: "Oda si sahihi", detail: "Bidhaa, idadi au chaguo si nilichotaka." },
  { value: "seller_delivery_delay", label: "Kuchelewa kwa seller/delivery", detail: "Oda au delivery imechelewa." },
  { value: "product_seller_issue", label: "Tatizo la bidhaa au seller", detail: "Bidhaa haipo au maelezo si sahihi." },
  { value: "payment_pricing_problem", label: "Tatizo la malipo/bei", detail: "Kuna kiasi au charge isiyo sahihi." },
  { value: "other", label: "Sababu nyingine", detail: "Sababu yangu haipo kwenye orodha." },
];

const statusLabels: Record<string, string> = {
  auto_approved_refund_pending: "IMEKUBALIWA — REFUND INASUBIRI",
  under_review: "INAKAGULIWA",
  return_refund_required: "RETURN / REFUND INAHITAJIKA",
  approved_refund_pending: "IMEKUBALIWA — REFUND INASUBIRI",
  rejected_with_reason: "IMEKATALIWA",
  refund_processing: "REFUND INACHAKATWA",
  refunded: "REFUNDI IMETHIBITISHWA",
};

export default function OrderCancellationPanel({
  orderId,
  orderStatus,
}: {
  orderId: string;
  orderStatus: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [explanation, setExplanation] = useState("");
  const [request, setRequest] = useState<RequestRow | null>(null);
  const [history, setHistory] = useState<RequestHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [appealExplanation, setAppealExplanation] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error: queryError } = await supabase
        .from("order_cancellation_requests")
        .select("id, request_reference, reason_code, explanation, order_stage, request_status, decision_reason, seller_response, appeal_explanation, created_at")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!active) return;
      if (!queryError && data) {
        setRequest(data as RequestRow);
        const { data: historyData } = await supabase
          .from("order_cancellation_request_history")
          .select("id, old_status, new_status, note, created_at")
          .eq("request_id", data.id)
          .order("created_at", { ascending: true });
        if (active) setHistory((historyData ?? []) as RequestHistoryRow[]);
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [orderId]);

  const eligible = ["paid", "processing", "shipped", "delivered"].includes(orderStatus);
  const canRequestAgain = !request || ["rejected_with_reason", "refunded"].includes(request.request_status);

  async function submit() {
    setError("");
    setMessage("");
    if (!reason) { setError("Chagua sababu ya cancellation."); return; }
    if (explanation.trim().length < 10 || explanation.trim().length > 1000) {
      setError("Maelezo yawe na herufi 10 hadi 1,000.");
      return;
    }
    if (reason === "other" && explanation.trim().length < 20) {
      setError("Kwa sababu nyingine, eleza kwa kina kidogo (angalau herufi 20).");
      return;
    }
    setSubmitting(true);
    try {
      const { data, error: rpcError } = await supabase.rpc("submit_order_cancellation_request", {
        p_order_id: orderId,
        p_reason_code: reason,
        p_explanation: explanation.trim(),
      });
      if (rpcError) throw rpcError;
      if (!data?.success) throw new Error("Ombi halikuhifadhiwa. Jaribu tena.");
      setMessage(`Ombi ${data.request_reference} limepokelewa. ${data.decision_reason}`);
      setOpen(false);
      setReason("");
      setExplanation("");
      const { data: latest } = await supabase
        .from("order_cancellation_requests")
        .select("id, request_reference, reason_code, explanation, order_stage, request_status, decision_reason, seller_response, appeal_explanation, created_at")
        .eq("id", data.request_id)
        .maybeSingle();
      if (latest) {
        setRequest(latest as RequestRow);
        const { data: historyData } = await supabase
          .from("order_cancellation_request_history")
          .select("id, old_status, new_status, note, created_at")
          .eq("request_id", latest.id)
          .order("created_at", { ascending: true });
        setHistory((historyData ?? []) as RequestHistoryRow[]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kutuma ombi.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitAppeal() {
    setError("");
    setMessage("");
    if (appealExplanation.trim().length < 10 || appealExplanation.trim().length > 1000) {
      setError("Maelezo ya appeal yawe na herufi 10 hadi 1,000.");
      return;
    }
    if (!request) return;
    setSubmitting(true);
    try {
      const { error: appealError } = await supabase.rpc("buyer_appeal_cancellation_decision", {
        p_request_id: request.id,
        p_explanation: appealExplanation.trim(),
      });
      if (appealError) throw appealError;
      setRequest({ ...request, request_status: "under_review", appeal_explanation: appealExplanation.trim() });
      setAppealExplanation("");
      setMessage("Appeal yako imewasilishwa na ombi linarudi kwenye ukaguzi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kutuma appeal.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!eligible) return null;

  return (
    <section id="order-cancellation" className="scroll-mt-24 rounded-2xl border border-[#e9e1d4] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-black text-[#292622]">Unahitaji kusitisha oda?</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#777168]">Tunaelewa mipango inaweza kubadilika. Tuma ombi na SELBU MARKET itakagua hatua halisi ya oda yako.</p>
        </div>
        {canRequestAgain && (
          <button type="button" onClick={() => { setOpen(true); setError(""); }} className="rounded-xl border border-[#e79508] px-4 py-2.5 text-sm font-black text-[#9a6200] hover:bg-[#fff7e8]">
            REQUEST ORDER CANCELLATION
          </button>
        )}
      </div>

      {loading && <p className="mt-4 text-xs text-[#827b72]">Inapakia cancellation status...</p>}

      {request && (
        <div className="mt-4 rounded-xl bg-[#faf7f1] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black">{request.request_reference}</p>
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">{statusLabels[request.request_status] ?? request.request_status}</span>
          </div>
          <p className="mt-2 text-sm text-[#625d55]">{request.decision_reason}</p>
          <p className="mt-2 text-xs text-[#827b72]">Imetumwa: {new Date(request.created_at).toLocaleString("sw-TZ")}</p>
          {request.seller_response && <p className="mt-3 border-t border-[#e8dfd1] pt-3 text-sm"><strong>Jibu la seller:</strong> {request.seller_response}</p>}
          {request.appeal_explanation && <p className="mt-3 text-sm"><strong>Appeal yako:</strong> {request.appeal_explanation}</p>}
          {history.length > 0 && (
            <div className="mt-4 border-t border-[#e8dfd1] pt-3">
              <p className="text-xs font-black uppercase tracking-wide text-[#827b72]">Request history</p>
              <ol className="mt-2 space-y-3">
                {history.map(entry => (
                  <li key={entry.id} className="border-l-2 border-[#e79508] pl-3">
                    <p className="text-xs font-bold">{entry.new_status.replaceAll("_", " ").toUpperCase()}</p>
                    <p className="mt-1 text-xs text-[#625d55]">{entry.note}</p>
                    <p className="mt-1 text-[11px] text-[#827b72]">{new Date(entry.created_at).toLocaleString("sw-TZ")}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {request.request_status === "rejected_with_reason" && (
            <div className="mt-4 border-t border-[#e8dfd1] pt-4">
              <label htmlFor={`cancel-appeal-${request.id}`} className="text-sm font-bold">Appeal this decision</label>
              <textarea id={`cancel-appeal-${request.id}`} value={appealExplanation} onChange={event => setAppealExplanation(event.target.value)} maxLength={1000} rows={2} placeholder="Eleza kwa nini unaomba uamuzi uangaliwe tena..." className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-2 text-sm" />
              <button type="button" disabled={submitting || appealExplanation.trim().length < 10} onClick={() => void submitAppeal()} className="mt-2 rounded-lg bg-[#292622] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">SUBMIT APPEAL</button>
            </div>
          )}
          <p className="mt-3 text-xs leading-5 text-[#827b72]">Ombi au kukubaliwa kwake si uthibitisho wa refund. Refund itaonekana imekamilika tu baada ya uthibitisho wa payment provider.</p>
        </div>
      )}

      {message && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      {open && (
        <div className="mt-5 rounded-2xl border border-[#eee5d8] p-4 sm:p-5">
          <h3 className="font-black">Are you sure you want to request cancellation?</h3>
          <p className="mt-1 text-sm text-[#777168]">Ombi litakaguliwa kulingana na hatua ya oda. Hakuna fedha zitakazokatwa au kurejeshwa kiotomatiki hapa.</p>

          <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-bold">Chagua sababu moja</legend>
            {reasons.map(option => (
              <label key={option.value} className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm ${reason === option.value ? "border-[#e79508] bg-[#fff8eb]" : "border-[#e9e1d4]"}`}>
                <input type="radio" name={`cancel-reason-${orderId}`} value={option.value} checked={reason === option.value} onChange={() => setReason(option.value)} className="mt-1 accent-[#e79508]" />
                <span><span className="block font-bold">{option.label}</span><span className="mt-0.5 block text-xs text-[#777168]">{option.detail}</span></span>
              </label>
            ))}
          </fieldset>

          <label htmlFor={`cancel-explanation-${orderId}`} className="mt-4 block text-sm font-bold">PLEASE TELL US MORE</label>
          <textarea id={`cancel-explanation-${orderId}`} value={explanation} onChange={event => setExplanation(event.target.value)} minLength={10} maxLength={1000} rows={3} placeholder="Briefly explain why you want to cancel this order. Include any important details that can help us resolve your request." className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-3 text-sm outline-none focus:border-[#e79508]" />
          <p className="mt-1 text-right text-xs text-[#827b72]">{explanation.length}/1000</p>

          <div className="mt-4 rounded-xl bg-[#faf7f1] p-3 text-xs leading-5 text-[#625d55]">
            <strong>Matokeo ya kifedha:</strong> Kiasi chochote cha refund na muda wake vitathibitishwa baada ya kukagua malipo na hatua ya oda. Kwa sasa provider wa malipo/refund hajaunganishwa, hivyo hatuwezi kuahidi tarehe ya kurejesha fedha.
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" disabled={submitting} onClick={() => { setOpen(false); setError(""); }} className="rounded-xl border border-[#e9e1d4] px-4 py-2.5 text-sm font-bold">KEEP MY ORDER</button>
            <button type="button" disabled={submitting || !reason || explanation.trim().length < 10} onClick={() => void submit()} className="rounded-xl bg-[#e79508] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">{submitting ? "Inatuma..." : "SUBMIT CANCELLATION REQUEST"}</button>
          </div>
        </div>
      )}
    </section>
  );
}
