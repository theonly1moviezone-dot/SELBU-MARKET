"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bot, Plus, Send, Sparkles, UserRound } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";

type Message = { role: "user" | "assistant"; content: string };
const suggestions = [
  "SELBU MARKET inafanyaje kazi?",
  "Ninawezaje kufuatilia oda yangu?",
  "Nifanye nini kama nina tatizo la malipo?",
  "Ninawezaje kubadilisha anwani yangu?",
];

export default function SelbuCustomerAIPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Habari! Mimi ni SELBU AI. Naweza kukusaidia kuelewa matumizi ya SELBU MARKET, bidhaa, oda, malipo, delivery na akaunti yako. Niambie unahitaji msaada gani." }
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (!loading && !user) router.replace("/login"); }, [loading, user, router]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, sending]);

  function newConversation() {
    setMessages([{ role: "assistant", content: "Mazungumzo mapya yameanza. Ni swali gani unalo kuhusu SELBU MARKET?" }]);
    setInput("");
    setError("");
  }

  async function sendMessage(event?: FormEvent<HTMLFormElement>, suggested?: string) {
    event?.preventDefault();
    const text = (suggested ?? input).trim();
    if (!text || sending) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: messages.slice(-8).map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success || typeof data.reply !== "string") {
        throw new Error(data.error || "SELBU AI haikuweza kujibu kwa sasa.");
      }
      setMessages((current) => [...current, { role: "assistant", content: data.reply }]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Hitilafu imetokea. Jaribu tena.";
      setError(message);
      setMessages((current) => [...current, { role: "assistant", content: "Samahani, sijapata jibu kwa sasa. Tafadhali jaribu tena baada ya muda." }]);
    } finally {
      setSending(false);
    }
  }

  if (loading || !user) return <main className="grid min-h-screen place-items-center bg-[#fffaf4]">Inapakia SELBU AI...</main>;

  return (
    <main className="flex min-h-screen flex-col bg-[#fffaf4] text-[#292622]">
      <header className="sticky top-0 z-20 border-b border-[#eee5d8] bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/account/support" aria-label="Rudi Customer Care" className="rounded-xl border border-[#eee5d8] p-2 hover:bg-[#fff8eb]"><ArrowLeft size={18}/></Link>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#292622] text-[#f5b942]"><Bot size={24}/></div>
            <div className="min-w-0"><p className="font-black">SELBU AI Assistant</p><p className="text-xs text-[#777168]">Msaada wa SELBU MARKET</p></div>
          </div>
          <button type="button" onClick={newConversation} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#fff3dc] px-3 py-2.5 text-xs font-black text-[#9a6500] sm:text-sm"><Plus size={16}/> Mazungumzo mapya</button>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4">
        <div className="py-6 text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#292622] text-[#f5b942]"><Sparkles size={27}/></div><h1 className="mt-3 text-xl font-black">Karibu kwenye SELBU AI</h1><p className="mt-1 text-sm text-[#777168]">Uliza swali lako. AI hutumia taarifa zilizothibitishwa inapopatikana.</p></div>

        <div className="flex-1 space-y-4 pb-6">
          {messages.map((message, index) => <div key={index} className={`flex items-start gap-3 ${message.role === "user" ? "flex-row-reverse" : ""}`}>
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${message.role === "user" ? "bg-[#f5b942] text-[#292622]" : "bg-[#292622] text-[#f5b942]"}`}>{message.role === "user" ? <UserRound size={17}/> : <Bot size={18}/>}</div>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm sm:max-w-[78%] ${message.role === "user" ? "rounded-tr-sm bg-[#292622] text-white" : "rounded-tl-sm border border-[#eee5d8] bg-white text-[#39342e]"}`}>{message.content}</div>
          </div>)}
          {sending && <div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#292622] text-[#f5b942]"><Bot size={18}/></div><div className="rounded-2xl border border-[#eee5d8] bg-white px-4 py-3 text-sm text-[#777168]">SELBU AI inafikiria...</div></div>}
          <div ref={bottomRef}/>
        </div>

        {messages.length <= 1 && <div className="mb-5 grid gap-2 sm:grid-cols-2">{suggestions.map((item) => <button key={item} type="button" onClick={() => sendMessage(undefined, item)} disabled={sending} className="rounded-xl border border-[#eee5d8] bg-white p-3 text-left text-sm font-semibold text-[#655d52] transition hover:border-[#e79508] hover:bg-[#fffaf0] disabled:opacity-50">{item}</button>)}</div>}
        {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={sendMessage} className="sticky bottom-0 -mx-4 border-t border-[#eee5d8] bg-[#fffaf4]/95 px-4 py-4 backdrop-blur">
          <div className="mx-auto flex max-w-4xl items-end gap-2 rounded-2xl border border-[#e8dfd1] bg-white p-2 shadow-sm focus-within:border-[#e79508]">
            <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} rows={1} maxLength={2000} placeholder="Andika swali lako hapa..." className="max-h-32 min-h-11 flex-1 resize-y bg-transparent px-3 py-3 text-sm outline-none" />
            <button type="submit" disabled={sending || !input.trim()} aria-label="Tuma ujumbe" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e79508] text-white transition hover:bg-[#cf8100] disabled:opacity-40"><Send size={18}/></button>
          </div>
          <p className="mt-2 text-center text-[11px] text-[#a39b90]">Usishiriki password au taarifa nyeti. SELBU AI inaweza kukosea; thibitisha taarifa muhimu kwenye akaunti yako.</p>
        </form>
      </section>
    </main>
  );
}
