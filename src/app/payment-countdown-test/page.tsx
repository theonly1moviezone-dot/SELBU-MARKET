"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const DEMO_DURATION_SECONDS = 30 * 60;

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function PaymentCountdownTestPage() {
  const [remainingSeconds, setRemainingSeconds] = useState(DEMO_DURATION_SECONDS);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running || remainingSeconds <= 0) return;

    const timer = window.setInterval(() => {
      setRemainingSeconds((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [running, remainingSeconds]);

  const progress = ((DEMO_DURATION_SECONDS - remainingSeconds) / DEMO_DURATION_SECONDS) * 100;
  const expired = remainingSeconds === 0;

  const resetDemo = () => {
    setRemainingSeconds(DEMO_DURATION_SECONDS);
    setRunning(true);
  };

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-10 text-[#292622]">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link href="/" className="text-sm font-semibold text-[#a66a00] hover:underline">
          ← Rudi SELBU MARKET
        </Link>

        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <p className="text-xs font-black tracking-[0.18em] text-amber-800">
            DEMO MODE — MAJARIBIO TU
          </p>
          <h1 className="mt-2 text-2xl font-black">Payment Countdown Test</h1>
          <p className="mt-2 text-sm leading-6 text-amber-950">
            Huu ni ukurasa wa majaribio pekee. Si oda halisi na hauunganishwi na malipo,
            bidhaa, stock au database ya SELBU MARKET.
          </p>
        </section>

        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6 text-center shadow-sm sm:p-8">
          <p className="text-sm font-semibold text-[#77716a]">
            Muda wa majaribio wa kulipia
          </p>

          <p
            aria-live="polite"
            className={`mt-4 text-6xl font-black tabular-nums tracking-tight sm:text-7xl ${expired ? "text-red-600" : "text-[#292622]"}`}
          >
            {formatTime(remainingSeconds)}
          </p>

          <div className="mt-6 h-3 overflow-hidden rounded-full bg-[#eee8df]">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${expired ? "bg-red-500" : "bg-[#e79508]"}`}
              style={{ width: `${progress}%` }}
            />
          </div>

          {expired ? (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
              Muda wa majaribio umeisha. Hii ni demo tu; hakuna oda iliyofutwa.
            </div>
          ) : (
            <p className="mt-5 text-sm text-[#625d55]">
              {running ? "Countdown inaendelea..." : "Countdown imesitishwa kwa muda."}
            </p>
          )}

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {!expired && (
              <button
                type="button"
                onClick={() => setRunning((value) => !value)}
                className="rounded-xl bg-[#292622] px-5 py-3 text-sm font-bold text-white hover:bg-black"
              >
                {running ? "Sitisha muda" : "Endeleza muda"}
              </button>
            )}
            <button
              type="button"
              onClick={resetDemo}
              className="rounded-xl border border-[#d8cbbb] bg-white px-5 py-3 text-sm font-bold text-[#292622] hover:bg-[#faf8f4]"
            >
              Anza upya dakika 30
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
          <h2 className="font-bold">Tunachokagua</h2>
          <ul className="mt-3 list-inside list-disc space-y-2 text-sm text-[#625d55]">
            <li>Muda unapungua kila sekunde.</li>
            <li>Kitufe cha kusitisha na kuendeleza kinafanya kazi.</li>
            <li>Muda ukiisha, ujumbe wa mwisho unaonekana.</li>
            <li>Kuanza upya kunarudisha dakika 30.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
