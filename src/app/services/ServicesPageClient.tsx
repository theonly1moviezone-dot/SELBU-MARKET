"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { Search, MapPin, CalendarDays, ArrowRight } from "lucide-react";
import { publicSupabase } from "@/lib/supabase-public";

type Service = {
  id: string;
  title: string;
  service_category: string;
  description: string;
  location: string;
  price: number;
  advance_amount: number;
  duration_minutes: number;
  created_at: string;
};

export default function ServicesMarketplacePage() {
  const [services, setServices] = useState<Service[]>([]);
  const [mediaByService, setMediaByService] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadServices() {
      setLoading(true);
      const { data, error: queryError } = await publicSupabase
        .from("marketplace_services")
        .select("id, title, service_category, description, location, price, advance_amount, duration_minutes, created_at")
        .eq("status", "approved")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(60);
      if (!active) return;
      if (queryError) setError("Huduma hazikuweza kupakiwa. Hakikisha migration ya huduma imewekwa.");
      else {
        const rows = (data ?? []) as Service[];
        setServices(rows);
        if (rows.length) {
          const { data: mediaRows } = await publicSupabase.from("marketplace_service_media")
            .select("service_id, media_url, sort_order").in("service_id", rows.map(row => row.id)).order("sort_order", { ascending: true });
          const firstImages: Record<string, string> = {};
          for (const item of mediaRows ?? []) if (!firstImages[item.service_id]) firstImages[item.service_id] = item.media_url;
          setMediaByService(firstImages);
        }
      }
      setLoading(false);
    }
    void loadServices();
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return services;
    return services.filter((service) =>
      [service.title, service.service_category, service.description, service.location]
        .some((value) => value.toLowerCase().includes(term))
    );
  }, [services, search]);

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="text-sm font-bold text-[#8a8175] hover:text-[#a66c09]">← SELBU MARKET</Link>
        <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#b8790b]">SELBU SERVICES</p>
            <h1 className="mt-2 text-3xl font-black sm:text-4xl">Huduma unazohitaji, sehemu moja</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#777168]">Tafuta watoa huduma, linganisha maelezo na bei, kisha omba muda unaokufaa.</p>
          </div>
          <Link href="/seller/services" className="rounded-xl bg-[#292622] px-5 py-3 text-sm font-black !text-white [color:#fff] [--tw-text-opacity:1] hover:bg-[#454039] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e79508]">Toa huduma SELBU</Link>
        </div>

        <div className="mt-7 flex items-center gap-3 rounded-2xl border border-[#e9e1d4] bg-white px-4 py-3 shadow-sm">
          <Search size={19} className="text-[#9a8f80]" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tafuta huduma, aina ya huduma au eneo..." className="w-full bg-transparent text-sm outline-none" maxLength={100} />
        </div>

        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {loading ? (
          <div className="py-20 text-center text-sm text-[#777168]">Inapakia huduma...</div>
        ) : filtered.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#d8cbb8] bg-white p-10 text-center">
            <h2 className="text-xl font-black">Hakuna huduma zilizopatikana bado</h2>
            <p className="mt-2 text-sm text-[#777168]">Huduma mpya zitaonekana baada ya ukaguzi na kuidhinishwa na SELBU.</p>
          </div>
        ) : (
          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((service) => (
              <Link key={service.id} href={`/services/${service.id}`} className="group rounded-2xl border border-[#e9e1d4] bg-white p-5 transition hover:-translate-y-0.5 hover:border-[#e2b45d] hover:shadow-lg">
                {mediaByService[service.id] ? <Image src={mediaByService[service.id]} alt={service.title} width={800} height={450} unoptimized className="mb-4 h-40 w-full rounded-xl object-cover" /> : null}<span className="inline-flex rounded-full bg-[#fff4df] px-3 py-1 text-[10px] font-black uppercase tracking-wide text-[#9a6200]">{service.service_category}</span>
                <h2 className="mt-3 text-lg font-black group-hover:text-[#a66c09]">{service.title}</h2>
                <p className="mt-2 line-clamp-3 min-h-[4.5rem] text-sm leading-6 text-[#777168]">{service.description}</p>
                <p className="mt-4 flex items-center gap-2 text-xs text-[#777168]"><MapPin size={14} /> {service.location}</p>
                <div className="mt-4 flex items-end justify-between border-t border-[#f0ebe3] pt-4">
                  <div><p className="text-[10px] font-bold uppercase text-[#9a8f80]">Bei ya huduma</p><p className="mt-1 text-lg font-black text-[#a66c09]">TSh {Number(service.price).toLocaleString("en-TZ")}</p><p className="mt-1 text-[11px] text-[#777168]">Advance: TSh {Number(service.advance_amount).toLocaleString("en-TZ")}</p></div>
                  <span className="inline-flex items-center gap-1 text-xs font-black text-[#292622]">Angalia <ArrowRight size={15} /></span>
                </div>
                <p className="mt-3 flex items-center gap-2 text-[11px] text-[#8a8175]"><CalendarDays size={13} /> Dakika {service.duration_minutes}</p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
