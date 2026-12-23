
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Crown, Sparkles } from "lucide-react";
import { publicSupabase } from "@/lib/supabase-public";
import PremiumSellerBadge from "@/components/seller/PremiumSellerBadge";

type PremiumShowcaseProduct = {
  product_id: number;
  product_name: string;
  price: number | string;
  category: string | null;
  image_url: string | null;
  stock: number;
  seller_name: string | null;
  membership_expires_at: string;
  customer_price?: number | null;
};

function money(value: number | string | null | undefined) {
  const amount = Number(value);

  if (value == null || !Number.isFinite(amount) || amount < 0) {
    return "Bei haijawekwa";
  }

  return `TSh ${amount.toLocaleString("en-US", {
    maximumFractionDigits: 0,
  })}`;
}

export default function PremiumShowcase() {
  const [products, setProducts] = useState<PremiumShowcaseProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadShowcase = useCallback(async () => {
    const requestId = ++requestIdRef.current;

    setLoading(true);

    try {
      // Public session-free client prevents expired customer JWT
      // from breaking this public Premium Showcase request.
      const { data, error } = await publicSupabase.rpc(
        "get_premium_showcase_products",
        {
          p_limit: 12,
        }
      );

      if (error) {
        throw error;
      }

      const showcaseRows = (data ?? []) as PremiumShowcaseProduct[];
      const pricingMap = new Map<number, number>();
      if (showcaseRows.length > 0) {
        const { data: priceRows, error: priceError } = await publicSupabase.rpc(
          "get_selbu_public_product_customer_prices",
          { p_product_ids: showcaseRows.map((product) => product.product_id) }
        );
        if (priceError) {
          console.error("PREMIUM SHOWCASE CUSTOMER PRICE ERROR", priceError.message);
        } else {
          for (const row of priceRows ?? []) {
            pricingMap.set(Number(row.product_id), Number(row.customer_price));
          }
        }
      }

      if (requestId === requestIdRef.current) {
        setProducts(showcaseRows.map((product) => ({
          ...product,
          customer_price: pricingMap.get(product.product_id) ?? null,
        })));
        setLoadError(false);
      }
    } catch (error) {
      const details =
        error && typeof error === "object"
          ? (error as Record<string, unknown>)
          : { message: String(error) };

      console.error("PREMIUM SHOWCASE SUPABASE ERROR DETAILS", {
        message: details.message ?? "Unknown Supabase error",
        code: details.code,
        details: details.details,
        hint: details.hint,
      });

      if (requestId === requestIdRef.current) {
        setProducts([]);
        setLoadError(true);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  // Initial loading is scheduled asynchronously to avoid
  // synchronous state updates inside the effect.
  useEffect(() => {
    const initialLoadTimer = window.setTimeout(() => {
      void loadShowcase();
    }, 0);

    return () => {
      window.clearTimeout(initialLoadTimer);

      requestIdRef.current += 1;

      if (resumeTimerRef.current) {
        clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
    };
  }, [loadShowcase]);

  const pauseTemporarily = useCallback(() => {
    setPaused(true);

    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }

    resumeTimerRef.current = setTimeout(() => {
      setPaused(false);
      resumeTimerRef.current = null;
    }, 7000);
  }, []);

  const move = useCallback(
    (direction: -1 | 1) => {
      const element = scrollRef.current;

      if (!element) return;

      const card = element.querySelector<HTMLElement>(
        "[data-premium-card]"
      );

      const distance = card
        ? card.offsetWidth + 16
        : Math.max(260, element.clientWidth * 0.8);

      element.scrollBy({
        left: direction * distance,
        behavior: "smooth",
      });

      pauseTemporarily();
    },
    [pauseTemporarily]
  );

  // Automatic carousel movement.
  useEffect(() => {
    if (paused || products.length < 2) {
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (reducedMotion) {
      return;
    }

    const timer = window.setInterval(() => {
      const element = scrollRef.current;

      if (!element) return;

      const atEnd =
        element.scrollLeft + element.clientWidth >=
        element.scrollWidth - 8;

      if (atEnd) {
        element.scrollTo({
          left: 0,
          behavior: "smooth",
        });
      } else {
        const card = element.querySelector<HTMLElement>(
          "[data-premium-card]"
        );

        element.scrollBy({
          left: card ? card.offsetWidth + 16 : 280,
          behavior: "smooth",
        });
      }
    }, 5600);

    return () => {
      window.clearInterval(timer);
    };
  }, [paused, products.length]);

  // Hide the section when there are no eligible Premium products.
  if (loading && products.length === 0 && !loadError) {
    return null;
  }

  if (!loading && products.length === 0 && !loadError) {
    return null;
  }

  return (
    <section
      aria-labelledby="premium-showcase-title"
      className="bg-[#211f1b] py-14 text-white sm:py-16"
    >
      <div className="mx-auto max-w-[1500px] px-5 sm:px-8 lg:px-12">
        {/* Section heading */}
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-extrabold tracking-[0.2em] text-[#e7bd62]">
              <Crown size={15} />
              SELBU MARKET PREMIUM
            </p>

            <h2
              id="premium-showcase-title"
              className="mt-2 font-serif text-3xl font-bold sm:text-4xl"
            >
              PREMIUM SHOWCASE
            </h2>

            <p className="mt-2 max-w-xl text-sm text-white/65">
              Discover products from SELBU MARKET Premium Sellers.
            </p>
          </div>

          {!loadError && products.length > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => move(-1)}
                aria-label="Previous Premium products"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-white transition hover:border-[#e7bd62] hover:text-[#e7bd62]"
              >
                <ChevronLeft size={20} />
              </button>

              <button
                type="button"
                onClick={() => move(1)}
                aria-label="Next Premium products"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-white transition hover:border-[#e7bd62] hover:text-[#e7bd62]"
              >
                <ChevronRight size={20} />
              </button>
            </div>
          )}
        </div>

        {/* Error state */}
        {loadError ? (
          <div className="rounded-2xl border border-white/15 bg-white/5 px-5 py-8 text-center">
            <p className="text-sm text-white/75">
              Premium Showcase haikuweza kupakia kwa sasa.
              Bidhaa za kawaida zinaendelea kupatikana kwenye SELBU MARKET.
            </p>

            <button
              type="button"
              onClick={() => void loadShowcase()}
              disabled={loading}
              className="mt-4 rounded-full bg-[#e7bd62] px-5 py-2.5 text-xs font-bold text-[#211f1b] transition hover:bg-[#f1ce7a] disabled:opacity-60"
            >
              {loading ? "Inapakia..." : "Jaribu tena"}
            </button>
          </div>
        ) : (
          /* Products carousel */
          <div
            ref={scrollRef}
            className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-4 [scrollbar-width:thin] [scrollbar-color:#8c713d_transparent]"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null
                )
              ) {
                setPaused(false);
              }
            }}
            onTouchStart={pauseTemporarily}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") {
                move(1);
              }

              if (event.key === "ArrowLeft") {
                move(-1);
              }
            }}
            tabIndex={0}
            aria-label="Premium Seller product carousel"
          >
            {products.map((product) => (
              <Link
                key={product.product_id}
                href={`/products/${product.product_id}`}
                data-premium-card
                className="group relative w-[min(76vw,270px)] shrink-0 snap-start overflow-hidden rounded-2xl border border-[#8d713c]/45 bg-[#302c25] transition hover:-translate-y-1 hover:border-[#e7bd62] hover:shadow-[0_12px_35px_rgba(0,0,0,0.28)]"
              >
                <div className="relative aspect-[4/5] overflow-hidden bg-[#413a2f]">
                  {product.image_url ? (
                    <Image
                      src={product.image_url}
                      alt={product.product_name}
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 76vw, 270px"
                      className="object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="grid h-full place-items-center text-4xl text-white/40">
                      📦
                    </div>
                  )}

                  <div className="absolute right-2 top-2">
                    <PremiumSellerBadge />
                  </div>

                  <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-semibold text-white">
                    <Sparkles
                      size={11}
                      className="text-[#e7bd62]"
                    />
                    SELBU PREMIUM
                  </span>
                </div>

                <div className="p-4">
                  <p className="truncate text-[10px] font-bold uppercase tracking-[0.12em] text-[#d7b56b]">
                    {product.category || "Bidhaa"}
                  </p>

                  <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold text-white">
                    {product.product_name}
                  </h3>

                  <p className="mt-3 text-base font-black text-[#f1ce7a]">
                    {money(product.customer_price)}
                  </p>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-[10px] text-white/60">
                    <span className="truncate">
                      {product.seller_name || "Premium Seller"}
                    </span>

                    <span className="shrink-0">
                      Stock: {product.stock}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}

        <p className="mt-1 text-[10px] text-white/40">
          Premium status represents a paid membership, not independent
          identity or product verification.
        </p>
      </div>
    </section>
  );
}
