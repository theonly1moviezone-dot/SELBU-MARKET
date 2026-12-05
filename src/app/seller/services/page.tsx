"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Service = { id: string; title: string; service_category: string; location: string; price: number; advance_amount: number; status: string; is_active: boolean; created_at: string };

const statusLabel: Record<string, string> = { pending: "Inasubiri ukaguzi", approved: "Imeidhinishwa", rejected: "Imekataliwa", paused: "Imesitishwa" };

export default function SellerServicesPage() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [price, setPrice] = useState("");
  const [advance, setAdvance] = useState("");
  const [duration, setDuration] = useState("60");
  const [providerContact, setProviderContact] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !auth.user) { router.replace("/login"); return; }
      setUserId(auth.user.id);
      const { data, error: queryError } = await supabase.from("marketplace_services")
        .select("id, title, service_category, location, price, advance_amount, status, is_active, created_at")
        .eq("provider_id", auth.user.id).order("created_at", { ascending: false });
      if (!active) return;
      if (queryError) setError("Huduma zako hazijapakiwa. Hakikisha migration ya huduma imewekwa.");
      else setServices((data ?? []) as Service[]);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [router]);

  function handlePhotos(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (selected.length > 6) { setError("Unaweza kuweka hadi picha 6 za huduma."); setPhotos([]); return; }
    if (selected.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError("Picha ziwe JPG, PNG au WebP na kila moja isizidi MB 5."); setPhotos([]); return;
    }
    setError(""); setPhotos(selected);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    const numericPrice = Number(price), numericAdvance = Number(advance), numericDuration = Number(duration);
    if (!title.trim() || !category.trim() || description.trim().length < 20 || !location.trim() || !providerContact.trim()) {
      setError("Jaza taarifa zote muhimu za huduma na mawasiliano yako."); return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0 || !Number.isFinite(numericAdvance) || numericAdvance <= 0 || numericAdvance > numericPrice) {
      setError("Bei na advance lazima ziwe sahihi; advance isiwe kubwa kuliko bei ya huduma."); return;
    }
    if (!Number.isInteger(numericDuration) || numericDuration < 15 || numericDuration > 1440) { setError("Muda wa huduma uwe kati ya dakika 15 na 1440."); return; }
    setSaving(true);
    const uploadedPaths: string[] = [];
    let createdServiceId: string | null = null;
    try {
      const { data: created, error: insertError } = await supabase.from("marketplace_services").insert({
        provider_id: userId, title: title.trim(), service_category: category.trim(),
        description: description.trim(), location: location.trim(), price: numericPrice,
        advance_amount: numericAdvance, duration_minutes: numericDuration, status: "pending", is_active: false,
      }).select("id").single();
      if (insertError || !created) throw new Error(insertError?.message ?? "Huduma haikuweza kuhifadhiwa.");
      createdServiceId = created.id;
      const { error: privateError } = await supabase.from("marketplace_service_private").insert({
        service_id: created.id, provider_id: userId, provider_contact: providerContact.trim(),
      });
      if (privateError) throw new Error("Huduma imeundwa lakini mawasiliano ya siri hayajahifadhiwa: " + privateError.message);
      if (photos.length) {
        const mediaRows: { service_id: string; provider_id: string; media_url: string; sort_order: number }[] = [];
        for (const [index, file] of photos.entries()) {
          const ext = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
          const path = `${userId}/services/${created.id}/${crypto.randomUUID()}.${ext}`;
          const { error: uploadError } = await supabase.storage.from("product-images").upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
          if (uploadError) throw uploadError;
          uploadedPaths.push(path);
          const mediaUrl = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
          mediaRows.push({ service_id: created.id, provider_id: userId, media_url: mediaUrl, sort_order: index });
        }
        const { error: mediaError } = await supabase.from("marketplace_service_media").insert(mediaRows);
        if (mediaError) throw mediaError;
      }
      setServices(current => [{ id: created.id, title: title.trim(), service_category: category.trim(), location: location.trim(), price: numericPrice, advance_amount: numericAdvance, status: "pending", is_active: false, created_at: new Date().toISOString() }, ...current]);
      setTitle(""); setCategory(""); setDescription(""); setLocation(""); setPrice(""); setAdvance(""); setDuration("60"); setProviderContact(""); setPhotos([]);
      setMessage("Huduma imetumwa kwa ukaguzi wa SELBU. Itaonekana kwa wanunuzi baada ya kuidhinishwa.");
    } catch (cause) {
      if (uploadedPaths.length) await supabase.storage.from("product-images").remove(uploadedPaths);
      if (createdServiceId) await supabase.from("marketplace_services").delete().eq("id", createdServiceId).eq("provider_id", userId);
      setError(cause instanceof Error ? cause.message : "Kuna tatizo wakati wa kuhifadhi huduma.");
    } finally { setSaving(false); }
  }

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/seller" className="text-sm font-bold text-[#8a8175]">← Seller Center</Link>
        <Link href="/seller/services/bookings" className="ml-4 text-sm font-bold text-[#a66c09]">Maombi ya Booking →</Link>
        <div className="mt-6"><p className="text-xs font-black uppercase tracking-[0.2em] text-[#b8790b]">SELLER CENTER</p><h1 className="mt-2 text-3xl font-black">Huduma Zangu</h1><p className="mt-2 text-sm text-[#777168]">Chapisha huduma zako, weka bei na advance, kisha pokea maombi ya booking.</p></div>
        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{message}</p>}
        <form onSubmit={submit} className="mt-6 grid gap-4 rounded-2xl border border-[#e9e1d4] bg-white p-5 sm:grid-cols-2 sm:p-7">
          <label className="text-sm font-bold sm:col-span-2">Jina la huduma *<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" placeholder="Mfano: Upigaji picha wa harusi" /></label>
          <label className="text-sm font-bold">Aina ya huduma *<input value={category} onChange={e=>setCategory(e.target.value)} maxLength={80} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" placeholder="Mfano: Photography" /></label>
          <label className="text-sm font-bold">Eneo la huduma *<input value={location} onChange={e=>setLocation(e.target.value)} maxLength={160} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" placeholder="Mji / Wilaya" /></label>
          <label className="text-sm font-bold sm:col-span-2">Maelezo ya huduma *<textarea value={description} onChange={e=>setDescription(e.target.value)} minLength={20} maxLength={3000} rows={4} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" /></label>
          <label className="text-sm font-bold">Bei ya huduma (TSh) *<input type="number" min="1" step="1" value={price} onChange={e=>setPrice(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" /></label>
          <label className="text-sm font-bold">Advance ya booking (TSh) *<input type="number" min="1" step="1" value={advance} onChange={e=>setAdvance(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" /></label>
          <label className="text-sm font-bold">Muda wa huduma (dakika) *<input type="number" min="15" max="1440" step="15" value={duration} onChange={e=>setDuration(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" /></label>
          <label className="text-sm font-bold">Namba ya mawasiliano (itafichwa hadi malipo) *<input value={providerContact} onChange={e=>setProviderContact(e.target.value)} maxLength={40} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" placeholder="+255..." /></label>
          <label className="text-sm font-bold sm:col-span-2">Picha za huduma (hadi 6)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>handlePhotos(e.target.files)} className="mt-2 block w-full text-sm font-normal" /><span className="mt-1 block text-xs font-normal text-[#8a8175]">JPG, PNG au WebP · kila picha isizidi MB 5</span></label>
          {photos.length > 0 && <div className="flex flex-wrap gap-2 sm:col-span-2">{photos.map((file,index)=><div key={file.name+index} className="rounded-lg bg-[#f5f1e9] p-2 text-xs">{file.name}</div>)}</div>}
          <div className="rounded-xl bg-[#fff7e9] p-4 text-xs leading-5 text-[#775c2f] sm:col-span-2">Huduma itaanza kuonekana sokoni baada ya ukaguzi wa SELBU. Mteja ataomba tarehe na muda; utathibitisha booking kabla ya malipo ya advance.</div>
          <button type="submit" disabled={saving || loading} className="rounded-xl bg-[#e79508] px-5 py-3 font-black text-white disabled:opacity-50 sm:col-span-2">{saving ? "Inahifadhi..." : "Tuma huduma kwa ukaguzi"}</button>
        </form>

        <section className="mt-9">
          <h2 className="text-xl font-black">Huduma ulizoweka</h2>
          {loading ? <p className="py-8 text-sm text-[#777168]">Inapakia...</p> : services.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-[#d8cbb8] bg-white p-8 text-sm text-[#777168]">Bado hujaweka huduma yoyote.</p> : <div className="mt-4 grid gap-3 sm:grid-cols-2">{services.map(service=><div key={service.id} className="rounded-xl border border-[#e9e1d4] bg-white p-4"><div className="flex items-start justify-between gap-3"><h3 className="font-black">{service.title}</h3><span className="rounded-full bg-[#f5f1e9] px-2 py-1 text-[10px] font-bold">{statusLabel[service.status] ?? service.status}</span></div><p className="mt-2 text-xs text-[#777168]">{service.service_category} · {service.location}</p><p className="mt-3 text-sm font-black text-[#a66c09]">TSh {Number(service.price).toLocaleString("en-TZ")} · Advance TSh {Number(service.advance_amount).toLocaleString("en-TZ")}</p></div>)}</div>}
        </section>
      </div>
    </main>
  );
}
