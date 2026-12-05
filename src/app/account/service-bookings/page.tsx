"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Booking = { id: string; service_id: string; scheduled_at: string; service_price_snapshot: number; advance_amount_snapshot: number; status: string; payment_status: string; provider_response_expires_at: string | null; payment_expires_at: string | null; created_at: string };

export default function BuyerServiceBookingsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { router.replace("/login"); return; }
      const { data, error: queryError } = await supabase.from("service_bookings")
        .select("id, service_id, scheduled_at, service_price_snapshot, advance_amount_snapshot, status, payment_status, provider_response_expires_at, payment_expires_at, created_at")
        .eq("buyer_id", auth.user.id).order("created_at", { ascending: false }).limit(100);
      if (!active) return;
      if (queryError) setError("Booking zako hazijapakiwa. Hakikisha migration ya huduma imewekwa.");
      else setRows((data ?? []) as Booking[]);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [router]);

  const label: Record<string,string> = { pending_provider_approval: "Inasubiri mtoa huduma", awaiting_payment: "Imekubaliwa · Inasubiri malipo", paid: "Imelipiwa", in_progress: "Inaendelea", completed: "Imekamilika", cancelled: "Imeghairiwa", disputed: "Inakaguliwa", refunded: "Imerejeshwa" };

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-4xl">
        <Link href="/account" className="text-sm font-bold text-[#8a8175]">← Akaunti yangu</Link>
        <h1 className="mt-5 text-3xl font-black">Booking Zangu za Huduma</h1>
        <p className="mt-2 text-sm text-[#777168]">Fuatilia maombi ya huduma, uthibitisho wa mtoa huduma na mawasiliano baada ya malipo kuthibitishwa.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {loading ? <p className="py-12 text-center text-sm text-[#777168]">Inapakia booking...</p> : rows.length===0 ? <div className="mt-6 rounded-2xl border border-dashed border-[#d8cbb8] bg-white p-10 text-center"><p className="font-black">Bado huna booking ya huduma</p><Link href="/services" className="mt-4 inline-block rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white">Tafuta huduma</Link></div> : <div className="mt-6 space-y-3">{rows.map(row=><Link key={row.id} href={`/services/bookings/${row.id}`} className="block rounded-2xl border border-[#e9e1d4] bg-white p-5 transition hover:border-[#e2b45d]"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase text-[#a66c09]">BOOKING {row.id.slice(0,8).toUpperCase()}</p><p className="mt-2 font-black">{new Date(row.scheduled_at).toLocaleString("sw-TZ",{dateStyle:"medium",timeStyle:"short"})}</p>{row.status === "pending_provider_approval" && row.provider_response_expires_at && <p className="mt-2 text-xs font-semibold text-[#a66c09]">Mtoa huduma atajibu kabla ya: {new Date(row.provider_response_expires_at).toLocaleString("sw-TZ",{dateStyle:"medium",timeStyle:"short"})}</p>}{row.status === "awaiting_payment" && row.payment_expires_at && <p className="mt-2 text-xs font-semibold text-[#a66c09]">Lipa advance kabla ya: {new Date(row.payment_expires_at).toLocaleString("sw-TZ",{dateStyle:"medium",timeStyle:"short"})}</p>}</div><span className="rounded-full bg-[#fff4df] px-3 py-1 text-[10px] font-bold text-[#875500]">{label[row.status] ?? row.status}</span></div><p className="mt-3 text-xs text-[#777168]">Bei: TSh {Number(row.service_price_snapshot).toLocaleString("en-TZ")} · Advance: TSh {Number(row.advance_amount_snapshot).toLocaleString("en-TZ")}</p><p className="mt-3 text-xs font-black text-[#a66c09]">Fungua booking →</p></Link>)}</div>}
      </div>
    </main>
  );
}
