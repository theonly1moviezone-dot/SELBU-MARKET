"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, BadgePercent, CalendarClock, LoaderCircle, PauseCircle, Save, Tag } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Product = { id: number; name: string; price: number; category: string | null; image_url: string | null; stock: number; is_active: boolean; status: string; moderation_status: string };
type Offer = { id: string; product_id: number; original_price: number; offer_price: number; is_active: boolean; starts_at: string; ends_at: string | null };

const money = (value: number) => `TSh ${Number(value).toLocaleString("en-TZ", { maximumFractionDigits: 0 })}`;

export default function SellerOffersPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [originalPrice, setOriginalPrice] = useState("");
  const [offerPrice, setOfferPrice] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selectedProduct = useMemo(() => products.find((product) => String(product.id) === selectedId) ?? null, [products, selectedId]);

  const load = useCallback(async () => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      setError(authError?.message ?? "Ingia kwenye akaunti ya muuzaji.");
      setLoading(false);
      return;
    }
    const [productResult, offerResult] = await Promise.all([
      supabase.from("products").select("id, name, price, category, image_url, stock, is_active, status, moderation_status").eq("seller_id", user.id).order("created_at", { ascending: false }),
      supabase.from("product_price_offers").select("id, product_id, original_price, offer_price, is_active, starts_at, ends_at").eq("seller_id", user.id).order("updated_at", { ascending: false }),
    ]);
    if (productResult.error) setError(productResult.error.message);
    else setProducts((productResult.data ?? []) as Product[]);
    if (offerResult.error) setError((current) => current || offerResult.error!.message);
    else setOffers((offerResult.data ?? []) as Offer[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const initialLoad = Promise.resolve().then(() => {
      if (!cancelled) return load();
      return undefined;
    });
    return () => {
      cancelled = true;
      void initialLoad;
    };
  }, [load]);

  async function saveOffer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    if (!selectedProduct) { setError("Chagua bidhaa yako kwanza."); return; }
    const enteredOriginalPrice = Number(originalPrice);
    const amount = Number(offerPrice);
    if (!Number.isFinite(enteredOriginalPrice) || enteredOriginalPrice !== Number(selectedProduct.price)) {
      setError("Bei ya awali lazima ilingane na bei ya sasa ya bidhaa iliyosajiliwa SELBU.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount >= enteredOriginalPrice) {
      setError("Bei ya ofa lazima iwe kubwa kuliko sifuri na iwe chini ya bei ya awali.");
      return;
    }
    setSaving(true);
    const { data, error: rpcError } = await supabase.rpc("seller_set_product_offer_v1", {
      p_product_id: selectedProduct.id,
      p_original_price: enteredOriginalPrice,
      p_offer_price: amount,
      p_starts_at: startsAt ? new Date(startsAt).toISOString() : new Date().toISOString(),
      p_ends_at: endsAt ? new Date(endsAt).toISOString() : null,
    });
    setSaving(false);
    if (rpcError || !data?.success) { setError(rpcError?.message ?? "Imeshindikana kuhifadhi ofa."); return; }
    setMessage("OFA imehifadhiwa. Bei mpya itatumika kwenye checkout baada ya muda wa kuanza.");
    setOriginalPrice("");
    setOfferPrice("");
    setSelectedId("");
    setStartsAt("");
    setEndsAt("");
    await load();
  }

  async function stopOffer(productId: number) {
    setError("");
    setMessage("");
    const { error: rpcError } = await supabase.rpc("seller_remove_product_offer_v1", { p_product_id: productId });
    if (rpcError) { setError(rpcError.message); return; }
    setMessage("OFA imesitishwa.");
    await load();
  }

  const eligibleProducts = products.filter((product) => product.is_active && product.status === "active" && product.moderation_status === "approved" && product.stock > 0);
  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/seller" className="inline-flex items-center gap-2 text-sm font-bold text-[#82796e] hover:text-[#d88a08]"><ArrowLeft size={17} /> Rudi Seller Dashboard</Link>
        <header className="mt-6 rounded-3xl bg-[#29231c] p-7 text-white sm:p-9">
          <p className="flex items-center gap-2 text-xs font-black tracking-[0.16em] text-[#ffd27a]"><BadgePercent size={17} /> SELLER CENTER</p>
          <h1 className="mt-3 text-3xl font-black sm:text-4xl">Punguzo la Bei</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-white/75">Chagua bidhaa ulizoposti na kuidhinishwa, weka bei ya ofa iliyo chini ya bei ya sasa, kisha SELBU itaonyesha bei ya awali iliyokatwa na bei mpya.</p>
        </header>

        <section className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)]">
          <form onSubmit={saveOffer} className="rounded-2xl border border-[#eadfce] bg-white p-5 sm:p-7">
            <h2 className="text-xl font-black">Tengeneza au badilisha ofa</h2>
            <label className="mt-5 block text-sm font-bold">Chagua bidhaa yako
              <select required value={selectedId} onChange={(event) => { const nextId = event.target.value; setSelectedId(nextId); const nextProduct = products.find((item) => String(item.id) === nextId); setOriginalPrice(nextProduct ? String(nextProduct.price) : ""); setOfferPrice(""); }} className="mt-2 h-12 w-full rounded-xl border border-[#e6ddcf] bg-white px-3 text-sm">
                <option value="">Chagua bidhaa...</option>
                {eligibleProducts.map((product) => <option key={product.id} value={product.id}>{product.name} — {money(product.price)}</option>)}
              </select>
            </label>
            {selectedProduct && <div className="mt-4 flex items-center gap-3 rounded-xl bg-[#fff8eb] p-3">
              <div className="relative h-16 w-16 overflow-hidden rounded-lg bg-[#f1e9de]">{selectedProduct.image_url && <Image src={selectedProduct.image_url} alt={selectedProduct.name} fill unoptimized className="object-cover" />}</div>
              <div><p className="font-bold">{selectedProduct.name}</p><p className="text-xs text-[#82796e]">Bei ya awali: {money(selectedProduct.price)}</p><p className="text-xs text-[#82796e]">Stock: {selectedProduct.stock}</p></div>
            </div>}
            <label className="mt-5 block text-sm font-bold">Bei ya mwanzo (TSh)
              <input required type="number" min="1" step="0.01" value={originalPrice} onChange={(event) => setOriginalPrice(event.target.value)} placeholder="Bei ya sasa ya bidhaa" className="mt-2 h-12 w-full rounded-xl border border-[#e6ddcf] px-3 text-sm" />
              <span className="mt-1 block text-[11px] font-normal text-[#82796e]">Lazima ilingane na bei halisi iliyosajiliwa kwenye bidhaa yako.</span>
            </label>
            <label className="mt-4 block text-sm font-bold">Bei ya sasa ya ofa (TSh)
              <input required type="number" min="1" step="0.01" value={offerPrice} onChange={(event) => setOfferPrice(event.target.value)} placeholder="Mfano: 85000" className="mt-2 h-12 w-full rounded-xl border border-[#e6ddcf] px-3 text-sm" />
            </label>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold">OFA ianze (hiari)
                <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="mt-2 h-12 w-full rounded-xl border border-[#e6ddcf] px-3 text-sm" />
              </label>
              <label className="block text-sm font-bold">OFA iishe (hiari)
                <input type="datetime-local" min={startsAt || undefined} value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="mt-2 h-12 w-full rounded-xl border border-[#e6ddcf] px-3 text-sm" />
              </label>
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#82796e]"><CalendarClock size={15} className="mt-0.5 shrink-0" /> Ukiacha muda wa kuisha wazi, ofa itaendelea mpaka uisimamishe mwenyewe.</p>
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {message && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
            <button disabled={saving || loading || !selectedProduct} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e79508] px-5 py-4 font-black text-white hover:bg-[#cf8100] disabled:opacity-50"><Save size={17} /> {saving ? "Inahifadhi..." : "Hifadhi Ofa"}</button>
          </form>

          <section className="rounded-2xl border border-[#eadfce] bg-white p-5 sm:p-7">
            <h2 className="text-xl font-black">Bidhaa zako kwenye ofa</h2>
            {loading ? <div className="flex justify-center py-12 text-sm text-[#82796e]"><LoaderCircle className="mr-2 animate-spin" /> Inapakia...</div> : offers.length === 0 ? <div className="py-12 text-center"><Tag size={34} className="mx-auto text-[#d88a08]" /><p className="mt-3 text-sm text-[#82796e]">Bado hujaweka bidhaa kwenye punguzo.</p></div> : <div className="mt-5 space-y-3">
              {offers.map((offer) => {
                const product = products.find((item) => item.id === offer.product_id);
                return <article key={offer.id} className="rounded-xl border border-[#eee5d8] p-3">
                  <div className="flex items-center gap-3">
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[#f1e9de]">{product?.image_url && <Image src={product.image_url} alt={product.name} fill unoptimized className="object-cover" />}</div>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{product?.name ?? `Bidhaa #${offer.product_id}`}</p><p className="mt-1 text-xs text-[#82796e] line-through">{money(offer.original_price)}</p><p className="text-sm font-black text-[#d17a00]">{money(offer.offer_price)}</p></div>
                    <span className={offer.is_active ? "rounded-full bg-green-50 px-2 py-1 text-[10px] font-bold text-green-700" : "rounded-full bg-gray-100 px-2 py-1 text-[10px] font-bold text-gray-600"}>{offer.is_active ? "Imewezeshwa" : "Imesitishwa"}</span>
                  </div>
                  {offer.is_active && <button type="button" onClick={() => void stopOffer(offer.product_id)} className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-red-600 hover:text-red-800"><PauseCircle size={15} /> Sitisha ofa</button>}
                </article>;
              })}
            </div>}
          </section>
        </section>
        <p className="mt-6 text-xs leading-6 text-[#82796e]">Muhimu: Bei ya awali inatoka kwenye bei halisi ya bidhaa iliyohifadhiwa na SELBU. Huwezi kuweka bei ya awali ya kubuni, wala kuweka bidhaa ya muuzaji mwingine kwenye ofa.</p>
      </div>
    </main>
  );
}
