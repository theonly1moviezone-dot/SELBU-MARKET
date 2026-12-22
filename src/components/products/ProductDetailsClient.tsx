"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ShoppingCart, LoaderCircle } from "lucide-react";
import { publicSupabase } from "@/lib/supabase-public";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/shared/AuthProvider";
import { useCart } from "@/components/cart/CartProvider";
import PremiumSellerBadge from "@/components/seller/PremiumSellerBadge";
import { quantityUnitLabel } from "@/lib/product-quantity";

type Product = {
  id: number;
  name: string;
  description: string | null;
  price: number;
  category: string | null;
  image_url: string | null;
  stock: number;
  quantity_unit?: string;
  created_at: string;
};

const money = (amount: number) => `TSh ${Number(amount).toLocaleString("en-TZ", { maximumFractionDigits: 0 })}`;

type InitialProduct = {
  id: number;
  name: string;
  description: string | null;
  category: string | null;
  image_url: string | null;
  stock: number;
  created_at: string | null;
};

export default function ProductDetailsClient({
  productId,
  initialProduct,
  initialCustomerPrice,
}: {
  productId: number;
  initialProduct: InitialProduct | null;
  initialCustomerPrice: number | null;
}) {
  const { addItem } = useCart();
  const { user } = useAuth();
  const [product, setProduct] = useState<Product | null>(initialProduct ? { ...initialProduct, price: 0, created_at: initialProduct.created_at ?? "" } : null);
  const [loading, setLoading] = useState(!initialProduct);
  const [error, setError] = useState("");
  const [added, setAdded] = useState(false);
  const [premiumSeller, setPremiumSeller] = useState(false);
  const [offer, setOffer] = useState<{ original_price: number; offer_price: number } | null>(null);
  const [pricing, setPricing] = useState<{ effective_seller_price: number; customer_price: number; original_customer_price: number | null } | null>(null);
  const [galleryImages, setGalleryImages] = useState<{ id: string; url: string }[]>([]);
  const [selectedImage, setSelectedImage] = useState("");
  const [productVideo, setProductVideo] = useState<{ id: string; url: string } | null>(null);
  const displayCustomerPrice = pricing?.customer_price ?? initialCustomerPrice;
  const userId = user?.id;
  const viewedProductId = product?.id;
  const viewedProductStock = product?.stock;

  useEffect(() => {
    let active = true;
    async function load() {
      setOffer(null);
      setPricing(null);
      setProduct(initialProduct ? { ...initialProduct, price: 0, created_at: initialProduct.created_at ?? "" } : null);
      setLoading(!initialProduct);
      setError("");
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        setError("Bidhaa haijapatikana.");
        setLoading(false);
        return;
      }
      const { data, error: queryError } = await publicSupabase
        .from("products")
        .select("id, name, description, price, category, image_url, stock, quantity_unit, created_at")
        .eq("id", productId)
        .eq("is_active", true)
        .eq("status", "active")
        .eq("moderation_status", "approved")
        .gt("stock", 0)
        .is("archived_at", null)
        .maybeSingle();
      if (!active) return;
      if (queryError || !data) {
        if (!initialProduct) setError("Bidhaa haipo, haijaidhinishwa au haipatikani kwa sasa.");
        setLoading(false);
        return;
      }
      else {
        setProduct(data as Product);
        const [pricingResult, offerResult, premiumResult, mediaResult] = await Promise.all([
          publicSupabase.rpc("get_selbu_product_customer_prices", { p_product_ids: [data.id] }),
          publicSupabase
            .from("product_price_offers")
            .select("original_price, offer_price")
            .eq("product_id", data.id)
            .eq("is_active", true)
            .lte("starts_at", new Date().toISOString())
            .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
            .maybeSingle(),
          publicSupabase.rpc("get_premium_product_badge_status", { p_product_ids: [data.id] }),
          publicSupabase
            .from("product_media")
            .select("id, media_url, media_type, sort_order")
            .eq("product_id", data.id)
            .order("sort_order", { ascending: true }),
        ]);

        const pricingRow = ((pricingResult.data ?? []) as {
          product_id: number;
          effective_seller_price: number;
          customer_price: number;
          original_customer_price: number | null;
        }[]).find((row) => row.product_id === data.id);

        const mediaRows = mediaResult.error ? [] : (mediaResult.data ?? []) as { id: string; media_url: string; media_type: string; sort_order: number }[];
        const videoRow = mediaRows.find((item) => item.media_type === "video");
        setProductVideo(videoRow ? { id: videoRow.id, url: videoRow.media_url } : null);
        const gallery = [
          ...(data.image_url ? [{ id: "primary", url: data.image_url }] : []),
          ...mediaRows.filter((item) => item.media_type === "image").map((item) => ({ id: item.id, url: item.media_url })),
        ];
        setGalleryImages(gallery);
        setSelectedImage(gallery[0]?.url ?? "");

        if (pricingResult.error || !pricingRow) {
          setError("Bei ya sasa haijaweza kuthibitishwa. Tafadhali jaribu tena baadaye.");
        } else {
          setPricing(pricingRow);
        }

        if (!offerResult.error && offerResult.data
          && Number(offerResult.data.original_price) === Number(data.price)
          && Number(offerResult.data.offer_price) < Number(data.price)) {
          setOffer({
            original_price: Number(offerResult.data.original_price),
            offer_price: Number(offerResult.data.offer_price),
          });
        }

        if (!premiumResult.error) {
          setPremiumSeller(((premiumResult.data ?? []) as { product_id: number; is_premium: boolean }[])
            .some((row) => row.product_id === data.id && row.is_premium));
        }
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [productId, initialProduct, initialCustomerPrice]);

  useEffect(() => {
    if (!userId || !Number.isSafeInteger(viewedProductId) || !viewedProductId || viewedProductId <= 0 || !viewedProductStock || viewedProductStock <= 0) return;
    let active = true;
    void supabase.from("buyer_recently_viewed_products").upsert({
      user_id: userId,
      product_id: viewedProductId,
      viewed_at: new Date().toISOString(),
    }, { onConflict: "user_id,product_id" }).then(({ error: historyError }) => {
      if (active && historyError) console.error("SELBU RECENTLY VIEWED SYNC ERROR:", historyError.message);
    });
    return () => { active = false; };
  }, [userId, viewedProductId, viewedProductStock]);

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#fffaf4] text-[#746b61]"><LoaderCircle className="animate-spin" /></main>;

  if (error || !product) return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-12 text-[#292622]">
      <div className="mx-auto max-w-3xl rounded-2xl border border-[#e9e1d4] bg-white p-8 text-center">
        <h1 className="text-2xl font-black">Bidhaa haipatikani</h1>
        <p className="mt-2 text-sm text-[#746b61]">{error}</p>
        <Link href="/shop" className="mt-6 inline-flex rounded-xl bg-[#e79508] px-6 py-3 font-bold text-white">Rudi sokoni</Link>
      </div>
    </main>
  );

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href={`/shop?category=${encodeURIComponent(product.category ?? "")}`} className="inline-flex items-center gap-2 text-sm font-semibold text-[#8a8175] hover:text-[#e79508]"><ArrowLeft size={17} /> Rudi kwenye bidhaa</Link>
        <div className="mt-6 grid gap-8 rounded-3xl border border-[#e9e1d4] bg-white p-5 shadow-sm md:grid-cols-2 md:p-8">
          <div>
            <div className="relative aspect-square overflow-hidden rounded-2xl bg-[#f4eee6]">
              {selectedImage ? <Image src={selectedImage} alt={product.name} fill unoptimized sizes="(max-width: 768px) 100vw, 50vw" className="object-contain" /> : <div className="grid h-full place-items-center text-6xl">📦</div>}
            </div>
            {productVideo && (
              <div className="mt-4 overflow-hidden rounded-2xl border border-[#e9e1d4] bg-black">
                <video src={productVideo.url} controls muted playsInline preload="metadata" className="max-h-[420px] w-full" aria-label={`Video ya ${product.name}`} />
                <p className="bg-white px-3 py-2 text-xs text-[#746b61]">Video ya bidhaa · Sauti imeondolewa</p>
              </div>
            )}
          </div>
          {galleryImages.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-3 md:col-span-2 md:row-start-2">
              {galleryImages.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedImage(item.url)}
                  aria-label={`Onyesha picha ya bidhaa ${index + 1}`}
                  aria-pressed={selectedImage === item.url}
                  className={`relative h-20 w-20 overflow-hidden rounded-xl border-2 bg-[#f4eee6] ${selectedImage === item.url ? "border-[#e79508]" : "border-transparent"}`}
                >
                  <Image src={item.url} alt={`${product.name} - picha ${index + 1}`} fill unoptimized sizes="80px" className="object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2"><p className="text-xs font-black uppercase tracking-widest text-[#bd7807]">{product.category ?? "Bidhaa"}</p>{premiumSeller && <PremiumSellerBadge />}</div>
            <h1 className="mt-3 text-3xl font-black sm:text-4xl">{product.name}</h1>
            {offer && pricing ? <div className="mt-5"><span className="inline-flex rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white">PUNGUZO -{Math.round((1 - offer.offer_price / offer.original_price) * 100)}%</span><p className="mt-3 text-sm font-bold text-[#928779] line-through">{money(pricing.original_customer_price ?? product.price)}</p><p className="mt-0.5 text-3xl font-black text-[#d17a00]">{money(pricing.customer_price)}</p></div> : <p className="mt-5 text-2xl font-black text-[#a66a00]">{displayCustomerPrice ? money(displayCustomerPrice) : "Bei haijathibitishwa"}</p>}
            <p className="mt-2 text-xs text-[#8a8175]">Bei inajumuisha commission ya SELBU MARKET.</p>
            <div className="mt-6 rounded-xl bg-[#fffaf4] p-4">
              <p className="text-sm font-semibold">Upatikanaji</p>
              <p className="mt-1 text-sm text-green-700">Inapatikana · Stock: {product.stock} {product.quantity_unit && product.quantity_unit !== "piece" ? quantityUnitLabel(product.quantity_unit) : ""}</p>
            </div>
            <div className="mt-6 flex-1">
              <h2 className="font-bold">Maelezo ya bidhaa</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-[#625b53]">{product.description || "Hakuna maelezo yaliyowekwa."}</p>
            </div>
            <button type="button" onClick={() => { if (!pricing) return; addItem({ id: product.id, name: product.name, price: pricing.effective_seller_price, original_price: offer?.original_price, customer_price: pricing.customer_price, original_customer_price: pricing.original_customer_price, image_url: product.image_url, category: product.category, stock: product.stock, quantity_unit: product.quantity_unit }); setAdded(true); }} disabled={!pricing} className="mt-8 inline-flex items-center justify-center gap-2 rounded-xl bg-[#e79508] px-6 py-4 font-black text-white hover:bg-[#cf8100]">
              <ShoppingCart size={18} /> {added ? "Imeongezwa kwenye kikapu" : "Ongeza kwenye kikapu"}
            </button>
            <Link href="/cart" className="mt-3 text-center text-sm font-semibold text-[#8a8175] hover:text-[#a66a00]">Nenda kwenye kikapu</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
