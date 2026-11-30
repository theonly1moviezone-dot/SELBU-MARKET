
"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/components/LanguageProvider";
import LanguageSwitcher from "@/components/LanguageSwitcher";

const categories = [
  {
    name: "Fashion",
    description: "Mitindo na Mavazi",
    image: "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=700&q=90",
  },
  {
    name: "Electronics",
    description: "Elektroniki",
    image: "https://images.unsplash.com/photo-1498049794561-7780e7231661?w=700&q=90",
  },
  {
    name: "Accessories",
    description: "Vifaa na Mapambo",
    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=700&q=90",
  },
  {
    name: "Home & Living",
    description: "Nyumbani",
    image: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=700&q=90",
  },
  {
    name: "Beauty",
    description: "Urembo",
    image: "https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=700&q=90",
  },
  {
    name: "Shoes",
    description: "Viatu",
    image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=700&q=90",
  },
  {
    name: "Watches",
    description: "Saa",
    image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=90",
  },
  {
    name: "Bags",
    description: "Mabegi",
    image: "https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=700&q=90",
  },
];

type Product = {
  id: number;
  name: string;
  description: string | null;
  price: number | null;
  category: string | null;
  image_url: string | null;
  stock: number | null;
  is_active: boolean;
  created_at?: string;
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

export default function Home() {
  const { language } = useLanguage();
  const sw = language === "sw";

  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadProducts() {
      setLoadingProducts(true);
      setProductsError(null);

      const { data, error } = await supabase
        .from("products")
        .select(
          "id, name, description, price, category, image_url, stock, is_active, created_at"
        )
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (!isMounted) return;

      if (error) {
        console.error("Supabase products error:", error.message);
        setProductsError(
          sw
            ? "Imeshindikana kupakia bidhaa. Tafadhali jaribu tena baadaye."
            : "We couldn't load products. Please try again later."
        );
        setProducts([]);
      } else {
        setProducts((data ?? []) as Product[]);
      }

      setLoadingProducts(false);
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

  const formatPrice = (price: number | null) => {
    if (price === null || !Number.isFinite(Number(price))) {
      return sw ? "Bei haijawekwa" : "Price not set";
    }

    return `TSh ${Number(price).toLocaleString("en-US", {
      maximumFractionDigits: 0,
    })}`;
  };

  return (
    <main className="min-h-screen overflow-hidden bg-[#fffaf4] text-[#25221f]">
      {/* ANNOUNCEMENT BAR */}
      <div className="flex min-h-[47px] items-center justify-center gap-5 bg-[#292622] px-3 text-center text-[10px] tracking-[0.08em] text-white sm:gap-10 sm:text-[14px]">
        <span className="text-xl text-[#e79508]">✦</span>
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
        <span className="text-xl text-[#e79508]">✦</span>
      </div>

      {/* HEADER */}
      <header className="relative z-30 border-b border-[#e9d9c5] bg-[#f8ecdf]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center justify-between gap-x-3 gap-y-3 px-3 py-3 sm:px-6 sm:py-4 lg:flex-nowrap lg:px-10 xl:px-14">
          {/* LOGO */}
          <a href="/" className="flex min-w-0 shrink-0 items-center gap-2">
            <div className="flex h-11 w-10 items-center justify-center rounded-b-xl rounded-t-md bg-[#e79508] text-3xl text-[#292622] shadow-md sm:h-14 sm:w-12 sm:text-4xl lg:h-16 lg:w-14">
              <span>♟</span>
            </div>

            <div className="min-w-0">
              <div className="whitespace-nowrap text-[19px] font-black leading-none tracking-[-0.07em] sm:text-[27px] lg:text-[34px]">
                <span className="text-[#e79508]">SELBU</span>
                <span className="ml-1 text-[#171614]">MARKET</span>
              </div>
              <p className="mt-1 text-center text-[9px] font-semibold text-[#292622] sm:text-[12px] lg:text-[15px]">
                Soko lako la mtandaoni.
              </p>
            </div>
          </a>

          {/* DESKTOP NAVIGATION */}
          <nav className="hidden items-center gap-5 text-[13px] font-medium text-[#292622] xl:flex 2xl:gap-7 2xl:text-[14px]">
            <a href="#products" className="hover:text-[#e79508]">
              {sw ? "Nunua Bidhaa" : "Buy Products"}
            </a>
            <a href="#categories" className="hover:text-[#e79508]">
              {sw ? "Makundi" : "Categories"}
            </a>
            <a href="#offers" className="hover:text-[#e79508]">
              {sw ? "Ofa" : "Offers"}
            </a>
            <a href="/sell" className="hover:text-[#e79508]">
              {sw ? "Uza Bidhaa" : "Sell Products"}
            </a>
          </nav>

          {/* HEADER ACTIONS */}
          <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:gap-3 lg:w-auto lg:gap-4">
            <LanguageSwitcher />

            <a
              href="/cart"
              aria-label={sw ? "Kikapu" : "Shopping cart"}
              className="flex h-10 items-center gap-2 rounded-full border border-[#e5d7c6] bg-white/80 px-3 text-[12px] font-semibold sm:h-11 sm:px-4"
            >
              <CartIcon />
              <span className="hidden sm:inline">
                {sw ? "Kikapu" : "Cart"}
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#e79508] text-[10px] text-white">
                0
              </span>
            </a>

            <a
              href="/account"
              className="hidden text-[13px] font-medium text-[#292622] transition hover:text-[#e79508] sm:block"
            >
              {sw ? "Akaunti" : "Account"}
            </a>

            <a
              href="/account"
              aria-label={sw ? "Wasifu wangu" : "My profile"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e5d7c6] bg-white text-[#292622] transition hover:bg-[#f1dfca] sm:h-11 sm:w-11 lg:h-12 lg:w-12"
            >
              <ProfileIcon />
            </a>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section
        id="home"
        className="relative isolate min-h-[480px] overflow-hidden bg-[#f2dfca] sm:min-h-[510px] lg:min-h-[430px] xl:min-h-[455px]"
      >
        <div
          className="absolute inset-0 -z-20 bg-cover bg-center"
          style={{
            backgroundImage:
              "url('https://images.unsplash.com/photo-1483985988355-763728e1935b?w=2000&q=95')",
            backgroundPosition: "center 42%",
          }}
        />

        <div
          className="absolute inset-0 -z-10"
          style={{
            background:
              "linear-gradient(90deg, rgba(248,232,216,0.99) 0%, rgba(248,232,216,0.94) 31%, rgba(248,232,216,0.68) 47%, rgba(248,232,216,0.12) 69%, rgba(248,232,216,0) 100%)",
          }}
        />

        <div className="mx-auto flex min-h-[480px] max-w-[1500px] items-center px-6 py-12 sm:px-10 lg:min-h-[430px] lg:px-14 xl:min-h-[455px]">
          <div className="max-w-[590px]">
            <h1 className="font-serif text-[55px] font-black leading-[0.94] tracking-[-0.065em] text-[#100f0e] sm:text-[76px] lg:text-[78px] xl:text-[88px]">
              {sw ? (
                <>
                  Nunua na Uza
                  <br />
                  <span className="italic text-[#e79508]">kwa Urahisi.</span>
                </>
              ) : (
                <>
                  Buy and Sell
                  <br />
                  with <span className="italic text-[#e79508]">Ease.</span>
                </>
              )}
            </h1>

            <p className="mt-5 max-w-[480px] text-[17px] leading-[1.5] text-[#292622] sm:text-[20px]">
              {sw
                ? "Pata bidhaa unazohitaji, linganisha bei na nunua kwa urahisi."
                : "Find the products you need, compare prices and shop with ease."}
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#products"
                style={whiteButtonText}
                className="inline-flex min-h-[52px] items-center gap-4 rounded-full bg-[#211e1a] px-8 text-[13px] font-bold !text-white transition hover:bg-[#e79508]"
              >
                <span style={whiteButtonText}>
                  {sw ? "NUNUA SASA" : "BUY NOW"}
                </span>
                <ArrowIcon />
              </a>

              <a
                href="/sell"
                className="inline-flex min-h-[52px] items-center gap-4 rounded-full border-[1.5px] border-[#292622] px-7 text-[13px] font-bold text-[#211e1a] transition hover:bg-[#f1dfca]"
              >
                {sw ? "UZA BIDHAA" : "SELL PRODUCT"}
                <ArrowIcon />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* SEARCH BAR */}
      <section className="relative z-10 mx-auto -mt-7 max-w-[900px] px-5 sm:-mt-8">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            document.getElementById("products")?.scrollIntoView({
              behavior: "smooth",
            });
          }}
          className="flex min-h-[70px] items-center gap-3 rounded-full border-[5px] border-[#f7e8d8] bg-white px-5 shadow-lg sm:px-7"
        >
          <span className="text-[#171614]">
            <SearchIcon />
          </span>

          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={
              sw ? "Tafuta bidhaa unayotaka..." : "Search for a product..."
            }
            className="min-w-0 flex-1 bg-transparent text-[14px] text-[#25221f] outline-none placeholder:text-[#99918a]"
          />

          <button
            type="submit"
            style={whiteButtonText}
            className="min-h-[48px] rounded-full bg-[#e79508] px-5 text-[12px] font-bold !text-white transition hover:bg-[#c77e00] sm:px-8"
          >
            <span style={whiteButtonText}>
              {sw ? "TAFUTA SASA" : "SEARCH NOW"}
            </span>
          </button>
        </form>
      </section>

      {/* CATEGORIES */}
      <section
        id="categories"
        className="mx-auto max-w-[1500px] px-5 pb-16 pt-8 sm:px-8 lg:px-12 lg:pt-10"
      >
        <div className="mb-7 flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="w-full text-center">
            <p className="text-[13px] font-bold tracking-[0.08em] text-[#e79508]">
              ✦ {sw ? "CHAGUA KUNDI LA BIDHAA" : "SHOP BY CATEGORY"} ✦
            </p>
            <h2 className="mt-1 font-serif text-[32px] font-bold leading-tight tracking-[-0.04em] text-[#171614] sm:text-[40px]">
              {sw ? "Makundi ya Bidhaa" : "Product Categories"}
            </h2>
            <p className="mt-1 text-[13px] text-[#625b53]">
              {sw
                ? "Chagua kundi na uone bidhaa zinazopatikana."
                : "Choose a category and view available products."}
            </p>
          </div>

          <a
            href="#products"
            className="hidden whitespace-nowrap text-[12px] font-semibold text-[#292622] hover:text-[#e79508] sm:block"
          >
            {sw ? "Tazama bidhaa zote" : "View all products"} →
          </a>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((category) => (
            <a
              href="#products"
              key={category.name}
              className="group flex min-h-[160px] items-center gap-3 overflow-hidden rounded-2xl border border-[#ead8c3] bg-[#f8e9d9] p-2 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
            >
              <div className="h-[140px] w-[48%] shrink-0 overflow-hidden rounded-xl bg-[#e9d7c3]">
                <div
                  className="h-full w-full bg-cover bg-center transition duration-500 group-hover:scale-110"
                  style={{ backgroundImage: `url('${category.image}')` }}
                  role="img"
                  aria-label={category.description}
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-center pr-2">
                <h3 className="text-[15px] font-semibold text-[#171614] sm:text-[16px]">
                  {category.name}
                </h3>
                <p className="mt-1 text-[12px] text-[#5d554c]">
                  {category.description}
                </p>
                <span className="mt-4 flex h-9 w-9 items-center justify-center self-end rounded-full bg-[#e8b879] text-[19px] text-[#292622] transition group-hover:bg-[#e79508] group-hover:text-white">
                  →
                </span>
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* PRODUCTS FROM SUPABASE */}
      <section id="products" className="bg-[#f8eadb] py-16 sm:py-20">
        <div className="mx-auto max-w-[1500px] px-5 sm:px-8 lg:px-12">
          <div className="mb-9 flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.15em] text-[#d88a08]">
                {sw ? "BIDHAA ZINAZOPATIKANA" : "DISCOVER OUR COLLECTION"}
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-[#211e1a] sm:text-4xl">
                {sw ? "Bidhaa Zetu" : "Featured Products"}
              </h2>
              <p className="mt-2 text-[13px] text-[#625b53]">
                {sw
                  ? "Chagua bidhaa unayopenda."
                  : "Discover products you will love."}
              </p>
            </div>

            <a
              href="#products"
              className="hidden text-[12px] font-semibold text-[#292622] hover:text-[#e79508] sm:block"
            >
              {sw ? "Tazama zote" : "View all"} →
            </a>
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
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
              {filteredProducts.map((product) => (
                <article key={product.id} className="group min-w-0">
                  <div className="relative block overflow-hidden rounded-xl bg-white">
                    <div className="aspect-[4/5] overflow-hidden">
                      <div
                        className="h-full w-full bg-cover bg-center transition duration-700 group-hover:scale-105"
                        style={{
                          backgroundImage: `url('${product.image_url || fallbackProductImage}')`,
                        }}
                        role="img"
                        aria-label={product.name}
                      />
                    </div>

                    <span className="absolute left-3 top-3 rounded-full bg-[#e79508] px-3 py-1.5 text-[9px] font-bold text-white">
                      {sw ? "BIDHAA" : "PRODUCT"}
                    </span>
                  </div>

                  <div className="pt-4">
                    <p className="text-[9px] font-bold tracking-[0.1em] text-[#746b61]">
                      {(product.category || (sw ? "BIDHAA" : "PRODUCT")).toUpperCase()}
                    </p>

                    <h3 className="mt-2 line-clamp-2 text-[13px] font-semibold leading-5 text-[#25221f]">
                      {product.name}
                    </h3>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[12px] font-bold text-[#25221f]">
                        {formatPrice(product.price)}
                      </span>
                    </div>

                    <p className="mt-2 text-[10px] text-[#746b61]">
                      {sw ? "Idadi iliyopo:" : "Available stock:"}{" "}
                      {product.stock ?? 0}
                    </p>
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
        className="mx-auto max-w-[1500px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20"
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

            <a
              href="#products"
              style={whiteButtonText}
              className="mt-8 inline-flex min-h-12 w-fit items-center gap-5 rounded-full bg-[#25221f] px-7 text-[11px] font-bold !text-white transition hover:bg-[#e79508]"
            >
              <span style={whiteButtonText}>
                {sw ? "ANGALIA OFA" : "SHOP OFFERS"}
              </span>
              →
            </a>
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
        <div className="mx-auto max-w-[1500px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="grid grid-cols-1 gap-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div>
              <p className="text-2xl font-black tracking-[-0.06em] text-white">
                <span className="text-[#e79508]">SELBU</span> MARKET
              </p>

              <p className="mt-2 text-[10px] font-medium tracking-[0.2em] text-[#e8b879]">
                BUY • SELL • SHOP
              </p>

              <p className="mt-5 max-w-[280px] text-[12px] leading-7 text-white">
                {sw
                  ? "Jukwaa la kununua na kuuza bidhaa mbalimbali kwa urahisi."
                  : "Your marketplace for buying and selling different products with ease."}
              </p>
            </div>

            <div>
              <h4 className="mb-5 text-[11px] font-bold tracking-[0.15em] text-white">
                {sw ? "UNUNUZI" : "SHOP"}
              </h4>

              <div className="flex flex-col gap-3 text-[11px] text-white">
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
              <h4 className="mb-5 text-[11px] font-bold tracking-[0.15em] text-white">
                {sw ? "AKAUNTI YANGU" : "MY ACCOUNT"}
              </h4>

              <div className="flex flex-col gap-3 text-[11px] text-white">
                <a href="/account" className="hover:text-[#e8b879]">
                  {sw ? "Akaunti yangu" : "My account"}
                </a>
                <a href="/orders" className="hover:text-[#e8b879]">
                  {sw ? "Oda zangu" : "My orders"}
                </a>
                <a href="/help" className="hover:text-[#e8b879]">
                  {sw ? "Msaada" : "Help"}
                </a>
              </div>
            </div>

            <div>
              <h4 className="mb-5 text-[11px] font-bold tracking-[0.15em] text-white">
                {sw ? "UZA NASI" : "SELL WITH US"}
              </h4>

              <div className="flex flex-col gap-3 text-[11px] text-white">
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

          <div className="mt-16 flex flex-col justify-between gap-4 border-t border-white/20 pt-7 text-[10px] text-white sm:flex-row">
            <p>
              © {new Date().getFullYear()} SELBU MARKET.{" "}
              {sw ? "Haki zote zimehifadhiwa." : "All rights reserved."}
            </p>

            <div className="flex gap-6">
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
