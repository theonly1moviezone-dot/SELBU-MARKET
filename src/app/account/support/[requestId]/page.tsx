"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Headset, MessageSquare, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";

type SupportRequest = {
  id: string;
  reference_number: string;
  subject: string;
  category: string;
  description: string;
  status: string;
  created_at: string;
};

type ConversationMessage = {
  id: string;
  sender_kind: "customer" | "staff";
  body: string;
  created_at: string;
};

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("sw-TZ", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function CustomerSupportConversationPage() {
  const params = useParams<{ requestId: string }>();
  const requestId = params.requestId;
  const router = useRouter();
  const [ticket, setTicket] = useState<SupportRequest | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    setLoading(true);
    setError("");
    if (authError || !authData.user) {
      router.replace("/login");
      setLoading(false);
      return;
    }

    const { data: request, error: requestError } = await supabase
      .from("customer_support_requests")
      .select("id,reference_number,subject,category,description,status,created_at")
      .eq("id", requestId)
      .maybeSingle();

    if (requestError || !request) {
      setError("Ombi halijapatikana au huna ruhusa ya kuliona.");
      setTicket(null);
      setLoading(false);
      return;
    }

    setTicket(request as SupportRequest);
    const { data, error: conversationError } = await supabase.rpc(
      "customer_care_customer_get_conversation_v1",
      { p_request_id: requestId },
    );
    if (conversationError) {
      setError("Imeshindikana kupakia mazungumzo. Hakikisha SQL ya Customer Care Command Center imewekwa.");
      setMessages([]);
    } else {
      setMessages((data ?? []) as ConversationMessage[]);
    }
    setLoading(false);
  }, [requestId, router]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
      return undefined;
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim() || !ticket) return;
    setSending(true);
    setError("");
    setSuccess("");
    const { error: sendError } = await supabase.rpc(
      "customer_care_customer_send_reply_v1",
      { p_request_id: ticket.id, p_body: reply.trim() },
    );
    if (sendError) {
      setError(sendError.message.includes("closed")
        ? "Ombi hili limefungwa. Fungua ombi jipya ikiwa bado unahitaji msaada."
        : "Ujumbe haukutumwa. Tafadhali jaribu tena.");
    } else {
      setReply("");
      setSuccess("Ujumbe wako umetumwa kwa Customer Care.");
      await load();
    }
    setSending(false);
  }

  const statusClass = ticket?.status === "Resolved" || ticket?.status === "Closed"
    ? "bg-emerald-100 text-emerald-800"
    : "bg-amber-100 text-amber-800";

  return (
    <main className="min-h-screen bg-[#f6f4ef] px-4 py-8 text-[#292622] sm:py-12">
      <div className="mx-auto max-w-4xl">
        <Link href="/account/support/request" className="inline-flex items-center gap-2 text-sm font-bold text-[#756b5b] hover:text-[#a16b17]">
          <ArrowLeft size={16} /> Rudi kwenye maombi yangu
        </Link>

        <header className="mt-5 overflow-hidden rounded-[28px] bg-[#28251f] p-6 text-white sm:p-8">
          <div className="flex items-center gap-3 text-[#f3bb58]">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10"><Headset size={22} /></div>
            <span className="text-xs font-black tracking-[.18em]">SELBU MARKET · CUSTOMER CARE</span>
          </div>
          <h1 className="mt-5 text-2xl font-black sm:text-3xl">Mazungumzo ya msaada</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-white/65">Fuatilia majibu ya timu ya Customer Care na utume taarifa za ziada kuhusu changamoto yako.</p>
        </header>

        {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {success && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}

        {loading ? (
          <div className="mt-6 rounded-2xl border border-[#e9e5dd] bg-white p-10 text-center text-sm text-[#777168]"><RefreshCw size={18} className="mx-auto mb-3 animate-spin" />Inapakia mazungumzo...</div>
        ) : ticket ? (
          <>
            <section className="mt-6 rounded-2xl border border-[#e9e5dd] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-black tracking-wide text-[#a16b17]">{ticket.reference_number} · {ticket.category}</p>
                  <h2 className="mt-2 text-xl font-black">{ticket.subject}</h2>
                  <p className="mt-2 text-xs text-[#81796d]">Imetumwa {dateLabel(ticket.created_at)}</p>
                </div>
                <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusClass}`}>{ticket.status}</span>
              </div>
              <div className="mt-5 rounded-xl bg-[#faf9f6] p-4">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#a16b17]">Maelezo ya awali</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#514b42]">{ticket.description}</p>
              </div>
            </section>

            <section className="mt-5 rounded-2xl border border-[#e9e5dd] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black">Ujumbe</h3>
                  <p className="mt-1 text-xs text-[#81796d]">Majibu yanayoonekana kwako kutoka kwa Customer Care.</p>
                </div>
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f8f1e4] text-[#a16b17]"><MessageSquare size={18} /></span>
              </div>

              <div className="mt-5 space-y-3">
                {messages.length === 0 ? (
                  <div className="rounded-xl bg-[#faf9f6] p-6 text-center">
                    <MessageSquare size={22} className="mx-auto text-[#a99e8d]" />
                    <p className="mt-2 text-sm font-bold">Bado hakuna majibu</p>
                    <p className="mt-1 text-xs text-[#81796d]">Timu yetu ikijibu, ujumbe utaonekana hapa.</p>
                  </div>
                ) : messages.map((item) => (
                  <article key={item.id} className={`max-w-[92%] rounded-2xl p-4 ${item.sender_kind === "customer" ? "ml-auto bg-[#28251f] text-white" : "mr-auto border border-[#e9e5dd] bg-[#faf9f6] text-[#292622]"}`}>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs font-black">{item.sender_kind === "customer" ? "Wewe" : "SELBU Customer Care"}</span>
                      <span className={`text-[10px] ${item.sender_kind === "customer" ? "text-white/55" : "text-[#8b8377]"}`}>{dateLabel(item.created_at)}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{item.body}</p>
                  </article>
                ))}
              </div>

              {ticket.status !== "Closed" ? (
                <form onSubmit={sendReply} className="mt-6 border-t border-[#eeeae4] pt-5">
                  <label htmlFor="customer-reply" className="text-sm font-bold">Ongeza ujumbe</label>
                  <textarea id="customer-reply" required minLength={1} maxLength={10000} rows={4} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Andika maelezo ya ziada au jibu la Customer Care..." className="mt-2 w-full rounded-xl border border-[#e8e3da] bg-white p-3 text-sm outline-none focus:border-[#d89a35]" />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="inline-flex items-center gap-2 text-[11px] text-[#81796d]"><ShieldCheck size={14} /> Ujumbe huu utaunganishwa na ombi lako.</p>
                    <button type="submit" disabled={sending || !reply.trim()} className="inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white disabled:opacity-40"><Send size={15} /> {sending ? "Inatuma..." : "Tuma ujumbe"}</button>
                  </div>
                </form>
              ) : (
                <p className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Ombi hili limefungwa. Ikiwa bado unahitaji msaada, tafadhali tuma ombi jipya.</p>
              )}
            </section>
          </>
        ) : (
          <div className="mt-6 rounded-2xl border border-[#e9e5dd] bg-white p-8 text-center">
            <p className="text-sm text-[#777168]">Ombi halijapatikana.</p>
            <Link href="/account/support/request" className="mt-4 inline-flex rounded-xl bg-[#28251f] px-4 py-2.5 text-sm font-bold text-white">Rudi kwenye maombi yangu</Link>
          </div>
        )}
      </div>
    </main>
  );
}
