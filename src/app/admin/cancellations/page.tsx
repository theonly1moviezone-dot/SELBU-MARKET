"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import AdminItemRefundReview from "@/components/admin/AdminItemRefundReview";

type RequestRow = {
  id: string;
  request_reference: string;
  order_id: string;
  buyer_id: string;
  reason_code: string;
  explanation: string;
  order_stage: string;
  request_status: string;
  decision_reason: string;
  seller_response: string | null;
  admin_response: string | null;
  created_at: string;
};

const reasons: Record<string, string> = {
  changed_mind: "Nimebadili mawazo",
  wrong_order: "Oda si sahihi",
  seller_delivery_delay: "Kuchelewa kwa seller/delivery",
  product_seller_issue: "Tatizo la bidhaa au seller",
  payment_pricing_problem: "Tatizo la malipo/bei",
  other: "Sababu nyingine",
};

export default function AdminCancellationsPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("open");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadRows = useCallback(async (): Promise<RequestRow[]> => {
    const query = supabase
      .from("order_cancellation_requests")
      .select("id, request_reference, order_id, buyer_id, reason_code, explanation, order_stage, request_status, decision_reason, seller_response, admin_response, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    const { data, error: queryError } = filter === "open"
      ? await query.in("request_status", ["under_review", "return_refund_required", "auto_approved_refund_pending"])
      : await query;
    if (queryError) throw queryError;
    return (data ?? []) as RequestRow[];
  }, [filter]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) { router.replace("/login"); return; }
        const { data: admin, error: adminError } = await supabase
          .from("marketplace_admins")
          .select("user_id")
          .eq("user_id", auth.user.id)
          .maybeSingle();
        if (adminError) throw adminError;
        if (!admin) { setAuthorized(false); return; }
        if (!active) return;
        setAuthorized(true);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kufungua admin requests.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    async function refreshRows() {
      try {
        const nextRows = await loadRows();
        if (active) setRows(nextRows);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia maombi.");
      }
    }
    void refreshRows();
    return () => { active = false; };
  }, [loadRows, authorized]);

  async function decide(id: string, decision: "approve_refund" | "reject") {
    const explanation = notes[id]?.trim() ?? "";
    if (explanation.length < 10 || explanation.length > 1000) {
      setError("Eleza uamuzi kwa herufi 10 hadi 1,000.");
      return;
    }
    setSavingId(id);
    setError("");
    setMessage("");
    try {
      const { error: rpcError } = await supabase.rpc("admin_decide_order_cancellation_request", {
        p_request_id: id,
        p_decision: decision,
        p_explanation: explanation,
      });
      if (rpcError) throw rpcError;
      setMessage(decision === "approve_refund"
        ? "Ombi limeidhinishwa kwa hatua ya refund processing. Refund haijatekelezwa."
        : "Ombi limekataliwa kwa maelezo yaliyorekodiwa. Buyer anaweza ku-appeal.");
      setRows(await loadRows());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kuhifadhi uamuzi.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="text-sm font-bold text-[#777168]">← SELBU MARKET</Link>
        <header className="my-7">
          <p className="text-xs font-black tracking-widest text-[#e79508]">ADMIN CENTER</p>
          <h1 className="mt-2 text-3xl font-black">Cancellation & Refund Review</h1>
          <p className="mt-2 text-sm text-[#777168]">Uamuzi wa admin ni wa request pekee. Refund inahitaji uthibitisho tofauti wa payment provider.</p>
        </header>
        {loading ? <p>Inapakia...</p> : !authorized ? (
          <div className="rounded-2xl border border-red-200 bg-white p-6">
            <h2 className="font-black">Access denied</h2>
            <p className="mt-2 text-sm text-[#777168]">Akaunti hii haijaongezwa kwenye allow-list ya marketplace administrators.</p>
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#777168]">{rows.length} requests</p>
              <select value={filter} onChange={event => setFilter(event.target.value)} className="rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm">
                <option value="open">Open requests</option>
                <option value="all">All requests</option>
              </select>
            </div>
            {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {message && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
            <div className="space-y-4">
              {rows.map(row => (
                <article key={row.id} className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
                  <div className="flex flex-wrap justify-between gap-3">
                    <div><h2 className="font-black">{row.request_reference}</h2><p className="mt-1 text-xs text-[#827b72]">Order {row.order_id} • Buyer {row.buyer_id}</p></div>
                    <span className="h-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold">{row.request_status.replaceAll("_", " ").toUpperCase()}</span>
                  </div>
                  <p className="mt-3 text-xs font-bold uppercase tracking-wide text-[#9a6200]">{reasons[row.reason_code] ?? row.reason_code} • {row.order_stage.replaceAll("_", " ")}</p>
                  <p className="mt-2 text-sm leading-6">{row.explanation}</p>
                  {row.seller_response && <p className="mt-3 rounded-xl bg-[#faf7f1] p-3 text-sm"><strong>Seller response:</strong> {row.seller_response}</p>}
                  {row.admin_response && <p className="mt-3 rounded-xl bg-[#faf7f1] p-3 text-sm"><strong>Previous admin note:</strong> {row.admin_response}</p>}
                  {["under_review", "return_refund_required", "auto_approved_refund_pending"].includes(row.request_status) && (
                    <div className="mt-4 border-t border-[#eee8df] pt-4">
                      <label htmlFor={`admin-note-${row.id}`} className="text-sm font-bold">Uamuzi na maelezo</label>
                      <textarea id={`admin-note-${row.id}`} value={notes[row.id] ?? ""} onChange={event => setNotes(current => ({...current, [row.id]: event.target.value}))} maxLength={1000} rows={2} placeholder="Eleza sababu ya kuidhinisha refund processing au kukataa..." className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-2 text-sm" />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button disabled={savingId === row.id} onClick={() => void decide(row.id, "approve_refund")} className="rounded-lg bg-[#e79508] px-4 py-2 text-xs font-black text-white disabled:opacity-50">APPROVE REFUND REVIEW</button>
                        <button disabled={savingId === row.id} onClick={() => void decide(row.id, "reject")} className="rounded-lg border border-red-200 px-4 py-2 text-xs font-black text-red-700 disabled:opacity-50">REJECT WITH REASON</button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
              {rows.length === 0 && <div className="rounded-2xl bg-white p-8 text-center text-sm text-[#777168]">Hakuna request kwenye filter hii.</div>}
            </div>
          </>
        )}
        {authorized && <AdminItemRefundReview />}
      </div>
    </main>
  );
}
