"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Booking = { id: string; service_id: string; buyer_id: string; provider_id: string; scheduled_at: string; service_price_snapshot: number; advance_amount_snapshot: number; status: string; payment_status: string; buyer_received_at: string | null };
type Message = { id: string; sender_id: string | null; message: string; is_system: boolean; created_at: string };
type Contacts = { buyer_phone: string; provider_contact: string };

export default function ServiceBookingChatPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const bookingId = params.id;
  const [userId, setUserId] = useState("");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [contacts, setContacts] = useState<Contacts | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) { router.replace("/login"); return; }
    setUserId(auth.user.id);
    const { data, error: bookingError } = await supabase.from("service_bookings")
      .select("id, service_id, buyer_id, provider_id, scheduled_at, service_price_snapshot, advance_amount_snapshot, status, payment_status, buyer_received_at")
      .eq("id", bookingId).maybeSingle();
    if (bookingError || !data) { setError("Booking haijapatikana au huna ruhusa ya kuiona."); setLoading(false); return; }
    setBooking(data as Booking);
    if (data.payment_status === "paid" && !data.buyer_received_at) {
      const [{ data: messageRows, error: messageError }, { data: contactRows }] = await Promise.all([
        supabase.from("service_booking_messages").select("id, sender_id, message, is_system, created_at").eq("booking_id", bookingId).order("created_at", { ascending: true }),
        supabase.rpc("get_service_booking_contacts_v1", { p_booking_id: bookingId }),
      ]);
      if (messageError) setError("Chat haikuweza kupakiwa.");
      setMessages((messageRows ?? []) as Message[]);
      const contact = Array.isArray(contactRows) ? contactRows[0] : contactRows;
      if (contact) setContacts(contact as Contacts);
    } else {
      setMessages([]);
      setContacts(null);
    }
    setLoading(false);
  }, [bookingId, router]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!booking || !draft.trim()) return;
    setSending(true); setError("");
    const { error: insertError } = await supabase.from("service_booking_messages").insert({ booking_id: booking.id, sender_id: userId, message: draft.trim(), is_system: false });
    if (insertError) setError("Ujumbe haukutumwa. Hakikisha malipo yamethibitishwa na chat bado iko wazi.");
    else { setDraft(""); await load(); }
    setSending(false);
  }

  async function markReceived() {
    if (!booking) return;
    setActionBusy(true); setError("");
    const { data, error: rpcError } = await supabase.rpc("mark_service_booking_received_v1", { p_booking_id: booking.id });
    if (rpcError || !data) setError(rpcError?.message ?? "Booking haikuweza kufungwa.");
    else { setNotice("Umethibitisha kupokea huduma. Chat na mawasiliano sasa yamefungwa."); await load(); }
    setActionBusy(false);
  }

  async function requestRefund() {
    if (!booking || !window.confirm("Una uhakika unataka kuripoti tatizo na kuomba refund review?")) return;
    setActionBusy(true); setError("");
    const { data, error: rpcError } = await supabase.rpc("request_service_booking_refund_v1", { p_booking_id: booking.id });
    if (rpcError || !data) setError(rpcError?.message ?? "Ombi la refund halikupokelewa.");
    else { setNotice("Ombi la refund review limerekodiwa. SELBU Customer Care itahitaji kulikagua."); await load(); }
    setActionBusy(false);
  }

  if (loading) return <main className="min-h-screen bg-[#faf8f4] p-10 text-center text-sm text-[#777168]">Inapakia booking...</main>;
  if (!booking) return <main className="min-h-screen bg-[#faf8f4] p-8 text-center">{error || "Booking haipatikani."}<p><Link href="/services" className="mt-4 inline-block font-bold text-[#a66c09]">Rudi huduma</Link></p></main>;
  const isBuyer = booking.buyer_id === userId;
  const isPaid = booking.payment_status === "paid";
  const chatOpen = isPaid && !booking.buyer_received_at;

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Link href={isBuyer ? "/account" : "/seller/services/bookings"} className="text-sm font-bold text-[#8a8175]">← Rudi nyuma</Link>
        <div className="mt-5 rounded-2xl border border-[#e9e1d4] bg-white p-5">
          <p className="text-[10px] font-black uppercase tracking-wide text-[#a66c09]">SERVICE BOOKING</p>
          <h1 className="mt-2 text-xl font-black">Booking #{booking.id.slice(0,8).toUpperCase()}</h1>
          <p className="mt-2 text-sm text-[#777168]">{new Date(booking.scheduled_at).toLocaleString("sw-TZ",{dateStyle:"full",timeStyle:"short"})}</p>
          <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-[#faf8f4] p-3"><p className="text-[10px] text-[#8a8175]">Bei ya huduma</p><p className="mt-1 font-black">TSh {Number(booking.service_price_snapshot).toLocaleString("en-TZ")}</p></div><div className="rounded-xl bg-[#fff7e9] p-3"><p className="text-[10px] text-[#8a8175]">Advance</p><p className="mt-1 font-black">TSh {Number(booking.advance_amount_snapshot).toLocaleString("en-TZ")}</p></div></div>
          <p className="mt-4 text-xs font-bold">Hali: {booking.status === "pending_provider_approval" ? "Inasubiri mtoa huduma akubali" : booking.status === "awaiting_payment" ? "Imekubaliwa · Inasubiri malipo" : booking.status === "paid" ? "Malipo yamethibitishwa" : booking.status === "completed" ? "Imekamilika" : booking.status === "disputed" ? "Inaombewa ukaguzi wa refund" : booking.status}</p>
        </div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

        {!isPaid && booking.status === "awaiting_payment" && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">Mtoa huduma amekubali muda wako. Malipo ya advance yatafunguliwa baada ya payment provider ya SELBU kuunganishwa na kuthibitishwa. Hatutachukulia booking hii kuwa imelipiwa kabla ya uthibitisho wa provider.</div>}
        {!isPaid && booking.status === "pending_provider_approval" && <div className="mt-5 rounded-xl bg-[#fff7e9] p-4 text-sm text-[#775c2f]">Ombi lako limetumwa. Subiri mtoa huduma athibitishe tarehe na muda.</div>}
        {chatOpen && <section className="mt-5 rounded-2xl border border-[#e9e1d4] bg-white p-5">
          <div className="flex flex-wrap justify-between gap-2"><h2 className="font-black">Chat ya booking</h2><span className="rounded-full bg-green-50 px-3 py-1 text-[10px] font-black text-green-700">IMEFUNGULIWA</span></div>
          {contacts && <div className="mt-3 rounded-xl bg-[#f1f8f2] p-3 text-xs leading-6 text-[#356342]"><p><strong>Simu ya mnunuzi:</strong> {contacts.buyer_phone}</p><p><strong>Simu ya mtoa huduma:</strong> {contacts.provider_contact}</p></div>}
          <div className="mt-4 max-h-[420px] space-y-3 overflow-y-auto rounded-xl bg-[#faf8f4] p-3">{messages.map(message=><div key={message.id} className={message.is_system ? "mx-auto max-w-[95%] rounded-xl bg-[#fff4df] p-3 text-center text-xs leading-5 text-[#775c2f]" : message.sender_id===userId ? "ml-auto max-w-[85%] rounded-xl bg-[#292622] p-3 text-sm text-white" : "mr-auto max-w-[85%] rounded-xl border border-[#e9e1d4] bg-white p-3 text-sm"}>{message.message}<p className="mt-1 text-[9px] opacity-60">{new Date(message.created_at).toLocaleString("sw-TZ")}</p></div>)}</div>
          <form onSubmit={sendMessage} className="mt-3 flex gap-2"><input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={2000} placeholder="Andika ujumbe..." className="min-w-0 flex-1 rounded-xl border border-[#e9e1d4] px-4 py-3 text-sm" /><button type="submit" disabled={sending || !draft.trim()} className="rounded-xl bg-[#e79508] px-4 py-3 text-sm font-black text-white disabled:opacity-50">{sending ? "..." : "Tuma"}</button></form>
          {isBuyer && <div className="mt-5 flex flex-wrap gap-2 border-t border-[#f0ebe3] pt-4"><button type="button" disabled={actionBusy} onClick={()=>void markReceived()} className="rounded-xl bg-green-700 px-4 py-3 text-xs font-black text-white disabled:opacity-50">Nimepokea huduma</button><button type="button" disabled={actionBusy} onClick={()=>void requestRefund()} className="rounded-xl border border-red-200 px-4 py-3 text-xs font-bold text-red-700 disabled:opacity-50">Ripoti tatizo / omba refund review</button></div>}
        </section>}
        {booking.buyer_received_at && <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">Booking imefungwa baada ya kuthibitisha kupokea huduma. Chat, mawasiliano na historia ya ujumbe zimefichwa kwa washiriki.</div>}
        {booking.status === "disputed" && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Ombi la refund review limewasilishwa. Hili si refund ya moja kwa moja; malipo halisi yanahitaji provider na ukaguzi wa SELBU.</div>}
      </div>
    </main>
  );
}
