
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import BrandLogo from "@/components/BrandLogo";
import { publicSupabase } from "@/lib/supabase-public";
import { useLanguage } from "@/components/LanguageProvider";
import { useAuth } from "@/components/shared/AuthProvider";
import { useCart } from "@/components/cart/CartProvider";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { quantityUnitLabel } from "@/lib/product-quantity";
import PremiumShowcase from "@/components/seller/PremiumShowcase";
import PremiumSellerBadge from "@/components/seller/PremiumSellerBadge";
import { useRouter } from "next/navigation";

const categoryImages: Record<string, string> = {
  "Electronics": "https://images.unsplash.com/photo-1498049794561-7780e7231661?w=700&q=85",
  "Phones & Tablets": "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=700&q=85",
  "Fashion": "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=700&q=85",
  "Shoes": "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=700&q=85",
  "Bags & Accessories": "https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=700&q=85",
  "Home & Furniture": "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=700&q=85",
  "Beauty & Health": "https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=700&q=85",
  "Sports & Fitness": "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=700&q=85",
  "Animals & Plants": "https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=700&q=85",
  "Food & Drinks": "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=700&q=85",
  "Other": "https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?w=700&q=85",
};

const heroSlides = [
  "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1617038220319-276d3cfab638?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=2000&q=90&fit=crop&auto=format",
  "/hero-slides/07-slide-image.jpg",
  "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1551797802-f2dd1ec0033e?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1542838132-92c53300491e?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1485955900006-10f4d324d411?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1552053831-71594a27632d?w=2000&q=90&fit=crop&auto=format",
  "https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=2000&q=90&fit=crop&auto=format"
];

type Product = {
  id: number;
  name: string;
  description: string | null;
  price: number | null;
  category: string | null;
  image_url: string | null;
  stock: number | null;
  quantity_unit?: string;
  is_active: boolean;
  status: string;
  moderation_status: string;
  created_at?: string;
  offer_price?: number;
  original_price?: number;
  customer_price?: number | null;
  original_customer_price?: number | null;
};

const fallbackProductImage =
  "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=85";

const whiteButtonText = {
  color: "#ffffff",
  WebkitTextFillColor: "#ffffff",
};

function ArrowIcon() {
  return <span aria-hidden="true">→</span>;
}

function SearchIcon() {
  return (
    <svg
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="21" r="1" />
      <circle cx="19" cy="21" r="1" />
      <path d="M2 2h2l2.6 12.2a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6L22 7H5" />
    </svg>
  );
}

function ProfileIcon() {
  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="5" />
      <path d="M3 22c0-5 3.6-8 9-8s9 3 9 8z" />
    </svg>
  );
}

function prioritizeHomepageProducts(
  rows: Product[],
  premiumIds: Set<number>,
  representativePremiumIds: Set<number>
): Product[] {
  // Premium Showcase selects at most one product per Premium seller.
  // Put those representatives first, then other Premium and regular listings.
  const representatives = rows.filter((product) => representativePremiumIds.has(product.id));
  const remainingPremium = rows.filter(
    (product) => premiumIds.has(product.id) && !representativePremiumIds.has(product.id)
  );
  const regular = rows.filter((product) => !premiumIds.has(product.id));
  return [...representatives, ...remainingPremium, ...regular];
}

export default function Home() {
  const { language } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const { itemCount, addItem } = useCart();
  const [addedHomeProductId, setAddedHomeProductId] = useState<number | null>(null);
  const router = useRouter();
  const sw = language === "sw";

  const [activeHeroSlide, setActiveHeroSlide] = useState(0);

  useEffect(() => {
    const slideTimer = window.setInterval(() => {
      setActiveHeroSlide((current) => (current + 1) % heroSlides.length);
    }, 5000);

    return () => window.clearInterval(slideTimer);
  }, []);

  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [premiumProductIds, setPremiumProductIds] = useState<Set<number>>(new Set());
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const productsScrollRef = useRef<HTMLDivElement>(null);
  const [productsCarouselPaused, setProductsCarouselPaused] = useState(false);
  const productsResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pauseProductsCarouselTemporarily = () => {
    setProductsCarouselPaused(true);
    if (productsResumeTimerRef.current) {
      clearTimeout(productsResumeTimerRef.current);
    }
    productsResumeTimerRef.current = setTimeout(() => {
      setProductsCarouselPaused(false);
      productsResumeTimerRef.current = null;
    }, 7000);
  };

  const moveProductsCarousel = (direction: -1 | 1) => {
    const element = productsScrollRef.current;
    if (!element) return;
    const card = element.querySelector<HTMLElement>("[data-home-product-card]");
    const distance = card ? card.offsetWidth + 16 : Math.max(260, element.clientWidth * 0.8);
    element.scrollBy({ left: direction * distance, behavior: "smooth" });
    pauseProductsCarouselTemporarily();
  };

  useEffect(() => {
    return () => {
      if (productsResumeTimerRef.current) {
        clearTimeout(productsResumeTimerRef.current);
      }
    };
  }, []);


  useEffect(() => {
    let isMounted = true;

    async function loadProducts() {
      setLoadingProducts(true);
      setProductsError(null);

      try {
        // Homepage catalog reads are intentionally anonymous/public. They must
        // never inherit an expired buyer/seller JWT from the authenticated client.
        const { data, error } = await publicSupabase
          .from("products")
          .select(
            "id, name, description, price, category, image_url, stock, quantity_unit, is_active, status, moderation_status, created_at"
          )
          .eq("is_active", true)
          .eq("status", "active")
          .eq("moderation_status", "approved")
          .gt("stock", 0)
          .is("archived_at", null)
          .order("created_at", { ascending: false })
          .limit(48);

        if (!isMounted) return;

        if (error) {
          throw error;
        }

        const baseRows = (data ?? []) as Product[];
        const productIds = baseRows.map((product) => product.id);
        let rows = baseRows;
        if (productIds.length > 0) {
          const now = new Date().toISOString();
          const { data: offerRows, error: offerError } = await publicSupabase
            .from("product_price_offers")
            .select("product_id, original_price, offer_price")
            .in("product_id", productIds)
            .eq("is_active", true)
            .lte("starts_at", now)
            .or(`ends_at.is.null,ends_at.gt.${now}`);
          if (!offerError && offerRows) {
            const offerMap = new Map(offerRows.map((offer) => [Number(offer.product_id), offer]));
            rows = baseRows.map((product) => {
              const offer = offerMap.get(product.id);
              return offer && Number(offer.original_price) === Number(product.price) && Number(offer.offer_price) < Number(product.price)
                ? { ...product, original_price: Number(offer.original_price), offer_price: Number(offer.offer_price) }
                : product;
            });
          } else if (offerError) {
            console.error("HOMEPAGE PRODUCT OFFERS LOOKUP ERROR", offerError.message);
          }
        }
        const pricingMap = new Map<number, { customer_price: number; original_customer_price: number | null }>();
        for (let index = 0; index < productIds.length; index += 30) {
          const { data: priceRows, error: priceError } = await publicSupabase.rpc(
            "get_selbu_product_customer_prices",
            { p_product_ids: productIds.slice(index, index + 30) }
          );
          if (priceError) {
            console.error("HOMEPAGE CUSTOMER PRICE LOOKUP ERROR", priceError.message);
            continue;
          }
          for (const row of priceRows ?? []) {
            pricingMap.set(Number(row.product_id), {
              customer_price: Number(row.customer_price),
              original_customer_price: row.original_customer_price == null ? null : Number(row.original_customer_price),
            });
          }
        }
        rows = rows.map((product) => {
          const pricing = pricingMap.get(product.id);
          return {
            ...product,
            customer_price: pricing?.customer_price ?? null,
            original_customer_price: pricing?.original_customer_price ?? null,
          };
        });

        let activePremiumIds = new Set<number>();
        let representativePremiumIds = new Set<number>();

        if (productIds.length > 0) {
          try {
            const [premiumResult, showcaseResult] = await Promise.all([
              publicSupabase.rpc("get_premium_product_badge_status", {
                p_product_ids: productIds,
              }),
              publicSupabase.rpc("get_premium_showcase_products", { p_limit: 24 }),
            ]);

            if (premiumResult.error) {
              console.error("HOMEPAGE PREMIUM BADGE LOOKUP ERROR", {
                message: premiumResult.error.message,
                code: premiumResult.error.code,
                details: premiumResult.error.details,
                hint: premiumResult.error.hint,
              });
            } else {
              activePremiumIds = new Set(
                ((premiumResult.data ?? []) as { product_id: number; is_premium: boolean }[])
                  .filter((row) => row.is_premium)
                  .map((row) => row.product_id)
              );
            }

            if (showcaseResult.error) {
              console.error("HOMEPAGE PREMIUM ROTATION LOOKUP ERROR", {
                message: showcaseResult.error.message,
                code: showcaseResult.error.code,
                details: showcaseResult.error.details,
                hint: showcaseResult.error.hint,
              });
            } else {
              representativePremiumIds = new Set(
                ((showcaseResult.data ?? []) as { product_id: number }[]).map((row) => row.product_id)
              );
            }
          } catch (premiumLookupError) {
            // Premium lookup failure must never hide otherwise valid public products.
            console.error("HOMEPAGE PREMIUM LOOKUP REQUEST FAILED", {
              message: premiumLookupError instanceof Error
                ? premiumLookupError.message
                : String(premiumLookupError),
            });
          }
        }

        // The public showcase RPC confirms current Premium eligibility for its
        // representative products, even if the badge-status RPC had a problem.
        for (const productId of representativePremiumIds) {
          activePremiumIds.add(productId);
        }
        if (isMounted) {
          setPremiumProductIds(activePremiumIds);
          setProducts(prioritizeHomepageProducts(rows, activePremiumIds, representativePremiumIds));
        }
      } catch (error) {
        if (!isMounted) return;

        console.error("HOMEPAGE PUBLIC PRODUCTS ERROR", {
          message: error instanceof Error ? error.message : String(error),
          code: typeof error === "object" && error !== null && "code" in error ? error.code : undefined,
          details: typeof error === "object" && error !== null && "details" in error ? error.details : undefined,
          hint: typeof error === "object" && error !== null && "hint" in error ? error.hint : undefined,
        });

        setProductsError(
          sw
            ? "Imeshindikana kupakia bidhaa. Tafadhali jaribu tena baadaye."
            : "We couldn't load products. Please try again later."
        );

        setProducts([]);
      } finally {
        if (isMounted) {
          setLoadingProducts(false);
        }
      }
    }

    loadProducts();

    return () => {
      isMounted = false;
    };
  }, [sw]);

  const term = search.trim().toLowerCase();

  const filteredProducts = products.filter((product) =>
    `${product.name} ${product.category ?? ""} ${product.description ?? ""}`
      .toLowerCase()
      .includes(term)
  );

  useEffect(() => {
    if (productsCarouselPaused || filteredProducts.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setInterval(() => {
      const element = productsScrollRef.current;
      if (!element) return;
      const atEnd = element.scrollLeft + element.clientWidth >= element.scrollWidth - 8;
      if (atEnd) {
        element.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        const card = element.querySelector<HTMLElement>("[data-home-product-card]");
        element.scrollBy({ left: card ? card.offsetWidth + 16 : 280, behavior: "smooth" });
      }
    }, 5200);

    return () => window.clearInterval(timer);
  }, [productsCarouselPaused, filteredProducts.length]);


  // Bei inayoonekana kwa mteja: bei ya muuzaji + commission.
  // Bei halisi ya muuzaji haibadilishwi kwenye database au kikapu.
  const formatPrice = (price: number | null) => {
    if (
      price === null ||
      !Number.isFinite(Number(price)) ||
      Number(price) < 0
    ) {
      return sw ? "Bei haijawekwa" : "Price not set";
    }

    return `TSh ${Number(price).toLocaleString("en-US", {
      maximumFractionDigits: 0,
    })}`;
  };

  return (
    <main className="min-h-screen overflow-hidden bg-[#fffaf4] text-[#25221f]">
      {/* ANNOUNCEMENT BAR */}
      <div className="flex min-h-[47px] items-center justify-center gap-3 bg-[#292622] px-3 text-center text-[10px] tracking-[0.08em] text-white sm:gap-10 sm:text-[14px]">
        <span className="shrink-0 text-xl text-[#e79508]">✦</span>
        <p>
          {sw ? (
            <>
              KARIBU <b>SELBU MARKET</b> — NUNUA NA UZA{" "}
              <b>BIDHAA MTANDAONI</b>
            </>
          ) : (
            <>
              WELCOME TO <b>SELBU MARKET</b> — BUY AND SELL{" "}
              <b>PRODUCTS ONLINE</b>
            </>
          )}
        </p>
        <span className="shrink-0 text-xl text-[#e79508]">✦</span>
      </div>

      {/* RESPONSIVE HEADER */}
      <header className="relative z-30 border-b border-[#e9d9c5] bg-[#f8ecdf]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1500px] items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 sm:py-4 lg:px-10 xl:px-14">
          {/* LOGO */}
          <Link
            href="/"
            className="flex min-w-0 shrink-0 items-center"
            aria-label="SELBU MARKET Home"
          >
            <BrandLogo size="small" showTagline />
          </Link>

          {/* DESKTOP NAVIGATION */}
          <nav className="hidden items-center gap-5 text-[13px] font-medium text-[#292622] xl:flex 2xl:gap-7 2xl:text-[14px]">
            <a href="#products" className="transition hover:text-[#e79508]">
              {sw ? "Nunua Bidhaa" : "Buy Products"}
            </a>

            <a href="#categories" className="transition hover:text-[#e79508]">
              {sw ? "Makundi" : "Categories"}
            </a>

            <a href="#offers" className="transition hover:text-[#e79508]">
              {sw ? "Ofa" : "Offers"}
            </a>

            <a href="/sell" className="transition hover:text-[#e79508]">
              {sw ? "Uza Bidhaa" : "Sell Products"}
            </a>

            <Link href="/services" className="transition hover:text-[#e79508]">
              {sw ? "Huduma" : "Services"}
            </Link>
          </nav>

          {/* HEADER ACTIONS */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 lg:gap-3">
            <div className="hidden xl:block">
              <LanguageSwitcher />
            </div>

            {/* CART */}
            <a
              href="/cart"
              aria-label={sw ? "Kikapu" : "Shopping cart"}
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e5d7c6] bg-white/80 text-[12px] font-semibold transition hover:bg-[#f1dfca] sm:h-11 sm:w-auto sm:gap-2 sm:px-4"
            >
              <CartIcon />

              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e79508] px-1 text-[10px] text-white sm:static sm:h-5 sm:min-w-5 sm:px-0">
                {itemCount}
              </span>

              <span className="hidden sm:inline">
                {sw ? "Kikapu" : "Cart"}
              </span>
            </a>

            {/* DESKTOP ACCOUNT */}
            <a
              href={authLoading || user ? "/account" : "/login"}
              className="hidden text-[13px] font-medium text-[#292622] transition hover:text-[#e79508] xl:block"
            >
              {sw ? "Akaunti" : "Account"}
            </a>

            {/* PROFILE */}
            <a
              href={authLoading || user ? "/account" : "/login"}
              aria-label={sw ? "Wasifu wangu" : "My profile"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e5d7c6] bg-white text-[#292622] transition hover:bg-[#f1dfca] sm:h-11 sm:w-11 lg:h-12 lg:w-12"
            >
              <ProfileIcon />
            </a>

            {/* MOBILE MENU BUTTON */}
            <button
              type="button"
              onClick={() =>
                setIsMobileMenuOpen((previous) => !previous)
              }
              aria-label={
                isMobileMenuOpen
                  ? sw
                    ? "Funga menyu"
                    : "Close menu"
                  : sw
                    ? "Fungua menyu"
                    : "Open menu"
              }
              aria-expanded={isMobileMenuOpen}
              aria-controls="selbu-mobile-navigation"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e5d7c6] bg-white text-[#292622] transition hover:bg-[#f1dfca] xl:hidden sm:h-11 sm:w-11"
            >
              {isMobileMenuOpen ? (
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              ) : (
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* MOBILE AND TABLET NAVIGATION */}
        {isMobileMenuOpen && (
          <div
            id="selbu-mobile-navigation"
            className="border-t border-[#e9d9c5] bg-[#fffaf4] px-4 py-4 shadow-lg xl:hidden"
          >
            <nav className="mx-auto grid max-w-[1500px] grid-cols-2 gap-2 sm:grid-cols-4">
              <a
                href="#products"
                onClick={() => setIsMobileMenuOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-semibold text-[#292622] transition hover:bg-[#f2dfca] hover:text-[#e79508]"
              >
                {sw ? "Nunua Bidhaa" : "Buy Products"}
              </a>

              <a
                href="#categories"
                onClick={() => setIsMobileMenuOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-semibold text-[#292622] transition hover:bg-[#f2dfca] hover:text-[#e79508]"
              >
                {sw ? "Makundi" : "Categories"}
              </a>

              <a
                href="#offers"
                onClick={() => setIsMobileMenuOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-semibold text-[#292622] transition hover:bg-[#f2dfca] hover:text-[#e79508]"
              >
                {sw ? "Ofa" : "Offers"}
              </a>

              <Link
                href="/services"
                onClick={() => setIsMobileMenuOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-semibold text-[#292622] transition hover:bg-[#f2dfca] hover:text-[#e79508]"
              >
                {sw ? "Huduma" : "Services"}
              </Link>

              <a
                href="/sell"
                onClick={() => setIsMobileMenuOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-semibold text-[#292622] transition hover:bg-[#f2dfca] hover:text-[#e79508]"
              >
                {sw ? "Uza Bidhaa" : "Sell Products"}
              </a>

              <a
                href={authLoading || user ? "/account" : "/login"}
                onClick={() => setIsMobileMenuOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-semibold text-[#292622] transition hover:bg-[#f2dfca] hover:text-[#e79508]"
              >
                {sw ? "Akaunti Yangu" : "My Account"}
              </a>
            </nav>

            {/* MOBILE LANGUAGE SWITCHER */}
            <div className="mx-auto mt-3 flex max-w-[1500px] items-center justify-between border-t border-[#e9d9c5] pt-3">
              <span className="text-xs font-semibold text-[#625f58]">
                {sw ? "Chagua lugha" : "Choose language"}
              </span>

              <LanguageSwitcher />
            </div>
          </div>
        )}
      </header>

      {/* RESPONSIVE HERO — automatic visual slideshow */}
      <section
        id="home"
        className="relative isolate w-full overflow-hidden bg-[#f2dfca]"
        aria-label={sw ? "Karibu SELBU MARKET" : "Welcome to SELBU MARKET"}
      >
        {/* ORIGINAL SELBU MARKET SLIDESHOW */}
        <div className="absolute inset-0 -z-20 overflow-hidden" aria-hidden="true">
          {heroSlides.map((image, index) => (
            <div
              key={image}
              aria-hidden={activeHeroSlide !== index}
              className="absolute inset-0 bg-cover bg-center transition-opacity duration-1000 ease-in-out"
              style={{
                backgroundImage: `url('${image}')`,
                backgroundPosition: [
                  "center 46%",
                  "center 44%",
                  "center 48%",
                  "center 50%",
                  "center 46%",
                  "center 48%",
                  "center 45%",
                  "center 48%",
                  "center 46%",
                  "center 48%",
                  "center 46%",
                  "center 48%",
                  "center 46%",
                ][index] ?? "72% 46%",
                opacity: activeHeroSlide === index ? 1 : 0,
              }}
            />
          ))}
        </div>

        {/* RESPONSIVE CONTRAST LAYERS: preserve the slideshow while keeping copy readable on bright and dark images. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 sm:hidden"
          style={{
            background:
              "linear-gradient(180deg, rgba(255,246,234,0.94) 0%, rgba(255,246,234,0.90) 48%, rgba(255,246,234,0.82) 100%)",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 hidden sm:block"
          style={{
            background:
              "linear-gradient(90deg, rgba(255,244,229,0.99) 0%, rgba(255,244,229,0.96) 36%, rgba(255,244,229,0.84) 61%, rgba(255,244,229,0.48) 84%, rgba(255,244,229,0.24) 100%)",
          }}
        />
        <div className="mx-auto flex min-h-[540px] w-full max-w-[1500px] items-center px-5 py-12 sm:min-h-[540px] sm:px-10 sm:py-16 lg:min-h-[500px] lg:px-14">
          <div className="relative z-10 w-full max-w-[590px] bg-transparent p-0 sm:max-w-[680px]">
            <p className="mb-4 text-[10px] font-bold tracking-[0.2em] text-[#684000] [text-shadow:0_1px_1px_rgba(255,250,242,1),0_2px_8px_rgba(255,250,242,0.9)] sm:text-xs">
              {sw ? "KARIBU SELBU MARKET" : "WELCOME TO SELBU MARKET"}
            </p>

            <h1 className="max-w-full break-words font-serif text-[clamp(2.65rem,8vw,3.55rem)] font-black leading-[1.02] tracking-[-0.05em] text-[#15110c] [text-shadow:0_2px_3px_rgba(255,250,242,1),0_5px_22px_rgba(255,250,242,0.9)] sm:text-[68px] sm:leading-[0.98] lg:text-[78px] xl:text-[88px]">
              {sw ? (
                <>
                  <span className="block">Nunua na Uza</span>
                  <span className="block italic text-[#805000] [text-shadow:0_2px_3px_rgba(255,250,242,1),0_5px_22px_rgba(255,250,242,0.92)]">kwa Urahisi.</span>
                </>
              ) : (
                <>
                  <span className="block">Buy and Sell</span>
                  <span className="block italic text-[#c17b00]">with Ease.</span>
                </>
              )}
            </h1>

            <p className="mt-4 max-w-[430px] text-[15px] leading-7 text-[#1d1913] [text-shadow:0_1px_2px_rgba(255,250,242,1),0_3px_14px_rgba(255,250,242,0.94)] sm:mt-5 sm:text-[18px] sm:leading-8">
              {sw
                ? "Pata bidhaa unazohitaji, linganisha bei na nunua kwa urahisi."
                : "Find the products you need, compare prices and shop with ease."}
            </p>

            {/* Keep the primary actions in front of the image, never underneath it. */}
            <div className="mt-6 flex w-full flex-col gap-3 min-[360px]:flex-row sm:mt-7">
              <a
                href="#products"
                style={whiteButtonText}
                className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#211e1a] px-3 text-[11px] min-[360px]:flex-1 min-[360px]:px-2 min-[430px]:gap-3 min-[430px]:px-5 min-[430px]:text-[12px] font-bold !text-white shadow-lg transition hover:bg-[#e79508] min-[430px]:w-auto"
              >
                <span style={whiteButtonText}>{sw ? "NUNUA SASA" : "BUY NOW"}</span>
                <ArrowIcon />
              </a>

              <a
                href="/sell"
                className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-[#292622] bg-white/90 px-3 text-[11px] min-[360px]:flex-1 min-[360px]:px-2 min-[430px]:gap-3 min-[430px]:px-5 min-[430px]:text-[12px] font-bold text-[#211e1a] shadow-sm transition hover:bg-[#fffaf4] min-[430px]:w-auto"
              >
                {sw ? "UZA BIDHAA" : "SELL PRODUCT"}
                <ArrowIcon />
              </a>
            </div>
          </div>
        </div>
              {/* ORIGINAL SLIDESHOW CONTROLS */}
        <div className="absolute bottom-4 right-5 z-20 flex items-center gap-2 sm:bottom-6 sm:right-10 lg:right-14">
          <button
            type="button"
            aria-label={sw ? "Picha iliyopita" : "Previous slide"}
            onClick={() =>
              setActiveHeroSlide((current) =>
                (current - 1 + heroSlides.length) % heroSlides.length
              )
            }
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#a66b0a]/40 bg-white/50 text-lg text-[#292622] backdrop-blur-sm transition hover:bg-white"
          >
            ‹
          </button>

          {heroSlides.map((image, index) => (
            <button
              key={image}
              type="button"
              aria-label={`${sw ? "Picha" : "Slide"} ${index + 1}`}
              aria-current={activeHeroSlide === index ? "true" : undefined}
              onClick={() => setActiveHeroSlide(index)}
              className={`h-2 rounded-full transition-all ${
                activeHeroSlide === index
                  ? "w-6 bg-[#c17b00]"
                  : "w-2 bg-[#a66b0a]/40 hover:bg-[#a66b0a]"
              }`}
            />
          ))}

          <button
            type="button"
            aria-label={sw ? "Picha inayofuata" : "Next slide"}
            onClick={() =>
              setActiveHeroSlide((current) => (current + 1) % heroSlides.length)
            }
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#a66b0a]/40 bg-white/50 text-lg text-[#292622] backdrop-blur-sm transition hover:bg-white"
          >
            ›
          </button>
        </div>
</section>

      {/* RESPONSIVE SEARCH BAR */}
      <section className="relative z-10 w-full bg-[#fffaf4] px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto w-full max-w-[900px]">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              router.push(`/shop?search=${encodeURIComponent(search.trim())}`);
            }}
            className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-3 rounded-2xl border border-[#ead8c3] bg-white p-3 shadow-[0_8px_30px_rgba(70,48,25,0.09)] sm:flex sm:min-h-[76px] sm:gap-3 sm:rounded-full sm:px-6 sm:py-3"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fff4e5] text-[#171614] sm:h-auto sm:w-auto sm:bg-transparent">
              <SearchIcon />
            </span>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={
                sw ? "Tafuta bidhaa unayotaka..." : "Search for a product..."
              }
              className="h-11 min-w-0 w-full bg-transparent text-[13px] text-[#25221f] outline-none placeholder:text-[#99918a] sm:flex-1 sm:text-[14px]"
            />

            <button
              type="submit"
              style={whiteButtonText}
              className="col-span-2 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#e79508] px-5 text-[12px] font-bold !text-white transition hover:bg-[#c77e00] sm:col-auto sm:w-auto sm:shrink-0 sm:rounded-full sm:px-8"
            >
              <span style={whiteButtonText}>
                {sw ? "TAFUTA SASA" : "SEARCH NOW"}
              </span>
            </button>
          </form>
        </div>
      </section>

      {/* CATEGORIES */}
      <section
        id="categories"
        className="mx-auto max-w-[1500px] px-5 pb-16 pt-8 sm:px-8 lg:px-12 lg:pt-10"
      >
        <div className="mb-7 flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="w-full text-center">
            <p className="text-[13px] font-bold tracking-[0.08em] text-[#e79508]">
              ✦ {sw ? "CHAGUA KUNDI LA SOKO" : "SHOP BY CATEGORY"} ✦
            </p>
            <h2 className="mt-1 font-serif text-[32px] font-bold leading-tight tracking-[-0.04em] text-[#171614] sm:text-[40px]">
              {sw ? "Makundi ya Soko" : "Marketplace Categories"}
            </h2>
            <p className="mt-1 text-[13px] text-[#625b53]">
              {sw
                ? "Chagua kundi la bidhaa au huduma unayotafuta."
                : "Choose a category and view available products."}
            </p>
          </div>

          <a
            href="/shop"
            className="hidden whitespace-nowrap text-[12px] font-semibold text-[#292622] hover:text-[#e79508] sm:block"
          >
            {sw ? "Tazama bidhaa zote" : "View all products"} →
          </a>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCT_CATEGORIES.map((category) => (
            <a
              href={`/shop?category=${encodeURIComponent(category.value)}`}
              key={category.value}
              className="group flex min-h-[168px] items-center gap-3 overflow-hidden rounded-2xl border border-[#ead8c3] bg-[#f8e9d9] p-2 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-[#e79508] hover:shadow-[0_16px_34px_rgba(80,53,25,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c17b00] focus-visible:ring-offset-2"
            >
              <div className="h-[148px] w-[46%] shrink-0 overflow-hidden rounded-xl bg-[#e9d7c3] sm:w-[48%]">
                <div
                  className="h-full w-full bg-cover bg-center transition duration-700 group-hover:scale-110"
                  style={{ backgroundImage: `url('${categoryImages[category.value]}')` }}
                  role="img"
                  aria-label={category.swahili}
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-center rounded-lg bg-white/55 px-2 py-2 sm:bg-transparent sm:px-0 sm:py-0">
                <h3 className="break-words text-[16px] font-extrabold leading-[1.25] tracking-[-0.02em] text-[#171614] [overflow-wrap:anywhere] sm:text-[18px]">
                  {category.swahili}
                </h3>
                <p className="mt-1 break-words text-[12px] font-medium leading-5 text-[#40372f] [overflow-wrap:anywhere] sm:text-[13px]">
                  {category.label}
                </p>
                <span className="mt-4 flex h-9 w-9 items-center justify-center self-end rounded-full bg-[#e8b879] text-[19px] text-[#292622] transition group-hover:bg-[#e79508] group-hover:text-white">
                  →
                </span>
              </div>
            </a>
          ))}
          <Link
            href="/services"
            className="group flex min-h-[160px] items-center gap-3 overflow-hidden rounded-2xl border border-[#ead8c3] bg-[#f8e9d9] p-2 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
          >
            <div className="h-[140px] w-[48%] shrink-0 overflow-hidden rounded-xl bg-[#e9d7c3]">
              <div
                className="h-full w-full bg-cover bg-center transition duration-500 group-hover:scale-110"
                style={{ backgroundImage: "url('https://images.unsplash.com/photo-1521737711867-e3b97375f902?w=700&q=85')" }}
                role="img"
                aria-label={sw ? "Huduma" : "Services"}
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center pr-2">
              <h3 className="text-[15px] font-semibold text-[#171614] sm:text-[16px]">
                {sw ? "Huduma" : "Services"}
              </h3>
              <p className="mt-1 text-[12px] text-[#5d554c]">
                {sw ? "Pata watoa huduma mbalimbali" : "Find service providers"}
              </p>
              <span className="mt-4 flex h-9 w-9 items-center justify-center self-end rounded-full bg-[#e8b879] text-[19px] text-[#292622] transition group-hover:bg-[#e79508] group-hover:text-white">
                →
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* PRODUCTS FROM SUPABASE */}
      <section id="products" className="bg-[#f8eadb] py-16 sm:py-20">
        <div className="mx-auto max-w-[1500px] px-5 sm:px-8 lg:px-12">
          <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.15em] text-[#d88a08]">
                {sw ? "BIDHAA ZINAZOPATIKANA" : "DISCOVER OUR COLLECTION"}
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-[#211e1a] sm:text-4xl">
                {sw ? "Bidhaa Mpya" : "Latest Products"}
              </h2>
              <p className="mt-2 text-[13px] text-[#625b53]">
                {sw
                  ? "Chagua bidhaa unayopenda."
                  : "Discover products you will love."}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!loadingProducts && !productsError && filteredProducts.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => moveProductsCarousel(-1)}
                    aria-label={sw ? "Bidhaa zilizopita" : "Previous products"}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#ddc7ad] bg-white text-[#292622] transition hover:border-[#e79508] hover:text-[#c17b00]"
                  >
                    <span aria-hidden="true">←</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => moveProductsCarousel(1)}
                    aria-label={sw ? "Bidhaa zinazofuata" : "Next products"}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#ddc7ad] bg-white text-[#292622] transition hover:border-[#e79508] hover:text-[#c17b00]"
                  >
                    <span aria-hidden="true">→</span>
                  </button>
                </>
              )}
              <a
                href="/shop"
                className="hidden text-[12px] font-semibold text-[#292622] hover:text-[#e79508] sm:block"
              >
                {sw ? "Tazama zote" : "View all"} →
              </a>
            </div>
          </div>

          {loadingProducts ? (
            <p className="py-12 text-center text-sm font-medium text-[#514e47]">
              {sw ? "Inapakia bidhaa..." : "Loading products..."}
            </p>
          ) : productsError ? (
            <p className="py-12 text-center text-sm font-medium text-red-700">
              {productsError}
            </p>
          ) : products.length === 0 ? (
            <div className="rounded-2xl border border-[#ead8c3] bg-white/60 px-5 py-12 text-center">
              <p className="font-serif text-2xl font-bold text-[#25221f]">
                {sw ? "Bado hakuna bidhaa" : "No products yet"}
              </p>
              <p className="mt-2 text-sm text-[#625b53]">
                {sw
                  ? "Bidhaa zitakazoingizwa sokoni zitaonekana hapa. Tafadhali tembelea tena baadaye."
                  : "Products added to the marketplace will appear here. Please check back later."}
              </p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <p className="py-12 text-center text-sm font-medium text-[#514e47]">
              {sw
                ? "Hakuna bidhaa iliyopatikana kwa utafutaji huo."
                : "No products found for your search."}
            </p>
          ) : (
            <div
              ref={productsScrollRef}
              className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-5 [scrollbar-width:thin] [scrollbar-color:#c49a60_transparent]"
              onMouseEnter={() => setProductsCarouselPaused(true)}
              onMouseLeave={() => setProductsCarouselPaused(false)}
              onFocus={() => setProductsCarouselPaused(true)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setProductsCarouselPaused(false);
                }
              }}
              onTouchStart={() => setProductsCarouselPaused(true)}
              onTouchEnd={pauseProductsCarouselTemporarily}
              onTouchCancel={pauseProductsCarouselTemporarily}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") moveProductsCarousel(1);
                if (event.key === "ArrowLeft") moveProductsCarousel(-1);
              }}
              tabIndex={0}
              aria-label={sw ? "Orodha ya bidhaa zinazopatikana" : "Available products carousel"}
            >
              {filteredProducts.map((product) => (
                <article
                  key={product.id}
                  data-home-product-card
                  className="w-[min(74vw,230px)] shrink-0 snap-start sm:w-[220px] lg:w-[230px]"
                >
                  <Link href={`/products/${product.id}`} className="group block">
                    <div className="relative overflow-hidden rounded-xl bg-white">
                      <div className="aspect-[4/5] overflow-hidden rounded-xl">
                        <div
                          className="h-full w-full bg-cover bg-center transition duration-700 group-hover:scale-105"
                          style={{
                            backgroundImage: `url('${product.image_url || fallbackProductImage}')`,
                          }}
                          role="img"
                          aria-label={product.name}
                        />
                      </div>

                      {premiumProductIds.has(product.id) && (
                        <div className="absolute right-2 top-2 z-10">
                          <PremiumSellerBadge />
                        </div>
                      )}
                      <span className="absolute left-3 top-3 rounded-full bg-[#e79508] px-3 py-1.5 text-[9px] font-bold text-white">
                        {sw ? "BIDHAA" : "PRODUCT"}
                      </span>
                    </div>

                    <div className="pt-4">
                      <p className="text-[9px] font-bold tracking-[0.1em] text-[#746b61]">
                        {(product.category || (sw ? "BIDHAA" : "PRODUCT")).toUpperCase()}
                      </p>
                      <h3 className="mt-2 line-clamp-2 min-h-10 text-[13px] font-semibold leading-5 text-[#25221f]">
                        {product.name}
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {product.offer_price ? <><span className="text-[10px] font-semibold text-[#928779] line-through">{formatPrice(product.original_customer_price ?? null)}</span><span className="rounded-full bg-red-600 px-2 py-1 text-[9px] font-black text-white">OFa</span><span className="text-[13px] font-black text-[#d17a00]">{formatPrice(product.customer_price ?? null)}</span></> : <span className="text-[12px] font-bold text-[#25221f]">{formatPrice(product.customer_price ?? null)}</span>}
                      </div>
                      <p className="mt-2 text-[10px] text-[#746b61]">
                        {sw ? "Idadi iliyopo:" : "Available stock:"} {product.stock ?? 0} {product.quantity_unit && product.quantity_unit !== "piece" ? quantityUnitLabel(product.quantity_unit) : ""}
                      </p>
                    </div>
                  </Link>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" disabled={!product.stock || !product.customer_price || product.customer_price <= 0} onClick={() => { addItem({ id: product.id, name: product.name, price: product.offer_price ?? Number(product.price), original_price: product.original_price, customer_price: product.customer_price ?? undefined, original_customer_price: product.original_customer_price ?? null, image_url: product.image_url, category: product.category, stock: product.stock, quantity_unit: product.quantity_unit }); setAddedHomeProductId(product.id); }} className="rounded-lg border border-[#e79508] px-2 py-2.5 text-[10px] font-bold text-[#9a6200] transition hover:bg-[#fff7e9] disabled:cursor-not-allowed disabled:opacity-50">
                      {addedHomeProductId === product.id ? (sw ? "Imeongezwa ✓" : "Added ✓") : (sw ? "＋ Kikapuni" : "＋ Add to cart")}
                    </button>
                    <button type="button" disabled={!product.stock || !product.price || product.price <= 0} onClick={() => { addItem({ id: product.id, name: product.name, price: product.offer_price ?? Number(product.price), original_price: product.original_price, image_url: product.image_url, category: product.category, stock: product.stock, quantity_unit: product.quantity_unit }); router.push("/cart"); }} className="rounded-lg bg-[#e79508] px-2 py-2.5 text-[10px] font-bold text-white transition hover:bg-[#cf8100] disabled:cursor-not-allowed disabled:opacity-50">
                      {sw ? "Nunua sasa" : "Buy now"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* OFFERS */}
      <section
        id="offers"
        className="mx-auto w-full max-w-[1500px] px-5 py-14 sm:px-8 sm:py-16 lg:px-12 lg:py-20"
      >
        <div className="grid overflow-hidden rounded-2xl bg-[#f5e4d1] md:grid-cols-2">
          <div className="flex flex-col justify-center p-8 sm:p-12 lg:p-16">
            <p className="text-[11px] font-bold tracking-[0.15em] text-[#d88a08]">
              {sw ? "OFA MAALUM" : "SPECIAL OFFERS"}
            </p>

            <h2 className="mt-5 font-serif text-4xl font-bold leading-tight tracking-[-0.04em] text-[#25221f] sm:text-5xl">
              {sw
                ? "Nunua bidhaa kwa bei nzuri."
                : "Shop products at great prices."}
            </h2>

            <p className="mt-5 max-w-[400px] text-[13px] leading-7 text-[#514e47]">
              {sw
                ? "Angalia bidhaa zenye punguzo na ofa maalumu zinazopatikana sokoni."
                : "Check out discounted products and special offers available in the marketplace."}
            </p>

            <Link
              href="/offers"
              style={whiteButtonText}
              className="mt-8 inline-flex min-h-12 w-fit items-center gap-5 rounded-full bg-[#25221f] px-7 text-[11px] font-bold !text-white transition hover:bg-[#e79508]"
            >
              <span style={whiteButtonText}>
                {sw ? "ANGALIA OFA" : "SHOP OFFERS"}
              </span>
              →
            </Link>
          </div>

          <div
            className="min-h-[300px] bg-cover bg-center"
            style={{
              backgroundImage:
                "url('https://images.unsplash.com/photo-1607082349566-187342175e2f?w=1200&q=85')",
            }}
            role="img"
            aria-label={sw ? "Bidhaa na ofa" : "Products and offers"}
          />
        </div>
      </section>

      {/* PREMIUM SHOWCASE — below the existing offers promotion */}
      <PremiumShowcase />

      {/* SELBU VALUE PATHS — buyer, seller and service discovery */}
      <section
        aria-labelledby="selbu-value-heading"
        className="bg-[#fffaf4] px-5 py-16 sm:px-8 lg:px-12 lg:py-20"
      >
        <div className="mx-auto max-w-[1240px]">
          <div className="mx-auto mb-9 max-w-[720px] text-center">
            <p className="text-[12px] font-extrabold tracking-[0.16em] text-[#9a6100]">
              ✦ {sw ? "FURSA ZAIDI NDANI YA SELBU" : "MORE WAYS TO USE SELBU"} ✦
            </p>
            <h2
              id="selbu-value-heading"
              className="mt-3 font-serif text-3xl font-bold leading-tight tracking-[-0.035em] text-[#211e1a] sm:text-4xl"
            >
              {sw ? "Soko moja, fursa nyingi." : "One marketplace, more opportunities."}
            </h2>
            <p className="mt-3 text-sm leading-7 text-[#62594f] sm:text-base">
              {sw
                ? "Tafuta unachohitaji, uza bidhaa zako au pata mtoa huduma kupitia SELBU MARKET."
                : "Find what you need, sell your products or discover a service provider through SELBU MARKET."}
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Link
              href="/shop"
              className="group rounded-2xl border border-[#ead8c3] bg-white p-6 shadow-[0_8px_28px_rgba(70,48,25,0.06)] transition duration-300 hover:-translate-y-1 hover:border-[#d28a08] hover:shadow-[0_18px_38px_rgba(70,48,25,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a66b0a] focus-visible:ring-offset-2"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff1d8] text-2xl" aria-hidden="true">⌕</span>
              <h3 className="mt-5 text-lg font-extrabold text-[#211e1a]">
                {sw ? "Nunua kwa urahisi" : "Shop with ease"}
              </h3>
              <p className="mt-2 text-sm leading-6 text-[#62594f]">
                {sw
                  ? "Gundua bidhaa, tafuta unachohitaji na linganisha machaguo yanayopatikana."
                  : "Discover products, search for what you need and compare available options."}
              </p>
              <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#8b5700]">
                {sw ? "Gundua bidhaa" : "Explore products"} <ArrowIcon />
              </span>
            </Link>

            <Link
              href="/sell"
              className="group rounded-2xl border border-[#ead8c3] bg-white p-6 shadow-[0_8px_28px_rgba(70,48,25,0.06)] transition duration-300 hover:-translate-y-1 hover:border-[#d28a08] hover:shadow-[0_18px_38px_rgba(70,48,25,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a66b0a] focus-visible:ring-offset-2"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff1d8] text-2xl" aria-hidden="true">↗</span>
              <h3 className="mt-5 text-lg font-extrabold text-[#211e1a]">
                {sw ? "Uza kupitia SELBU" : "Sell on SELBU"}
              </h3>
              <p className="mt-2 text-sm leading-6 text-[#62594f]">
                {sw
                  ? "Fungua akaunti ya muuzaji, wasilisha maombi na weka bidhaa zako baada ya kuidhinishwa."
                  : "Create a seller account, submit your application and list products after approval."}
              </p>
              <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#8b5700]">
                {sw ? "Anza kuuza" : "Start selling"} <ArrowIcon />
              </span>
            </Link>

            <Link
              href="/services"
              className="group rounded-2xl border border-[#ead8c3] bg-white p-6 shadow-[0_8px_28px_rgba(70,48,25,0.06)] transition duration-300 hover:-translate-y-1 hover:border-[#d28a08] hover:shadow-[0_18px_38px_rgba(70,48,25,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a66b0a] focus-visible:ring-offset-2"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff1d8] text-2xl" aria-hidden="true">✦</span>
              <h3 className="mt-5 text-lg font-extrabold text-[#211e1a]">
                {sw ? "Pata huduma" : "Find services"}
              </h3>
              <p className="mt-2 text-sm leading-6 text-[#62594f]">
                {sw
                  ? "Tembelea sehemu ya huduma na chunguza watoa huduma waliowekwa kwenye jukwaa."
                  : "Visit the services area and explore providers listed on the platform."}
              </p>
              <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#8b5700]">
                {sw ? "Angalia huduma" : "Explore services"} <ArrowIcon />
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* SELLER SECTION */}
      <section className="bg-[#f5e7d7] px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
        <div className="mx-auto max-w-[1100px] text-center">
          <p className="text-[11px] font-bold tracking-[0.15em] text-[#d88a08]">
            {sw ? "UNAYO BIDHAA YA KUUZA?" : "HAVE PRODUCTS TO SELL?"}
          </p>

          <h2 className="mx-auto mt-5 max-w-[700px] font-serif text-4xl font-bold leading-tight tracking-[-0.05em] text-[#25221f] sm:text-5xl">
            {sw
              ? "Uza bidhaa zako kupitia SELBU MARKET."
              : "Sell your products on SELBU MARKET."}
          </h2>

          <p className="mx-auto mt-5 max-w-[570px] text-[13px] leading-7 text-[#514e47]">
            {sw
              ? "Fungua akaunti ya muuzaji, weka bidhaa zako, ongeza bei na picha, kisha anza kupokea oda kutoka kwa wateja."
              : "Create a seller account, list your products, add prices and photos, then start receiving customer orders."}
          </p>

          <a
            href="/sell"
            style={whiteButtonText}
            className="mt-9 inline-flex min-h-[54px] items-center gap-6 rounded-full bg-[#25221f] px-9 text-[12px] font-bold !text-white transition hover:bg-[#e79508]"
          >
            <span style={whiteButtonText}>
              {sw ? "ANZA KUUZA BIDHAA" : "START SELLING"}
            </span>
            →
          </a>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-[#25221f] text-white">
        <div className="mx-auto w-full max-w-[1500px] px-5 py-14 sm:px-8 sm:py-16 lg:px-12 lg:py-20">
          <div className="grid grid-cols-1 gap-x-10 gap-y-10 sm:grid-cols-2 sm:gap-y-12 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:gap-x-12">
            <div>
              <Link href="/" aria-label="SELBU MARKET home" className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e8b879]">
                <BrandLogo size="medium" showTagline={false} tone="light" />
              </Link>

              <p className="mt-3 text-sm font-extrabold tracking-[0.14em] text-[#e8b879] sm:text-[15px]">
                BUY • SELL • SHOP
              </p>

              <p className="mt-5 max-w-[340px] text-[15px] leading-7 text-white/90 sm:text-base sm:leading-8">
                {sw
                  ? "Jukwaa la kununua na kuuza bidhaa mbalimbali kwa urahisi."
                  : "Your marketplace for buying and selling different products with ease."}
              </p>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-extrabold tracking-[0.1em] text-[#f5c36a] sm:mb-5 sm:text-[15px]">
                {sw ? "UNUNUZI" : "SHOP"}
              </h4>

              <div className="flex flex-col gap-4 text-[15px] font-medium leading-7 text-white/90 sm:gap-[18px] sm:text-base sm:leading-7">
                <a href="#products" className="hover:text-[#e8b879]">
                  {sw ? "Bidhaa zote" : "All products"}
                </a>
                <a href="#categories" className="hover:text-[#e8b879]">
                  {sw ? "Makundi ya bidhaa" : "Product categories"}
                </a>
                <a href="#offers" className="hover:text-[#e8b879]">
                  {sw ? "Ofa na punguzo" : "Offers and discounts"}
                </a>
                <a href="/cart" className="hover:text-[#e8b879]">
                  {sw ? "Kikapu changu" : "My cart"}
                </a>
              </div>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-extrabold tracking-[0.1em] text-[#f5c36a] sm:mb-5 sm:text-[15px]">
                {sw ? "AKAUNTI YANGU" : "MY ACCOUNT"}
              </h4>

              <div className="flex flex-col gap-4 text-[15px] font-medium leading-7 text-white/90 sm:gap-[18px] sm:text-base sm:leading-7">
                <Link href="/account" className="hover:text-[#e8b879]">
                  {sw ? "Akaunti yangu" : "My account"}
                </Link>
                <Link href="/orders" className="hover:text-[#e8b879]">
                  {sw ? "Oda zangu" : "My orders"}
                </Link>
                <Link href="/help" className="hover:text-[#e8b879]">
                  {sw ? "Msaada" : "Help"}
                </Link>
              </div>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-extrabold tracking-[0.1em] text-[#f5c36a] sm:mb-5 sm:text-[15px]">
                {sw ? "UZA NASI" : "SELL WITH US"}
              </h4>

              <div className="flex flex-col gap-4 text-[15px] font-medium leading-7 text-white/90 sm:gap-[18px] sm:text-base sm:leading-7">
                <a href="/sell" className="hover:text-[#e8b879]">
                  {sw ? "Uza bidhaa yako" : "Sell your product"}
                </a>
                <a href="/seller" className="hover:text-[#e8b879]">
                  {sw ? "Dashibodi ya muuzaji" : "Seller dashboard"}
                </a>
                <a href="/about" className="hover:text-[#e8b879]">
                  {sw ? "Kuhusu SELBU MARKET" : "About SELBU MARKET"}
                </a>
              </div>
            </div>
          </div>

          <div className="mt-14 flex flex-col justify-between gap-5 border-t border-white/20 pt-7 text-sm leading-7 text-white/90 sm:flex-row sm:items-center">
            <p>
              © {new Date().getFullYear()} SELBU MARKET.{" "}
              {sw ? "Haki zote zimehifadhiwa." : "All rights reserved."}
            </p>

            <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
              <a href="/privacy" className="hover:text-[#e8b879]">
                {sw ? "Sera ya faragha" : "Privacy policy"}
              </a>
              <a href="/terms" className="hover:text-[#e8b879]">
                {sw ? "Masharti ya matumizi" : "Terms of use"}
              </a>
            </div>
          </div>
        </div>
      </footer>
    </main>
  );
}
