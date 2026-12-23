"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Search, SlidersHorizontal, ArrowLeft, LoaderCircle } from "lucide-react";
import { publicSupabase } from "@/lib/supabase-public";
import { useCart } from "@/components/cart/CartProvider";
import { PRODUCT_CATEGORIES, getCategoryLabel } from "@/lib/product-categories";
import PremiumSellerBadge from "@/components/seller/PremiumSellerBadge";
import { quantityUnitLabel } from "@/lib/product-quantity";

type Product = {
  id: number;
  name: string;
  description: string | null;
  category: string | null;
  image_url: string | null;
  stock: number;
  quantity_unit?: string;
  created_at: string;
  customer_price: number;
  original_customer_price?: number | null;
  total_count: number;
};

const PAGE_SIZE = 24;

const CATEGORY_VISUALS: Record<string, { banner: string }> = {
  "Electronics": {
    banner: "/category-showcase/electronics-banner.jpg",
  },
  "Phones & Tablets": {
    banner: "/category-showcase/phones-tablets-banner.jpg",
  },
  "Fashion": {
    banner: "/category-showcase/fashion-banner.jpg",
  },
  "Shoes": {
    banner: "/category-showcase/shoes-banner.jpg",
  },
  "Bags & Accessories": {
    banner: "/category-showcase/bags-accessories-banner.jpg",
  },
  "Home & Furniture": {
    banner: "/category-showcase/home-furniture-banner.jpg",
  },
  "Beauty & Health": {
    banner: "/category-showcase/beauty-health-banner.jpg",
  },
  "Sports & Fitness": {
    banner: "/category-showcase/sports-fitness-banner.jpg",
  },
  "Animals & Plants": {
    banner: "/category-showcase/animals-plants-banner.jpg",
  },
  "Food & Drinks": {
    banner: "/category-showcase/food-drinks-banner.jpg",
  },
  "Other": {
    banner: "/category-showcase/other-banner.jpg",
  },
};

function money(price: number) {
  return `TSh ${Number(price).toLocaleString("en-TZ", { maximumFractionDigits: 0 })}`;
}

export default function ShopPage() {
  return <Suspense fallback={<main className="min-h-screen bg-[#fffaf4] p-8 text-center text-[#746b61]">Inafungua duka...</main>}><ShopContent /></Suspense>;
}

function ShopContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { addItem } = useCart();
  const [addedProductId, setAddedProductId] = useState<number | null>(null);
  const initialCategory = searchParams.get("category") ?? "";
  const initialSearch = searchParams.get("search") ?? "";
  const [category, setCategory] = useState(initialCategory);
  const [search, setSearch] = useState(initialSearch);
  const [appliedSearch, setAppliedSearch] = useState(initialSearch);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("newest");
  const [products, setProducts] = useState<Product[]>([]);
  const [premiumProductIds, setPremiumProductIds] = useState<Set<number>>(new Set());
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const loadProducts = useCallback(async (reset = false) => {
    // Yield before updating React state so filter-driven effects do not
    // synchronously cascade another render.
    await Promise.resolve();
    if (reset) setLoading(true);
    else setLoadingMore(true);
    setError("");

    try {
      const start = reset ? 0 : offset;
      const { data, error: queryError } = await publicSupabase.rpc("search_selbu_public_marketplace_products_v2", {
        p_category: category || null,
        p_search: appliedSearch.trim() || null,
        p_min_customer_price: minPrice.trim() ? Number(minPrice) : null,
        p_max_customer_price: maxPrice.trim() ? Number(maxPrice) : null,
        p_sort: sort,
        p_offset: start,
        p_limit: PAGE_SIZE,
      });
      if (queryError) throw queryError;

      const rows = (data ?? []) as Product[];
      const count = Number(rows[0]?.total_count ?? 0);
      const productIds = rows.map((product) => product.id);
      if (productIds.length > 0) {
        const premiumResult = await publicSupabase.rpc("get_premium_product_badge_status", { p_product_ids: productIds });
        if (!premiumResult.error) {
          const eligibleIds = ((premiumResult.data ?? []) as { product_id: number; is_premium: boolean }[]).filter((row) => row.is_premium).map((row) => row.product_id);
          setPremiumProductIds((current) => new Set([...current, ...eligibleIds]));
        }
      }
      setProducts((current) => reset ? rows : [...current, ...rows.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setOffset(start + rows.length);
      setHasMore(start + rows.length < count);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia bidhaa.");
      if (reset) setProducts([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [category, appliedSearch, minPrice, maxPrice, sort, offset]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProducts(true);
    }, 0);

    return () => window.clearTimeout(timer);
    // Defer query execution until after the effect has completed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, appliedSearch, minPrice, maxPrice, sort]);

  const applySearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAppliedSearch(search);
  };

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-7xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">
          <ArrowLeft size={17} /> Rudi mwanzo
        </Link>

        <div className="mt-6">
          <p className="text-xs font-black tracking-[0.16em] text-[#c17b00]">SELBU MARKET</p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">Gundua bidhaa</h1>
          <p className="mt-2 text-sm text-[#746b61]">Tafuta na chagua bidhaa kutoka kwa wauzaji mbalimbali.</p>
        </div>

        <section className="mt-7 rounded-2xl border border-[#e9e1d4] bg-white p-4 sm:p-5">
          <form onSubmit={applySearch} className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_auto]">
            <label className="flex items-center gap-3 rounded-xl border border-[#e9e1d4] px-4">
              <Search size={18} className="shrink-0 text-[#8a8175]" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tafuta jina, maelezo au category..." maxLength={80} className="h-12 min-w-0 flex-1 outline-none" />
            </label>
            <select value={category} onChange={(event) => setCategory(event.target.value)} className="h-12 rounded-xl border border-[#e9e1d4] bg-white px-3 text-sm">
              <option value="">Categories zote</option>
              {PRODUCT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.swahili}</option>)}
            </select>
            <button type="submit" className="rounded-xl bg-[#e79508] px-6 py-3 font-bold text-white hover:bg-[#cf8100]">Tafuta</button>
          </form>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold text-[#746b61]">Bei kuanzia (TSh, pamoja na commission)
              <input type="number" min="0" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="Mf. 10000" className="mt-2 h-11 w-full rounded-xl border border-[#e9e1d4] px-3 text-sm text-[#292622]" />
            </label>
            <label className="text-xs font-semibold text-[#746b61]">Bei hadi (TSh, pamoja na commission)
              <input type="number" min="0" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Mf. 500000" className="mt-2 h-11 w-full rounded-xl border border-[#e9e1d4] px-3 text-sm text-[#292622]" />
            </label>
            <label className="text-xs font-semibold text-[#746b61] sm:col-span-2">Panga bidhaa
              <select value={sort} onChange={(event) => setSort(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#e9e1d4] bg-white px-3 text-sm text-[#292622]">
                <option value="newest">Mpya kwanza</option>
                <option value="price_asc">Bei: ndogo hadi kubwa</option>
                <option value="price_desc">Bei: kubwa hadi ndogo</option>
              </select>
            </label>
          </div>
          <p className="mt-3 flex items-center gap-2 text-xs text-[#8a8175]"><SlidersHorizontal size={14} /> Bidhaa zinazoonekana ni zilizoidhinishwa, zinazopatikana na zenye stock.</p>
        </section>

        <div className="mt-8 flex flex-wrap gap-2">
          <button type="button" onClick={() => setCategory("")} className={`rounded-full px-4 py-2 text-xs font-bold ${!category ? "bg-[#292622] text-white" : "border border-[#e9e1d4] bg-white"}`}>Zote</button>
          {PRODUCT_CATEGORIES.map((item) => (
            <button key={item.value} type="button" onClick={() => setCategory(item.value)} className={`rounded-full px-4 py-2 text-xs font-bold ${category === item.value ? "bg-[#e79508] text-white" : "border border-[#e9e1d4] bg-white text-[#625b53]"}`}>
              {getCategoryLabel(item.value)}
            </button>
          ))}
        </div>

        {category && CATEGORY_VISUALS[category] && (
         <section className="relative isolate mt-7 min-h-[220px] overflow-hidden rounded-3xl border border-[#e9e1d4] bg-[#292622]">
           <Image
             src={CATEGORY_VISUALS[category].banner}
             alt={getCategoryLabel(category)}
             fill
             priority
             sizes="(max-width: 768px) 100vw, 1200px"
             className="object-cover"
           />
           <div className="absolute inset-0 bg-gradient-to-r from-[#21180e]/90 via-[#21180e]/65 to-[#21180e]/10" />
           <div className="relative z-10 flex min-h-[220px] items-center justify-between gap-3 px-5 py-6 sm:px-9">
             <div className="max-w-xl text-white">
               <p className="text-xs font-black uppercase tracking-[0.18em] text-[#ffc45c]">
                 SELBU MARKET CATEGORY
               </p>
               <h2 className="mt-3 text-2xl font-black sm:text-4xl">
                 {getCategoryLabel(category)}
               </h2>
               <p className="mt-3 text-sm text-white/85">
                 Gundua bidhaa mbalimbali katika category hii.
               </p>
             </div>
           </div>
         </section>
       )}

        {loading ? (
          <div className="flex justify-center py-20 text-sm text-[#746b61]"><LoaderCircle className="mr-2 animate-spin" size={18} /> Inapakia bidhaa...</div>
        ) : error ? (
          <div role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">Imeshindikana kupakia bidhaa: {error}</div>
        ) : products.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-[#e9e1d4] bg-white px-5 py-14 text-center">
            <p className="text-2xl font-black">Hakuna bidhaa katika category hii kwa sasa.</p>
            <p className="mt-2 text-sm text-[#746b61]">Jaribu category nyingine au tembelea tena baadaye.</p>
            {category && <Link href="/shop" className="mt-5 inline-flex rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white">Angalia categories zote</Link>}
          </div>
        ) : (
          <>
            <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {products.map((product) => (
                <article key={product.id} className="group overflow-hidden rounded-2xl border border-[#e9e1d4] bg-white transition hover:-translate-y-1 hover:shadow-lg">
                  <Link href={`/products/${product.id}`} className="block">
                    <div className="relative aspect-[4/5] overflow-hidden bg-[#f3ece3]">
                      {premiumProductIds.has(product.id) && <div className="absolute right-2 top-2 z-10"><PremiumSellerBadge /></div>}
                      {product.image_url ? <Image src={product.image_url} alt={product.name} fill unoptimized sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw" className="object-cover transition duration-500 group-hover:scale-105" /> : <div className="grid h-full place-items-center text-4xl">📦</div>}
                    </div>
                    <div className="p-3 pb-2 sm:p-4 sm:pb-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-[#9a6b20]">{product.category}</p>
                      <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold">{product.name}</h3>
                      {product.original_customer_price != null ? <div className="mt-2"><span className="mr-2 rounded-full bg-red-600 px-2 py-1 text-[9px] font-black text-white">PUNGUZO</span><p className="mt-1 text-xs font-semibold text-[#928779] line-through">{money(product.original_customer_price)}</p><p className="text-base font-black text-[#d17a00]">{money(product.customer_price)}</p></div> : <p className="mt-2 text-sm font-black">{money(product.customer_price)}</p>}
                      <p className="mt-1 text-[11px] text-[#8a8175]">Stock: {product.stock} {product.quantity_unit && product.quantity_unit !== "piece" ? quantityUnitLabel(product.quantity_unit) : ""}</p>
                    </div>
                  </Link>
                  <div className="grid grid-cols-2 gap-2 px-3 pb-3 sm:px-4 sm:pb-4">
                    <button type="button" onClick={() => { addItem({ id: product.id, name: product.name, price: product.customer_price, original_price: product.original_customer_price ?? undefined, customer_price: product.customer_price, original_customer_price: product.original_customer_price, image_url: product.image_url, category: product.category, stock: product.stock, quantity_unit: product.quantity_unit }); setAddedProductId(product.id); }} disabled={product.stock < 1} className="rounded-lg border border-[#e79508] px-2 py-2.5 text-[11px] font-bold text-[#9a6200] transition hover:bg-[#fff7e9] disabled:cursor-not-allowed disabled:opacity-50">
                      {addedProductId === product.id ? "Imeongezwa ✓" : "＋ Kikapuni"}
                    </button>
                    <button type="button" onClick={() => { addItem({ id: product.id, name: product.name, price: product.customer_price, original_price: product.original_customer_price ?? undefined, customer_price: product.customer_price, original_customer_price: product.original_customer_price, image_url: product.image_url, category: product.category, stock: product.stock, quantity_unit: product.quantity_unit }); router.push("/cart"); }} disabled={product.stock < 1} className="rounded-lg bg-[#e79508] px-2 py-2.5 text-[11px] font-bold text-white transition hover:bg-[#cf8100] disabled:cursor-not-allowed disabled:opacity-50">
                      Nunua sasa
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {hasMore && <div className="mt-9 text-center"><button type="button" disabled={loadingMore} onClick={() => void loadProducts(false)} className="inline-flex items-center rounded-xl border border-[#d9cbb9] bg-white px-7 py-3 text-sm font-bold hover:border-[#e79508] disabled:opacity-60">{loadingMore ? "Inapakia..." : "Pakia bidhaa zaidi"}</button></div>}
          </>
        )}
      </div>
    </main>
  );
}
