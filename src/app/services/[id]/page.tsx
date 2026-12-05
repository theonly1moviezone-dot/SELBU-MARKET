"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CalendarDays, MapPin, Clock3, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Service = { id: string; provider_id: string; title: string; service_category: string; description: string; location: string; price: number; advance_amount: number; duration_minutes: number };
type ServiceMedia = { id: string; media_url: string; sort_order: number };

function localDateTimeMinimum() {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export default function ServiceDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const serviceId = params.id;
  const [service, setService] = useState<Service | null>(null);
  const [media, setMedia] = useState<ServiceMedia[]>([]);
  const [scheduledAt, setScheduledAt] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error: serviceError } = await supabase.from("marketplace_services")
        .select("id, provider_id, title, service_category, description, location, price, advance_amount, duration_minutes")
        .eq("id", serviceId).eq("status", "approved").eq("is_active", true).maybeSingle();
      if (!active) return;
      if (serviceError || !data) { setError("Huduma hii haipatikani au bado haijaidhinishwa."); setLoading(false); return; }
      setService(data as Service);
      const { data: photos } = await supabase.from("marketplace_service_media").select("id, media_url, sort_order").eq("service_id", serviceId).order("sort_order", { ascending: true });
      if (active) setMedia((photos ?? []) as ServiceMedia[]);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [serviceId]);

  async function submitBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!service) return;
    if (!scheduledAt || new Date(scheduledAt).getTime() <= Date.now()) { setError("Chagua tarehe na muda ulio mbele ya sasa."); return; }
    if (buyerPhone.trim().length < 7) { setError("Weka namba sahihi ya simu."); return; }
    setSubmitting(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { router.push("/login"); return; }
      if (auth.user.id === service.provider_id) { setError("Huwezi kuweka booking ya huduma yako mwenyewe."); return; }
      const { data, error: bookingError } = await supabase.rpc("request_service_booking_v1", {
        p_service_id: service.id,
        p_scheduled_at: new Date(scheduledAt).toISOString(),
        p_buyer_phone: buyerPhone.trim(),
        p_buyer_notes: notes.trim() || null,
      });
      if (bookingError || !data) throw new Error(bookingError?.message ?? "Booking haikuweza kutumwa.");
      router.push(`/services/bookings/${data}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kuna tatizo wakati wa kutuma booking.");
    } finally { setSubmitting(false); }
  }

  if (loading) return <main className="min-h-screen bg-[#faf8f4] p-10 text-center text-sm text-[#777168]">Inapakia huduma...</main>;
  if (!service) return <main className="min-h-screen bg-[#faf8f4] px-4 py-10"><div className="mx-auto max-w-3xl rounded-2xl bg-white p-8 text-center"><p className="font-bold text-red-700">{error || "Huduma haipatikani."}</p><Link href="/services" className="mt-5 inline-block font-bold text-[#a66c09]">Rudi kwenye huduma</Link></div></main>;

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/services" className="text-sm font-bold text-[#8a8175]">← Huduma zote</Link>
        <div className="mt-6 grid gap-7 lg:grid-cols-[1.2fr_0.8fr]">
          <section>
            <span className="inline-flex rounded-full bg-[#fff4df] px-3 py-1 text-[10px] font-black uppercase tracking-wide text-[#9a6200]">{service.service_category}</span>
            <h1 className="mt-3 text-3xl font-black sm:text-4xl">{service.title}</h1>
            <p className="mt-3 flex items-center gap-2 text-sm text-[#777168]"><MapPin size={16} /> {service.location}</p>
            {media.length > 0 ? <div className="mt-6 grid grid-cols-2 gap-3">{media.map(photo=><Image key={photo.id} src={photo.media_url} alt={service.title} width={900} height={700} unoptimized className="h-48 w-full rounded-xl object-cover" />)}</div> : <div className="mt-6 flex h-44 items-center justify-center rounded-2xl bg-[#eee8dd] text-4xl">🛠️</div>}
            <div className="mt-6 rounded-2xl border border-[#e9e1d4] bg-white p-5"><h2 className="font-black">Kuhusu huduma</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#625b53]">{service.description}</p><p className="mt-4 flex items-center gap-2 text-xs text-[#777168]"><Clock3 size={14} /> Muda unaokadiriwa: dakika {service.duration_minutes}</p></div>
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#d7e8db] bg-[#f1f8f2] p-4 text-xs leading-5 text-[#356342]"><ShieldCheck size={18} className="shrink-0" /><p>Mawasiliano ya mnunuzi na mtoa huduma yanafichwa hadi malipo ya advance yatakapothibitishwa. Chat hufunguliwa baada ya uthibitisho wa malipo.</p></div>
          </section>

          <aside className="h-fit rounded-2xl border border-[#e9e1d4] bg-white p-5 shadow-sm sm:p-6">
            <p className="text-xs font-bold uppercase tracking-wide text-[#8a8175]">Bei ya huduma</p>
            <p className="mt-1 text-3xl font-black text-[#a66c09]">TSh {Number(service.price).toLocaleString("en-TZ")}</p>
            <div className="mt-4 rounded-xl bg-[#fff7e9] p-4"><p className="text-xs font-bold text-[#775c2f]">Advance ya booking</p><p className="mt-1 text-xl font-black text-[#292622]">TSh {Number(service.advance_amount).toLocaleString("en-TZ")}</p><p className="mt-1 text-[11px] leading-5 text-[#8a8175]">Advance itahitajika baada ya mtoa huduma kukubali muda wako na baada ya payment provider kuunganishwa.</p></div>
            <form onSubmit={submitBooking} className="mt-5 space-y-4">
              <label className="block text-sm font-bold">Chagua tarehe na muda *
                <input type="datetime-local" min={localDateTimeMinimum()} value={scheduledAt} onChange={e=>setScheduledAt(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-3 text-sm font-normal" />
              </label>
              <label className="block text-sm font-bold">Namba yako ya simu *
                <input value={buyerPhone} onChange={e=>setBuyerPhone(e.target.value)} maxLength={40} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-3 text-sm font-normal" placeholder="+255..." />
              </label>
              <label className="block text-sm font-bold">Maelezo ya ziada (hiari)
                <textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={1000} rows={3} className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-3 text-sm font-normal" placeholder="Eleza mahitaji yako..." />
              </label>
              {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>}
              <button type="submit" disabled={submitting} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e79508] px-5 py-3.5 text-sm font-black text-white disabled:opacity-50"><CalendarDays size={17} />{submitting ? "Inatuma booking..." : "Omba booking"}</button>
              <p className="text-[10px] leading-5 text-[#8a8175]">Hii ni ombi la muda. Mtoa huduma lazima akubali kabla hatua ya malipo kuendelea.</p>
            </form>
          </aside>
        </div>
      </div>
    </main>
  );
}
