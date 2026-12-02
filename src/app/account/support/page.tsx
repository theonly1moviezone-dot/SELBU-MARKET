"use client";

import Link from "next/link";
import { ArrowLeft, BookOpen, CircleHelp, Mail, MessageCircle, ShoppingBag } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";

export default function AccountSupportPage() {
  const { user, loading } = useAuth();
  if (loading) return <main className="grid min-h-screen place-items-center bg-[#fffaf4] text-sm text-[#777168]">Inapakia...</main>;
  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link href="/account" className="inline-flex items-center gap-2 text-sm font-bold text-[#8a6a3d] hover:text-[#bd7900]"><ArrowLeft size={16}/> Rudi kwenye akaunti</Link>
        <section className="mt-6 rounded-3xl bg-[#292622] p-7 text-white sm:p-9">
          <CircleHelp className="mb-4 text-[#f5b942]" size={34}/>
          <p className="text-xs font-bold uppercase tracking-widest text-[#f5b942]">SELBU MARKET HELP CENTER</p>
          <h1 className="mt-2 text-3xl font-black">Tunawezaje kukusaidia?</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-white/70">Chagua eneo linalohusiana na changamoto yako. Tunakuonyesha njia sahihi ya kuendelea bila kukuelekeza kwenye sehemu isiyofanya kazi.</p>
        </section>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Link href="/orders" className="rounded-2xl border border-[#eee5d8] bg-white p-5 transition hover:border-[#e79508]"><ShoppingBag className="text-[#d98b00]" size={25}/><h2 className="mt-3 font-black">Tatizo la oda</h2><p className="mt-1 text-sm text-[#777168]">Angalia oda zako na hali ya delivery.</p><span className="mt-4 inline-block text-sm font-bold text-[#bd7900]">Fungua oda →</span></Link>
          <Link href="/account/payments" className="rounded-2xl border border-[#eee5d8] bg-white p-5 transition hover:border-[#e79508]"><MessageCircle className="text-[#d98b00]" size={25}/><h2 className="mt-3 font-black">Swali kuhusu malipo</h2><p className="mt-1 text-sm text-[#777168]">Angalia taarifa ya hali ya payment system.</p><span className="mt-4 inline-block text-sm font-bold text-[#bd7900]">Fungua malipo →</span></Link>
          <Link href="/account/addresses" className="rounded-2xl border border-[#eee5d8] bg-white p-5 transition hover:border-[#e79508]"><BookOpen className="text-[#d98b00]" size={25}/><h2 className="mt-3 font-black">Anwani na delivery</h2><p className="mt-1 text-sm text-[#777168]">Simamia taarifa za mahali pa kupokea oda.</p><span className="mt-4 inline-block text-sm font-bold text-[#bd7900]">Fungua anwani →</span></Link>
          <div className="rounded-2xl border border-[#eee5d8] bg-white p-5"><Mail className="text-[#d98b00]" size={25}/><h2 className="mt-3 font-black">Wasiliana na huduma kwa wateja</h2><p className="mt-1 text-sm leading-6 text-[#777168]">Namba ya simu na barua pepe rasmi ya customer care hazijawekwa kwenye taarifa za project tulizokagua. Hatutaweka mawasiliano ya kubuni.</p><p className="mt-3 text-xs font-semibold text-[#9a6500]">Mawasiliano yataongezwa yakishathibitishwa.</p></div>
        </div>
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">Fomu ya kutuma ticket na AI Assistant bado hazijaunganishwa na backend/API. Ukurasa huu haujifanyi umetuma ombi au umeunganisha AI wakati huduma hizo hazipo.</p>
        {user && <p className="mt-5 text-center text-xs text-[#a39b90]">Umeingia kama {user.email}</p>}
      </div>
    </main>
  );
}
