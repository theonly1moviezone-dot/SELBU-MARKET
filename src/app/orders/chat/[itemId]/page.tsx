"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Lock, RefreshCw, Send } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

type Chat = { id: string; closed_at: string | null; closed_reason: string | null };
type Message = { id: string; sender_id: string | null; message_type: string; body: string; created_at: string };

export default function OrderChatPage() {
  const params = useParams<{ itemId: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [orderNumber, setOrderNumber] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setError("");
    const { data: chatData, error: chatError } = await supabase
      .from("marketplace_order_chats")
      .select("id,closed_at,closed_reason")
      .eq("order_item_id", params.itemId)
      .maybeSingle();
    if (chatError || !chatData) {
      setError(chatError?.message ?? "Mazungumzo hayajapatikana au huna ruhusa ya kuyaona.");
      setLoading(false);
      return;
    }
    setChat(chatData as Chat);
    const { data: messageData, error: messageError } = await supabase
      .from("marketplace_order_chat_messages")
      .select("id,sender_id,message_type,body,created_at")
      .eq("chat_id", chatData.id)
      .order("created_at", { ascending: true });
    if (messageError) setError(messageError.message);
    else setMessages((messageData ?? []) as Message[]);

    const { data: itemData } = await supabase
      .from("order_items")
      .select("order_id")
      .eq("id", params.itemId)
      .maybeSingle();
    if (itemData?.order_id) {
      const { data: orderData } = await supabase
        .from("orders")
        .select("order_number")
        .eq("id", itemData.order_id)
        .maybeSingle();
      if (orderData?.order_number) setOrderNumber(orderData.order_number);
    }
    setLoading(false);
  }, [user, params.itemId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { router.replace("/login"); return; }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => { active = false; };
  }, [authLoading, user, router, load]);

  useEffect(() => {
    if (!user || !chat || chat.closed_at) return;
    const timer = window.setInterval(() => { void load(); }, 12000);
    return () => window.clearInterval(timer);
  }, [user, chat, load]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !chat || chat.closed_at || sending) return;
    const body = draft.trim();
    if (!body) return;
    if (body.length > 3000) { setError("Ujumbe usizidi herufi 3,000."); return; }
    setSending(true);
    setError("");
    const { error: sendError } = await supabase
      .from("marketplace_order_chat_messages")
      .insert({ chat_id: chat.id, sender_id: user.id, message_type: "text", body });
    if (sendError) setError(sendError.message);
    else { setDraft(""); await load(); }
    setSending(false);
  }

  if (authLoading || !user || loading) return <main className="grid min-h-screen place-items-center bg-[#fffaf4] text-sm text-[#777168]">Inafungua mazungumzo ya oda...</main>;
  if (!chat) return (
    <main className="min-h-screen bg-[#fffaf4] p-6 text-[#292622]">
      <div className="mx-auto max-w-xl rounded-2xl border border-[#eee5d8] bg-white p-6">
        <Link href="/orders" className="inline-flex items-center gap-2 text-sm font-bold text-[#8a6a3d]"><ArrowLeft size={16}/> Rudi kwenye oda</Link>
        <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error || "Mazungumzo hayajapatikana."}</p>
      </div>
    </main>
  );

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-7 text-[#292622] sm:py-10">
      <div className="mx-auto max-w-3xl">
        <Link href="/orders" className="inline-flex items-center gap-2 text-sm font-bold text-[#8a6a3d]"><ArrowLeft size={16}/> Rudi kwenye oda</Link>
        <header className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#292622] p-5 text-white">
          <div><p className="text-xs font-bold tracking-widest text-[#f5b942]">SELBU ORDER CHAT</p><h1 className="mt-1 text-xl font-black">Mazungumzo ya oda {orderNumber || ""}</h1><p className="mt-1 text-xs text-white/70">Mawasiliano ya mnunuzi na seller husika pekee.</p></div>
          <button type="button" onClick={() => { setLoading(true); void load(); }} className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-xs font-bold"><RefreshCw size={14}/> Sasisha</button>
        </header>
        <section className="mt-4 overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
          <div className="max-h-[60vh] min-h-64 space-y-3 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {messages.map(message => {
              const mine = message.sender_id === user.id;
              const system = message.message_type !== "text";
              return <div key={message.id} className={system ? "mx-auto max-w-xl rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-950" : mine ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-[#292622] p-3 text-sm text-white" : "mr-auto max-w-[85%] rounded-2xl rounded-bl-sm bg-[#f5f1eb] p-3 text-sm text-[#292622]"}>
                {system && <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-amber-800">{message.message_type === "payment_receipt" ? "Verified payment receipt" : "Official SELBU message"}</p>}
                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                <p className={system ? "mt-2 text-[10px] text-amber-800/70" : mine ? "mt-2 text-right text-[10px] text-white/60" : "mt-2 text-right text-[10px] text-[#81796e]"}>{new Date(message.created_at).toLocaleString("sw-TZ", { dateStyle: "medium", timeStyle: "short" })}</p>
              </div>;
            })}
            {messages.length === 0 && <p className="py-12 text-center text-sm text-[#777168]">Bado hakuna ujumbe.</p>}
          </div>
          {chat?.closed_at ? <div className="flex items-center gap-2 border-t border-[#eee5d8] bg-[#faf7f1] p-4 text-sm font-semibold text-[#777168]"><Lock size={16}/> Mazungumzo yamefungwa kwa sababu oda imekamilika au kusitishwa.</div> : <form onSubmit={sendMessage} className="flex gap-2 border-t border-[#eee5d8] p-3 sm:p-4">
            <label className="sr-only" htmlFor="order-chat-message">Andika ujumbe</label>
            <textarea id="order-chat-message" value={draft} onChange={event => setDraft(event.target.value)} maxLength={3000} rows={2} placeholder="Andika ujumbe kuhusu oda hii..." className="min-w-0 flex-1 resize-y rounded-xl border border-[#e9e1d4] p-3 text-sm outline-none focus:border-[#e79508]" />
            <button type="submit" disabled={sending || !draft.trim()} className="inline-flex items-center gap-2 self-end rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"><Send size={16}/>{sending ? "..." : "Tuma"}</button>
          </form>}
        </section>
        <p className="mt-3 text-xs leading-5 text-[#777168]">Usitume PIN, password, OTP au taarifa za siri za malipo. SELBU haitakuomba PIN yako kupitia chat.</p>
      </div>
    </main>
  );
}
