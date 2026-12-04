"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getCustomerPrice } from "@/components/cart/CartProvider";
import PremiumSellerBadge from "@/components/seller/PremiumSellerBadge";

export type ShowcaseProduct = {
  id: number;
  name: string;
  price: number | null;
  category: string | null;
  image_url: string | null;
  stock: number | null;
};

type Props = {
  products: ShowcaseProduct[];
  sw: boolean;
  premiumProductIds: Set<number>;
};

const fallbackImage =
  "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=85";

function formatPrice(price: number | null, sw: boolean) {
  if (price === null || !Number.isFinite(Number(price)) || Number(price) < 0) {
    return sw ? "Bei haijawekwa" : "Price not set";
  }

  return `TSh ${getCustomerPrice(Number(price)).toLocaleString("en-TZ", {
    maximumFractionDigits: 0,
  })}`;
}

function ProductCard({ product, sw, isPremium }: { product: ShowcaseProduct; sw: boolean; isPremium: boolean }) {
  const [imageSrc, setImageSrc] = useState(product.image_url || fallbackImage);

  return (
    <article className="h-full w-full">
      <Link
        href={`/products/${product.id}`}
        className="group block h-full overflow-hidden rounded-2xl border border-[#ead9c5] bg-white shadow-[0_3px_12px_rgba(70,48,25,0.05)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_12px_28px_rgba(70,48,25,0.13)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e79508] focus-visible:ring-offset-2"
        aria-label={`${product.name} — ${formatPrice(product.price, sw)}`}
      >
        <div className="relative aspect-[4/4.7] overflow-hidden bg-[#f3ece3]">
          <Image
            src={imageSrc}
            alt={product.name}
            fill
            unoptimized
            sizes="(max-width: 640px) 44vw, (max-width: 1024px) 29vw, 19vw"
            onError={() => {
              if (imageSrc !== fallbackImage) setImageSrc(fallbackImage);
            }}
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
          {isPremium && (
            <div className="absolute right-2 top-2 z-10">
              <PremiumSellerBadge />
            </div>
          )}
          <span className="absolute left-2 top-2 rounded-full bg-[#292622]/85 px-2.5 py-1 text-[9px] font-bold tracking-wide text-white sm:left-3 sm:top-3 sm:text-[10px]">
            {sw ? "BIDHAA" : "PRODUCT"}
          </span>
        </div>

        <div className="p-3 sm:p-4">
          <p className="truncate text-[9px] font-bold uppercase tracking-[0.09em] text-[#a66b0a] sm:text-[10px]">
            {product.category || (sw ? "Bidhaa" : "Product")}
          </p>
          <h3 className="mt-1.5 line-clamp-2 min-h-10 text-[12px] font-bold leading-5 text-[#25221f] sm:text-[13px]">
            {product.name}
          </h3>
          <p className="mt-2 text-[12px] font-black text-[#25221f] sm:text-[14px]">
            {formatPrice(product.price, sw)}
          </p>
          <p className="mt-1.5 text-[10px] text-[#81776b]">
            {sw ? "Stock:" : "Available:"} {product.stock ?? 0}
          </p>
        </div>
      </Link>
    </article>
  );
}

export default function LatestProductsCarousel({ products, sw, premiumProductIds }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [paused, setPaused] = useState(false);
  const [canMove, setCanMove] = useState(false);
  const cardSizing = products.length === 1
    ? "basis-[70%] sm:basis-[42%] lg:basis-[24%]"
    : products.length === 2
      ? "basis-[48%] sm:basis-[48%] lg:basis-[32%]"
      : "basis-[44%] sm:basis-[29%] lg:basis-[19%]";

  const updateOverflow = useCallback(() => {
    const track = trackRef.current;
    setCanMove(Boolean(track && track.scrollWidth > track.clientWidth + 8));
  }, []);

  useEffect(() => {
    updateOverflow();
    const track = trackRef.current;
    if (!track) return;

    const observer = new ResizeObserver(updateOverflow);
    observer.observe(track);
    return () => observer.disconnect();
  }, [products.length, updateOverflow]);

  const move = useCallback((direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;

    const firstCard = track.firstElementChild as HTMLElement | null;
    const cardWidth = firstCard?.getBoundingClientRect().width ?? track.clientWidth * 0.45;
    const styles = window.getComputedStyle(track);
    const gap = Number.parseFloat(styles.columnGap || styles.gap || "16") || 16;
    const distance = (cardWidth + gap) * (direction > 0 ? 2 : -2);
    const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
    const atStart = track.scrollLeft <= 8;

    if (direction > 0 && atEnd) {
      track.scrollTo({ left: 0, behavior });
    } else if (direction < 0 && atStart) {
      track.scrollTo({ left: track.scrollWidth, behavior });
    } else {
      track.scrollBy({ left: distance, behavior });
    }
  }, []);

  const pauseBriefly = useCallback(() => {
    setPaused(true);
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => setPaused(false), 5000);
  }, []);

  useEffect(() => {
    if (!canMove || paused || products.length < 3) return;

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) return;

    const timer = setInterval(() => move(1), 4200);
    return () => clearInterval(timer);
  }, [canMove, paused, products.length, move]);

  useEffect(() => () => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
  }, []);

  if (products.length === 0) return null;

  return (
    <div>
      <div
        className="relative"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setPaused(false);
          }
        }}
        onTouchStart={pauseBriefly}
        onTouchEnd={pauseBriefly}
      >
        <div
          ref={trackRef}
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-4"
          aria-label={sw ? "Bidhaa mpya zinazopatikana" : "Latest available products"}
          tabIndex={0}
          onScroll={updateOverflow}
        >
          {products.map((product) => (
            <div key={product.id} className={`min-w-0 shrink-0 snap-start ${cardSizing}`}>
              <ProductCard product={product} sw={sw} isPremium={premiumProductIds.has(product.id)} />
            </div>
          ))}
        </div>

        {canMove && (
          <>
            <button
              type="button"
              onClick={() => { pauseBriefly(); move(-1); }}
              aria-label={sw ? "Bidhaa zilizotangulia" : "Previous products"}
              className="absolute -left-3 top-[38%] z-10 flex h-9 w-9 items-center justify-center rounded-full border border-[#ead9c5] bg-white text-[#292622] shadow-lg transition hover:bg-[#e79508] hover:text-white sm:-left-4 sm:h-10 sm:w-10"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              onClick={() => { pauseBriefly(); move(1); }}
              aria-label={sw ? "Bidhaa zinazofuata" : "Next products"}
              className="absolute -right-3 top-[38%] z-10 flex h-9 w-9 items-center justify-center rounded-full border border-[#ead9c5] bg-white text-[#292622] shadow-lg transition hover:bg-[#e79508] hover:text-white sm:-right-4 sm:h-10 sm:w-10"
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>
      <p className="mt-1 text-center text-[10px] text-[#887d70] sm:hidden">
        {sw ? "Telezesha kuona bidhaa zaidi" : "Swipe to explore more products"}
      </p>
    </div>
  );
}
