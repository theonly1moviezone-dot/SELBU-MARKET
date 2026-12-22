
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bot,
  X,
  Send,
  MessageCircle,
  Loader2,
  ShoppingBag,
  RotateCcw,
} from "lucide-react";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  navigation?: { route: string; page: string };
};

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Habari! Karibu SELBU MARKET. Mimi ni SELBU AI. Naweza kukusaidia kutumia SELBU, kutafuta bidhaa, kuelewa oda na malipo, na kupata taarifa za akaunti yako kulingana na ruhusa zako. Unahitaji msaada gani leo?",
};

export default function SELBUChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    WELCOME_MESSAGE,
  ]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [retryMessage, setRetryMessage] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, isSending, isOpen]);

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 150);

      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  async function handleSend(
    event?: FormEvent<HTMLFormElement>,
    messageOverride?: string
  ) {
    event?.preventDefault();

    const message = (messageOverride ?? input).trim();

    if (!message || isSending) return;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: message,
    };

    const assistantMessageId = crypto.randomUUID();
    setMessages((previous) => [
      ...previous,
      userMessage,
      { id: assistantMessageId, role: "assistant", content: "" },
    ]);
    setInput("");
    setError("");
    setRetryMessage("");
    setIsSending(true);

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream, application/json",
        },
        body: JSON.stringify({
          message,
          previousQuestion: messages.filter((item) => item.role === "user").at(-1)?.content,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "Imeshindikana kupata jibu. Tafadhali jaribu tena."
        );
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("text/event-stream")) {
        if (!response.body) throw new Error("Muunganisho wa majibu ya SELBU AI haujapatikana.");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let streamedReply = "";
        let streamError = "";
        let streamFinished = false;
        let navigation: ChatMessage["navigation"];

        const handleStreamEvent = (block: string) => {
          const data = block
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart())
            .join("\n");
          if (!data) return;

          let event: {
            type?: unknown;
            content?: unknown;
            error?: unknown;
            navigation?: { route?: unknown; page?: unknown };
          };
          try {
            event = JSON.parse(data) as typeof event;
          } catch {
            throw new Error("SELBU AI imetuma kipande cha jibu kisicho sahihi.");
          }

          if (event.type === "delta" && typeof event.content === "string") {
            streamedReply += event.content;
            setMessages((previous) => previous.map((item) =>
              item.id === assistantMessageId
                ? { ...item, content: streamedReply }
                : item
            ));
          } else if (event.type === "done") {
            streamFinished = true;
            const route = event.navigation?.route;
            const page = event.navigation?.page;
            if (
              typeof route === "string" &&
              route.startsWith("/") &&
              !route.startsWith("//") &&
              typeof page === "string"
            ) {
              navigation = { route, page };
            }
          } else if (event.type === "error") {
            streamError = typeof event.error === "string"
              ? event.error
              : "SELBU AI haikuweza kukamilisha jibu.";
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? "";
          for (const block of blocks) handleStreamEvent(block);
          if (streamError) {
            await reader.cancel();
            break;
          }
        }

        buffer += decoder.decode();
        if (buffer.trim() && !streamError) handleStreamEvent(buffer);

        if (streamError) throw new Error(streamError);
        if (!streamFinished) {
          throw new Error("Muunganisho wa SELBU AI umekatika kabla jibu halijakamilika. Jaribu tena.");
        }
        if (!streamedReply.trim()) {
          throw new Error("SELBU AI haikupata jibu kwa sasa. Tafadhali jaribu tena.");
        }

        setMessages((previous) => previous.map((item) =>
          item.id === assistantMessageId
            ? { ...item, content: streamedReply, ...(navigation ? { navigation } : {}) }
            : item
        ));
        setRetryMessage("");
      } else {
        // Keep compatibility with deterministic JSON answers and older deployments.
        const data = await response.json();
        if (!data.reply || typeof data.reply !== "string") {
          throw new Error("SELBU AI haikupata jibu kwa sasa.");
        }

        const assistantMessage: ChatMessage = {
          id: assistantMessageId,
          role: "assistant",
          content: data.reply,
          ...(data.navigation &&
          typeof data.navigation.route === "string" &&
          data.navigation.route.startsWith("/") &&
          !data.navigation.route.startsWith("//") &&
          typeof data.navigation.page === "string"
            ? { navigation: data.navigation }
            : {}),
        };

        setMessages((previous) => previous.map((item) =>
          item.id === assistantMessageId ? assistantMessage : item
        ));
        setRetryMessage("");
      }
    } catch (err) {
      setMessages((previous) => previous.filter((item) =>
        item.id !== assistantMessageId || item.content.length > 0
      ));
      const errorMessage =
        err instanceof Error
          ? err.message
          : "Kuna tatizo la mtandao. Jaribu tena.";

      setError(errorMessage);
      setRetryMessage(message);
    } finally {
      setIsSending(false);
    }
  }

  function handleReset() {
    if (isSending) return;

    setMessages([WELCOME_MESSAGE]);
    setInput("");
    setError("");
    setRetryMessage("");
  }

  return (
    <>
      {/* FLOATING CHAT BUTTON */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Fungua SELBU AI"
          className="fixed bottom-5 right-5 z-[100] flex items-center gap-3 rounded-full bg-[#292622] py-3 pl-3 pr-5 text-white shadow-2xl transition duration-300 hover:-translate-y-1 hover:bg-[#3b352d] focus:outline-none focus:ring-4 focus:ring-[#e79508]/30"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#e79508] text-white">
            <MessageCircle size={25} />
          </span>

          <span className="text-left">
            <span className="block text-sm font-black">
              SELBU AI
            </span>
            <span className="block text-xs text-[#e8dfd1]">
              Unahitaji msaada?
            </span>
          </span>

          <span className="absolute right-1 top-1 h-3 w-3 rounded-full border-2 border-[#292622] bg-green-400" />
        </button>
      )}

      {/* CHAT WINDOW */}
      {isOpen && (
        <section
          role="dialog"
          aria-label="SELBU AI Chat"
          aria-modal="false"
          className="fixed bottom-4 right-4 z-[110] flex h-[min(650px,calc(100dvh-32px))] w-[min(400px,calc(100vw-32px))] flex-col overflow-hidden rounded-3xl border border-[#eee5d8] bg-[#fffaf4] shadow-2xl"
        >
          {/* HEADER */}
          <header className="flex items-center justify-between bg-[#292622] px-5 py-4 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#e79508]">
                <Bot size={27} />
              </div>

              <div>
                <h2 className="text-base font-black">
                  SELBU AI
                </h2>

                <p className="flex items-center gap-1.5 text-xs text-[#d5cec3]">
                  <span className="h-2 w-2 rounded-full bg-green-400" />
                  Msaidizi wa SELBU MARKET
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                disabled={isSending}
                aria-label="Anza mazungumzo mapya"
                title="Anza mazungumzo mapya"
                className="rounded-lg p-2 text-[#d5cec3] transition hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                <RotateCcw size={18} />
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Funga SELBU AI"
                className="rounded-lg p-2 text-[#d5cec3] transition hover:bg-white/10 hover:text-white"
              >
                <X size={21} />
              </button>
            </div>
          </header>

          {/* CHAT INTRO */}
          <div className="border-b border-[#eee5d8] bg-white px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#777168]">
              <ShoppingBag size={15} className="text-[#e79508]" />
              Msaada wa kununua na kuuza kwa urahisi
            </div>
          </div>

          {/* MESSAGES */}
          <div
            className="flex-1 space-y-4 overflow-y-auto px-4 py-5"
            aria-live="polite"
          >
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${
                  message.role === "user"
                    ? "justify-end"
                    : "justify-start"
                }`}
              >
                {message.role === "assistant" && (
                  <div className="mr-2 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#292622] text-[#f5b942]">
                    <Bot size={18} />
                  </div>
                )}

                <div
                  className={`max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-6 ${
                    message.role === "user"
                      ? "rounded-br-md bg-[#e79508] text-white"
                      : "rounded-bl-md border border-[#eee5d8] bg-white text-[#39342d]"
                  }`}
                >
                  {message.content}
                  {message.navigation && (
                    <a
                      href={message.navigation.route}
                      className="mt-3 inline-flex items-center rounded-lg bg-[#e79508] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#cf8100]"
                    >
                      Fungua ukurasa
                    </a>
                  )}
                </div>
              </div>
            ))}

            {isSending && (
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#292622] text-[#f5b942]">
                  <Bot size={18} />
                </div>

                <div className="flex items-center gap-2 rounded-2xl border border-[#eee5d8] bg-white px-4 py-3 text-sm text-[#777168]">
                  <Loader2
                    size={16}
                    className="animate-spin text-[#e79508]"
                  />
                  SELBU AI inafikiria...
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}

                <button
                  type="button"
                  onClick={() =>
                    handleSend(undefined, retryMessage)
                  }
                  disabled={isSending || !retryMessage}
                  className="ml-2 font-bold underline"
                >
                  Jaribu tena
                </button>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* MESSAGE INPUT */}
          <form
            onSubmit={handleSend}
            className="border-t border-[#eee5d8] bg-white p-4"
          >
            <div className="flex items-center gap-2 rounded-2xl border border-[#e9dfd1] bg-[#fffaf4] p-2 transition focus-within:border-[#e79508] focus-within:ring-2 focus-within:ring-[#e79508]/10">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Andika ujumbe wako..."
                maxLength={2000}
                disabled={isSending}
                aria-label="Andika ujumbe wako"
                className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-[#292622] outline-none placeholder:text-[#a39b8e] disabled:opacity-60"
              />

              <button
                type="submit"
                disabled={!input.trim() || isSending}
                aria-label="Tuma ujumbe"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e79508] text-white transition hover:bg-[#cf8100] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send size={18} />
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between px-1">
              <p className="text-[10px] text-[#999184]">
                Inaendeshwa na SELBU AI
              </p>
              <p className="text-[10px] text-[#999184]">
                {input.length}/2000
              </p>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
