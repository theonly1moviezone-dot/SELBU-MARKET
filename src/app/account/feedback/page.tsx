
"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MessageSquareText,
  Send,
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

type FeedbackRow = {
  id: string;
  message: string;
  status: "new" | "reviewed" | "resolved";
  created_at: string;
};

const statusLabels: Record<FeedbackRow["status"], string> = {
  new: "Imepokelewa",
  reviewed: "Inapitiwa",
  resolved: "Imeshughulikiwa",
};

export default function FeedbackPage() {
  const { user, loading } = useAuth();

  const [message, setMessage] = useState("");
  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  // Pakia historia ya maoni ya mtumiaji.
  useEffect(() => {
    if (loading || !user) return;

    let cancelled = false;

    supabase
      .from("customer_feedback")
      .select("id,message,status,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data, error: queryError }) => {
        if (cancelled) return;

        if (queryError) {
          console.error("FEEDBACK HISTORY ERROR:", queryError);
          setError("Imeshindikana kupakia historia ya maoni yako.");
        } else {
          setItems((data ?? []) as FeedbackRow[]);
        }

        setItemsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loading, user]);

  // Kazi ya kusasisha historia kwa kubonyeza kitufe.
  const loadFeedback = useCallback(async () => {
    if (!user) return;

    setItemsLoading(true);
    setError("");

    const { data, error: queryError } = await supabase
      .from("customer_feedback")
      .select("id,message,status,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (queryError) {
      console.error("FEEDBACK HISTORY ERROR:", queryError);
      setError("Imeshindikana kupakia historia ya maoni yako.");
    } else {
      setItems((data ?? []) as FeedbackRow[]);
    }

    setItemsLoading(false);
  }, [user]);

  // Tuma maoni kupitia Supabase RPC.
  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSuccess("");
    setError("");

    const cleanMessage = message.trim();

    if (cleanMessage.length < 10 || cleanMessage.length > 3000) {
      setError("Maoni yanapaswa kuwa na herufi 10 hadi 3000.");
      return;
    }

    setSending(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "customer_feedback_submit_v1",
        {
          p_message: cleanMessage,
        }
      );

      if (rpcError) throw rpcError;

      if (!data) {
        throw new Error("Feedback submission did not return a receipt.");
      }

      setMessage("");
      setSuccess(
        "Asante! Maoni yako yamepokelewa na kuhifadhiwa salama."
      );

      await loadFeedback();
    } catch (cause) {
      console.error("FEEDBACK SUBMISSION ERROR:", cause);

      const messageText =
        cause instanceof Error ? cause.message : "";

      setError(
        messageText.toLowerCase().includes("limit")
          ? "Umetuma maoni mara nyingi ndani ya muda mfupi. Tafadhali jaribu tena baadaye."
          : "Maoni hayakutumika. Tafadhali hakikisha umeingia kisha ujaribu tena."
      );
    } finally {
      setSending(false);
    }
  }

  // Hali ya kuingia kwenye akaunti.
  if (loading || !user) {
    return (
      <main className="min-h-[60vh] bg-[#fffaf4] px-4 py-16 text-center text-[#292622]">
        <p className="font-semibold">
          {loading
            ? "Inapakia..."
            : "Tafadhali ingia kwenye akaunti yako."}
        </p>

        {!loading && (
          <Link
            className="mt-4 inline-block font-bold text-[#bd7900] underline"
            href="/login"
          >
            Ingia
          </Link>
        )}
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#766f65] hover:text-[#bd7900]"
        >
          <ArrowLeft size={17} />
          Rudi kwenye Akaunti
        </Link>

        {/* Kichwa cha ukurasa */}
        <section className="mt-5 rounded-3xl bg-[#292622] p-6 text-white shadow-sm sm:p-8">
          <div className="flex items-center gap-3 text-[#f5b942]">
            <MessageSquareText size={25} />

            <span className="text-xs font-black uppercase tracking-[0.16em]">
              SELBU MARKET · CUSTOMER VOICE
            </span>
          </div>

          <h1 className="mt-4 text-2xl font-black sm:text-3xl">
            Share Your Feedback
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#e2dbd0]">
            Maoni yako yanatusaidia kuboresha SELBU MARKET. Tuambie
            unachokipenda, changamoto ulizokutana nazo, au maboresho
            unayotamani kuyaona.
          </p>
        </section>

        {/* Fomu ya kutuma maoni */}
        <form
          onSubmit={submitFeedback}
          className="mt-6 rounded-3xl border border-[#eee5d8] bg-white p-5 shadow-sm sm:p-7"
        >
          <label
            htmlFor="feedback-message"
            className="block text-sm font-extrabold"
          >
            Andika maoni yako
          </label>

          <textarea
            id="feedback-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            minLength={10}
            maxLength={3000}
            required
            rows={7}
            placeholder="Tuambie kuhusu uzoefu wako wa kutumia SELBU MARKET, maboresho unayopendekeza au kitu unachopenda..."
            className="mt-3 w-full resize-y rounded-2xl border border-[#ded6ca] bg-[#fffdfa] p-4 text-sm leading-6 text-[#292622] outline-none transition placeholder:text-[#9b9388] focus:border-[#e79508] focus:ring-4 focus:ring-[#e79508]/10"
          />

          <div className="mt-2 flex justify-between gap-3 text-xs text-[#8b8378]">
            <span>Herufi 10–3000</span>

            <span aria-live="polite">
              {message.trim().length}/3000
            </span>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          {success && (
            <p
              role="status"
              className="mt-4 flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800"
            >
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={sending || message.trim().length < 10}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white transition hover:bg-[#c98200] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {sending ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Send size={17} />
            )}

            {sending ? "Inatuma..." : "Send Feedback"}
          </button>

          <p className="mt-3 text-xs leading-5 text-[#8b8378]">
            Unaweza kutuma hadi maoni 5 ndani ya dakika 10. Maoni
            yako yataonekana kwenye historia yako binafsi.
          </p>
        </form>

        {/* Historia ya maoni */}
        <section className="mt-8">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#bd7900]">
                YOUR FEEDBACK
              </p>

              <h2 className="mt-1 text-xl font-black">
                Maoni uliyowahi kutuma
              </h2>
            </div>

            <button
              type="button"
              onClick={() => void loadFeedback()}
              disabled={itemsLoading}
              className="text-xs font-bold text-[#bd7900] underline disabled:opacity-50"
            >
              Sasisha
            </button>
          </div>

          {itemsLoading ? (
            <p className="mt-4 text-sm text-[#777168]">
              Inapakia historia...
            </p>
          ) : items.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-[#ded6ca] bg-white p-6 text-center text-sm text-[#777168]">
              Bado hujatuma maoni.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-[#eee5d8] bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#fff3dc] px-3 py-1 text-xs font-bold text-[#8d5c00]">
                      {statusLabels[item.status]}
                    </span>

                    <time
                      className="text-xs text-[#8b8378]"
                      dateTime={item.created_at}
                    >
                      {new Date(item.created_at).toLocaleString("sw-TZ")}
                    </time>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[#49443d]">
                    {item.message}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
