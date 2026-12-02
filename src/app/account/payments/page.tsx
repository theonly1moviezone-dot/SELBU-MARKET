"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Clock3, ClipboardList, CreditCard } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AccountPaymentsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fffaf4]">
        <p className="text-sm font-semibold text-[#777168]">Inapakia taarifa za akaunti...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:py-12">
      <div className="mx-auto max-w-4xl">
        <Link href="/account" className="mb-7 inline-flex items-center gap-2 text-sm font-bold text-[#777168] transition hover:text-[#bd7900]">
          <ArrowLeft size={17} /> Rudi Account Center
        </Link>

        <header className="mb-7 rounded-3xl bg-[#292622] p-6 text-white sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff3dc] text-[#d98b00]">
            <CreditCard size={25} />
          </div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-[#f5b942]">Payment Center</p>
          <h1 className="mt-2 text-3xl font-black">Malipo Yangu</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#e0d9ce]">Taarifa kuhusu malipo ya oda zako.</p>
        </header>

        <section className="rounded-3xl border border-[#eee5d8] bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#fff3dc] text-[#bd7900]">
              <Clock3 size={24} />
            </div>
            <div>
              <h2 className="text-xl font-black">Payment history haijaunganishwa bado</h2>
              <p className="mt-3 text-sm leading-7 text-[#777168]">
                Historia ya miamala, njia za malipo na risiti zitaonekana hapa baada ya payment system ya SELBU MARKET kuunganishwa.
                Kwa sasa, unaweza kuangalia jumla na hali ya oda zako kupitia sehemu ya Oda Zangu.
              </p>
              <Link href="/orders" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white transition hover:bg-[#cf8100]">
                <ClipboardList size={17} /> Angalia oda zangu <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
