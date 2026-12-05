"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Booking = { id: string; service_id: string; buyer_id: string; scheduled_at: string; buyer_notes: string | null; service_price_snapshot: number; advance_amount_snapshot: number; status: string; payment_status: string; provider_response_expires_at: string | null; payment_expires_at: string | null; created_at: string };

const statusLabel: Record<string, string> = {
  pending_provider_approval: "Inasubiri uthibitisho wako",
  awaiting_payment: "Imekubaliwa · Inasubiri malipo",
  paid: "Imelipiwa · Chat imefunguliwa",
  in_progress: "Huduma inaendelea",
  completed: "Imekamilika",
  cancelled: "Imeghairiwa",
  disputed: "Ina mgogoro / refund request",
  refunded: "Imerejeshwa",
};

export default function SellerServiceBookingsPage() {
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) { router.replace("/login"); return; }
    const { data, error: queryError } = await supabase.from("service_bookings")
      .select("id, service_id, buyer_id, scheduled_at, buyer_notes, service_price_snapshot, advance_amount_snapshot, status, payment_status, provider_response_expires_at, payment_expires_at, created_at")
      .eq("provider_id", auth.user.id).order("created_at", { ascending: false }).limit(100);
    if (queryError) setError("Maombi ya booking hayajapakiwa. Hakikisha migration ya huduma imewekwa.");
    else setBookings((data ?? []) as Booking[]);
    setLoading(false);
  }, [router]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function respond(bookingId: string, approve: boolean) {
    setBusyId(bookingId); setError(""); setMessage("");
    const { error: rpcError } = await supabase.rpc("respond_service_booking_v1", { p_booking_id: bookingId, p_approve: approve });
    if (rpcError) setError(rpcError.message);
    else { setMessage(approve ? "Booking imekubaliwa. Inasubiri malipo ya advance." : "Booking imekataliwa."); await load(); }
    setBusyId("");
  }

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/seller/services" className="text-sm font-bold text-[#8a8175]">← Huduma Zangu</Link>
        <h1 className="mt-5 text-3xl font-black">Maombi ya Booking</h1>
        <p className="mt-2 text-sm text-[#777168]">Thibitisha au kataa tarehe iliyoombwa na mteja. Namba za mawasiliano zinafunguliwa baada ya malipo kuthibitishwa.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
        {loading ? <p className="py-12 text-center text-sm text-[#777168]">Inapakia maombi...</p> : bookings.length === 0 ? <div className="mt-6 rounded-2xl border border-dashed border-[#d8cbb8] bg-white p-10 text-center text-sm text-[#777168]">Bado hakuna maombi ya booking.</div> : <div className="mt-6 space-y-3">{bookings.map(booking=><article key={booking.id} className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-wide text-[#a66c09]">BOOKING {booking.id.slice(0,8).toUpperCase()}</p><p className="mt-2 font-black">{new Date(booking.scheduled_at).toLocaleString("sw-TZ",{dateStyle:"medium",timeStyle:"short"})}</p><p className="mt-1 text-xs text-[#777168]">Mteja: {booking.buyer_id.slice(0,8)} · Mawasiliano yatafunguliwa baada ya malipo</p>{booking.status === "pending_provider_approval" && booking.provider_response_expires_at && <p className="mt-2 text-xs font-semibold text-[#a66c09]">Thibitisha kabla ya: {new Date(booking.provider_response_expires_at).toLocaleString("sw-TZ",{dateStyle:"medium",timeStyle:"short"})}</p>}{booking.status === "awaiting_payment" && booking.payment_expires_at && <p className="mt-2 text-xs font-semibold text-[#a66c09]">Malipo yanahitajika kabla ya: {new Date(booking.payment_expires_at).toLocaleString("sw-TZ",{dateStyle:"medium",timeStyle:"short"})}</p>}</div><span className="rounded-full bg-[#fff4df] px-3 py-1 text-[10px] font-bold text-[#875500]">{statusLabel[booking.status] ?? booking.status}</span></div>{booking.buyer_notes && <p className="mt-3 rounded-lg bg-[#faf8f4] p-3 text-sm text-[#625b53]">{booking.buyer_notes}</p>}<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#f0ebe3] pt-4"><div className="text-xs text-[#777168]">Bei: <strong className="text-[#292622]">TSh {Number(booking.service_price_snapshot).toLocaleString("en-TZ")}</strong> · Advance: <strong className="text-[#292622]">TSh {Number(booking.advance_amount_snapshot).toLocaleString("en-TZ")}</strong></div><div className="flex gap-2">{booking.status === "pending_provider_approval" && <><button type="button" disabled={busyId===booking.id} onClick={()=>void respond(booking.id,true)} className="rounded-lg bg-[#e79508] px-4 py-2 text-xs font-black text-white disabled:opacity-50">{busyId===booking.id?"Inatuma...":"Kubali booking"}</button><button type="button" disabled={busyId===booking.id} onClick={()=>void respond(booking.id,false)} className="rounded-lg border border-red-200 px-4 py-2 text-xs font-bold text-red-700 disabled:opacity-50">Kataa</button></>}{booking.payment_status==="paid" && <Link href={`/services/bookings/${booking.id}`} className="rounded-lg bg-[#292622] px-4 py-2 text-xs font-black text-white">Fungua chat</Link>}</div></div></article>)}</div>}
      </div>
    </main>
  );
}
