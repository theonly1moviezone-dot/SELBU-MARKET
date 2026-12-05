"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, BadgePercent, LoaderCircle, ShoppingCart, Tag } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useCart } from "@/components/cart/CartProvider";

type Offer = { id: string; product_id: number; original_price: number; offer_price: number; starts_at: string; ends_at: string | null };
type Product = { id: number; name: string; description: string | null; price: number; originalPrice?: number; category: string | null; image_url: string | null; stock: number; customer_price?: number | null; original_customer_price?: number | null };

const money = (value: number | null | undefined) => value == null ? "Bei haijathibitishwa" : `TSh ${Number(value).toLocaleString("en-TZ", { maximumFractionDigits: 0 })}`;
const discountPercent = (original: number, offer: number) => Math.max(0, Math.round((1 - offer / original) * 100));

export default function OffersPage() {
  const { addItem } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [addedId, setAddedId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      const now = new Date().toISOString();
      const { data: offerRows, error: offerError } = await supabase
        .from("product_price_offers")
        .select("id, product_id, original_price, offer_price, starts_at, ends_at")
        .eq("is_active", true)
        .lte("starts_at", now)
        .or(`ends_at.is.null,ends_at.gt.${now}`)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (offerError) {
        setError(offerError.message);
        setLoading(false);
        return;
      }
      const offers = (offerRows ?? []) as Offer[];
      if (!offers.length) {
        setProducts([]);
        setLoading(false);
        return;
      }
      const { data: productRows, error: productError } = await supabase
        .from("products")
        .select("id, name, description, price, category, image_url, stock")
        .in("id", offers.map((offer) => offer.product_id))
        .eq("is_active", true)
        .eq("status", "active")
        .eq("moderation_status", "approved")
        .gt("stock", 0)
        .is("archived_at", null);
      if (!active) return;
      if (productError) setError(productError.message);
      else {
        const offerMap = new Map(offers.map((offer) => [offer.product_id, offer]));
        const discountedProducts = ((productRows ?? []) as Product[]).filter((product) => {
          const offer = offerMap.get(product.id);
          return offer && Number(offer.original_price) === Number(product.price) && Number(offer.offer_price) < Number(product.price);
        }).map((product) => ({ ...product, price: Number(offerMap.get(product.id)!.offer_price), originalPrice: Number(offerMap.get(product.id)!.original_price) }));

        const { data: priceRows, error: priceError } = await supabase.rpc(
          "get_selbu_product_customer_prices",
          { p_product_ids: discountedProducts.map((product) => product.id) }
        );
        if (priceError) {
          setError("Bei za ofa hazijaweza kuthibitishwa kutoka database.");
          setProducts(discountedProducts.map((product) => ({ ...product, customer_price: null, original_customer_price: null })));
        } else {
          const pricingRows = (priceRows ?? []) as {
            product_id: number;
            customer_price: number;
            original_customer_price: number | null;
          }[];
          const pricingMap = new Map<number, (typeof pricingRows)[number]>(
            pricingRows.map((row) => [Number(row.product_id), row] as const)
          );
          setProducts(discountedProducts.map((product) => {
            const pricing = pricingMap.get(product.id);
            return {
              ...product,
              customer_price: pricing ? Number(pricing.customer_price) : null,
              original_customer_price: pricing?.original_customer_price == null ? null : Number(pricing.original_customer_price),
            };
          }));
        }
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, []);

  const countLabel = useMemo(() => products.length === 1 ? "bidhaa yenye ofa" : "bidhaa zenye ofa", [products.length]);

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-7xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-[#82796e] hover:text-[#d88a08]"><ArrowLeft size={17} /> Rudi mwanzo</Link>
        <section className="mt-6 overflow-hidden rounded-3xl bg-gradient-to-r from-[#241f19] to-[#65400c] p-7 text-white sm:p-10">
          <div className="flex items-center gap-2 text-sm font-black tracking-[0.16em] text-[#ffd27a]"><BadgePercent size={19} /> OFA MAALUM ZA SELBU</div>
          <h1 className="mt-4 max-w-3xl text-3xl font-black sm:text-5xl">Nunua zaidi, lipa pungufu.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-white/80">Bidhaa zilizowekwa kwenye punguzo na wauzaji wa SELBU MARKET. Bei ya awali imekatwa na bei ya ofa ndiyo inayotumika wakati wa checkout.</p>
          <div className="mt-5 inline-flex rounded-full bg-white/10 px-4 py-2 text-xs font-bold">{products.length} {countLabel}</div>
        </section>

        {loading ? (
          <div className="flex justify-center py-24 text-sm text-[#82796e]"><LoaderCircle className="mr-2 animate-spin" /> Inapakia ofa...</div>
        ) : error ? (
          <div role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">Imeshindikana kupakia ofa: {error}</div>
        ) : products.length === 0 ? (
          <section className="mt-8 rounded-3xl border border-[#eadfce] bg-white px-6 py-16 text-center">
            <Tag size={42} className="mx-auto text-[#d88a08]" />
            <h2 className="mt-4 text-2xl font-black">Hakuna ofa zinazopatikana kwa sasa</h2>
            <p className="mt-2 text-sm text-[#82796e]">Wauzaji wanapoweka bidhaa kwenye punguzo, zitaonekana hapa.</p>
            <Link href="/shop" className="mt-6 inline-flex rounded-xl bg-[#e79508] px-6 py-3 text-sm font-bold text-white">Endelea kuangalia bidhaa</Link>
          </section>
        ) : (
          <section className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {products.map((product) => {
              const original = Number(product.originalPrice);
              const offer = Number(product.price);
              return (
                <article key={product.id} className="overflow-hidden rounded-2xl border border-[#eadfce] bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
                  <Link href={`/products/${product.id}`} className="block">
                    <div className="relative aspect-[4/5] bg-[#f1e9de]">
                      {product.image_url ? <Image src={product.image_url} alt={product.name} fill unoptimized className="object-cover" /> : <div className="grid h-full place-items-center text-4xl">📦</div>}
                      <span className="absolute left-2 top-2 rounded-full bg-red-600 px-3 py-1.5 text-xs font-black text-white shadow-lg">-{discountPercent(original, offer)}%</span>
                      <span className="absolute right-2 top-2 rounded-full bg-[#ffdc78] px-2.5 py-1 text-[10px] font-black text-[#4b3100]">OFa</span>
                    </div>
                    <div className="p-3 sm:p-4">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-[#9a6b20]">{product.category ?? "Bidhaa"}</p>
                      <h2 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold">{product.name}</h2>
                      <p className="mt-3 text-xs text-[#928779] line-through">{money(product.original_customer_price)}</p>
                      <p className="mt-0.5 text-lg font-black text-[#d17a00]">{money(product.customer_price)}</p>
                      <p className="mt-1 text-[10px] text-[#82796e]">Bei ya mnunuzi, commission imejumuishwa</p>
                    </div>
                  </Link>
                  <div className="px-3 pb-3 sm:px-4 sm:pb-4">
                    <button type="button" disabled={product.stock < 1 || product.customer_price == null} onClick={() => { addItem({ id: product.id, name: product.name, price: offer, original_price: original, customer_price: product.customer_price ?? undefined, original_customer_price: product.original_customer_price ?? null, image_url: product.image_url, category: product.category, stock: product.stock }); setAddedId(product.id); }} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e79508] px-3 py-3 text-xs font-black text-white hover:bg-[#c97b00] disabled:opacity-50"><ShoppingCart size={15} /> {addedId === product.id ? "Imeongezwa ✓" : "Ongeza kikapuni"}</button>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
