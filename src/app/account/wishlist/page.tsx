
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/components/LanguageProvider";
import { useAuth } from "@/components/shared/AuthProvider";
import {
  useCart,
  getCustomerPrice,
} from "@/components/cart/CartProvider";
import LanguageSwitcher from "@/components/LanguageSwitcher";

type Product = {
  id: number;
  name: string;
  description: string | null;
  price: number | null;
  category: string | null;
  image_url: string | null;
  stock: number | null;
  is_active: boolean;
  status: string;
  moderation_status: string;
};

type WishlistRow = {
  id: string;
  product_id: number;
  created_at: string;
};

type WishlistItem = {
  wishlistId: string;
  product: Product | null;
};

const fallbackImage =
  "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=85";

export default function WishlistPage() {
  const { language } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const { addItem, itemCount } = useCart();

  const sw = language === "sw";

  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    async function loadWishlist() {
      if (authLoading) return;

      if (!user) {
        if (mounted) {
          setItems([]);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setErrorMessage("");

      try {
        const { data: wishlistRows, error: wishlistError } =
          await supabase
            .from("buyer_wishlist")
            .select("id, product_id, created_at")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false });

        if (wishlistError) throw wishlistError;

        const rows = (wishlistRows ?? []) as WishlistRow[];

        if (rows.length === 0) {
          if (mounted) setItems([]);
          return;
        }

        const productIds = rows.map((row) => row.product_id);

        const { data: products, error: productsError } =
          await supabase
            .from("products")
            .select(
              "id, name, description, price, category, image_url, stock, is_active, status, moderation_status"
            )
            .in("id", productIds);

        if (productsError) throw productsError;

        const productMap = new Map<number, Product>(
          ((products ?? []) as Product[]).map((product) => [
            product.id,
            product,
          ])
        );

        const wishlistItems = rows.map((row) => ({
          wishlistId: row.id,
          product: productMap.get(row.product_id) ?? null,
        }));

        if (mounted) setItems(wishlistItems);
      } catch (error) {
        console.error("Wishlist loading error:", error);

        if (mounted) {
          setErrorMessage(
            sw
              ? "Imeshindikana kupakia wishlist yako. Tafadhali jaribu tena."
              : "We couldn't load your wishlist. Please try again."
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadWishlist();

    return () => {
      mounted = false;
    };
  }, [user, authLoading, sw]);

  async function removeFromWishlist(
    wishlistId: string,
    productId: number | null
  ) {
    if (!user) return;

    setRemovingId(wishlistId);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      let query = supabase
        .from("buyer_wishlist")
        .delete()
        .eq("id", wishlistId)
        .eq("user_id", user.id);

      if (productId !== null) {
        query = query.eq("product_id", productId);
      }

      const { error } = await query;

      if (error) throw error;

      setItems((current) =>
        current.filter((item) => item.wishlistId !== wishlistId)
      );

      setSuccessMessage(
        sw
          ? "Bidhaa imeondolewa kwenye wishlist."
          : "Product removed from your wishlist."
      );
    } catch (error) {
      console.error("Wishlist removal error:", error);

      setErrorMessage(
        sw
          ? "Imeshindikana kuondoa bidhaa. Jaribu tena."
          : "Couldn't remove the product. Please try again."
      );
    } finally {
      setRemovingId(null);
    }
  }

  function handleAddToCart(product: Product) {
    if (
      product.price === null ||
      !Number.isFinite(Number(product.price)) ||
      Number(product.price) <= 0 ||
      (product.stock ?? 0) < 1
    ) {
      return;
    }

    // Tunahifadhi seller base price.
    // CartProvider ndiyo inayohesabu bei ya mwisho ya mteja.
    addItem({
      id: product.id,
      name: product.name,
      price: Number(product.price),
      image_url: product.image_url,
      category: product.category,
      stock: product.stock,
    });

    setSuccessMessage(
      sw
        ? "Bidhaa imeongezwa kwenye kikapu."
        : "Product added to your cart."
    );
  }

  function formatPrice(price: number | null) {
    if (price === null || !Number.isFinite(Number(price))) {
      return sw ? "Bei haijawekwa" : "Price not set";
    }

    return `TSh ${getCustomerPrice(Number(price)).toLocaleString("en-US", {
      maximumFractionDigits: 0,
    })}`;
  }

  const availableItems = items.filter(
    (item) =>
      item.product &&
      item.product.is_active &&
      item.product.status === "active" &&
      item.product.moderation_status === "approved" &&
      (item.product.stock ?? 0) > 0
  );

  const unavailableItems = items.length - availableItems.length;

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#25221f]">
      {/* TOP BAR */}
      <div className="flex min-h-[42px] items-center justify-center bg-[#292622] px-3 text-center text-[11px] tracking-wide text-white sm:text-sm">
        <span className="mr-2 text-[#e79508]">✦</span>
        {sw
          ? "SELBU MARKET — BIDHAA UNAZOZIPENDA"
          : "SELBU MARKET — YOUR FAVOURITE PRODUCTS"}
        <span className="ml-2 text-[#e79508]">✦</span>
      </div>

      {/* HEADER */}
      <header className="border-b border-[#e9d9c5] bg-[#f8ecdf]">
        <div className="mx-auto flex max-w-[1300px] items-center justify-between gap-3 px-4 py-4 sm:px-7 lg:px-10">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-10 w-9 items-center justify-center rounded-lg bg-[#e79508] text-2xl text-[#292622]">
              ♟
            </div>

            <div>
              <div className="text-xl font-black tracking-tight sm:text-2xl">
                <span className="text-[#e79508]">SELBU</span>
                <span className="ml-1 text-[#171614]">MARKET</span>
              </div>
              <p className="text-[10px] text-[#665b50]">
                Soko lako la mtandaoni.
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-4">
            <div className="hidden sm:block">
              <LanguageSwitcher />
            </div>

            <Link
              href="/cart"
              className="relative flex h-10 items-center gap-2 rounded-full border border-[#e5d7c6] bg-white px-3 text-sm font-semibold hover:bg-[#f1dfca]"
            >
              <span>🛒</span>
              <span className="hidden sm:inline">
                {sw ? "Kikapu" : "Cart"}
              </span>
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e79508] px-1 text-[10px] text-white">
                {itemCount}
              </span>
            </Link>

            <Link
              href="/account"
              className="rounded-full border border-[#e5d7c6] bg-white px-3 py-2 text-sm font-semibold hover:bg-[#f1dfca]"
            >
              {sw ? "Akaunti" : "Account"}
            </Link>
          </div>
        </div>
      </header>

      {/* CONTENT */}
      <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-7 sm:py-12 lg:px-10">
        <div className="mb-8">
          <Link
            href="/account"
            className="text-sm font-medium text-[#987044] hover:text-[#e79508]"
          >
            ← {sw ? "Rudi kwenye akaunti" : "Back to account"}
          </Link>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#e79508]">
                SELBU MARKET
              </p>

              <h1 className="text-3xl font-black sm:text-4xl">
                {sw ? "Wishlist Yangu" : "My Wishlist"}
              </h1>

              <p className="mt-2 max-w-xl text-sm leading-6 text-[#766b60]">
                {sw
                  ? "Hifadhi bidhaa unazozipenda ili uweze kuzipata kwa urahisi wakati wowote."
                  : "Save products you love so you can easily find them whenever you need."}
              </p>
            </div>

            <div className="rounded-2xl border border-[#ead9c5] bg-white px-5 py-3">
              <p className="text-xs text-[#8b7d70]">
                {sw ? "Bidhaa zilizohifadhiwa" : "Saved products"}
              </p>
              <p className="text-2xl font-black text-[#e79508]">
                {items.length}
              </p>
            </div>
          </div>
        </div>

        {/* MESSAGES */}
        {successMessage && (
          <div className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {successMessage}
          </div>
        )}

        {errorMessage && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {errorMessage}
          </div>
        )}

        {/* AUTH CHECK */}
        {!authLoading && !user && (
          <div className="rounded-3xl border border-[#ead9c5] bg-white px-5 py-14 text-center shadow-sm">
            <div className="mb-4 text-5xl">♡</div>
            <h2 className="text-xl font-bold">
              {sw ? "Ingia kwenye akaunti yako" : "Sign in to your account"}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#766b60]">
              {sw
                ? "Unahitaji kuingia ili kuona na kusimamia bidhaa ulizohifadhi."
                : "You need to sign in to view and manage your saved products."}
            </p>
            <Link
              href="/login"
              className="mt-6 inline-flex rounded-full bg-[#e79508] px-7 py-3 text-sm font-bold text-white transition hover:bg-[#c77d00]"
            >
              {sw ? "Ingia sasa" : "Sign in"}
            </Link>
          </div>
        )}

        {/* LOADING */}
        {(authLoading || loading) && (
          <div className="rounded-3xl border border-[#ead9c5] bg-white py-20 text-center">
            <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-[#f1dfca] border-t-[#e79508]" />
            <p className="text-sm text-[#766b60]">
              {sw ? "Inapakia wishlist yako..." : "Loading your wishlist..."}
            </p>
          </div>
        )}

        {/* EMPTY STATE */}
        {!authLoading && !loading && user && items.length === 0 && (
          <div className="rounded-3xl border border-[#ead9c5] bg-white px-5 py-16 text-center shadow-sm">
            <div className="mb-5 text-6xl text-[#e79508]">♡</div>

            <h2 className="text-xl font-bold">
              {sw ? "Wishlist yako bado iko tupu" : "Your wishlist is empty"}
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#766b60]">
              {sw
                ? "Bado hujahifadhi bidhaa yoyote. Tembelea marketplace na uhifadhi bidhaa unazozipenda."
                : "You haven't saved any products yet. Explore the marketplace and save products you love."}
            </p>

            <Link
              href="/"
              className="mt-7 inline-flex rounded-full bg-[#e79508] px-7 py-3 text-sm font-bold text-white transition hover:bg-[#c77d00]"
            >
              {sw ? "Endelea kununua" : "Explore products"} →
            </Link>
          </div>
        )}

        {/* AVAILABLE PRODUCTS */}
        {!authLoading && !loading && user && availableItems.length > 0 && (
          <>
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {sw ? "Bidhaa ulizohifadhi" : "Your saved products"}
              </h2>

              <span className="text-xs text-[#8b7d70]">
                {availableItems.length}{" "}
                {sw ? "zinapatikana" : "available"}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {availableItems.map(({ wishlistId, product }) => {
                if (!product) return null;

                return (
                  <article
                    key={wishlistId}
                    className="overflow-hidden rounded-2xl border border-[#eadfD2] bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
                  >
                    <Link
                      href={`/product/${product.id}`}
                      className="relative block aspect-square overflow-hidden bg-[#f5eee5]"
                    >
                      <Image
                        src={product.image_url || fallbackImage}
                        alt={product.name}
                        width={600}
                        height={600}
                        unoptimized
                        className="h-full w-full object-cover transition duration-500 hover:scale-105"
                      />

                      <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[10px] font-bold text-green-700 shadow-sm">
                        {sw ? "Inapatikana" : "Available"}
                      </span>
                    </Link>

                    <div className="p-4">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#a18b73]">
                        {product.category || (sw ? "Bidhaa" : "Product")}
                      </p>

                      <Link href={`/product/${product.id}`}>
                        <h3 className="mt-1 line-clamp-2 min-h-12 text-sm font-bold text-[#292622] hover:text-[#c77d00]">
                          {product.name}
                        </h3>
                      </Link>

                      <p className="mt-2 text-lg font-black text-[#bd7600]">
                        {formatPrice(product.price)}
                      </p>

                      <p className="mt-1 text-xs text-[#8b7d70]">
                        {sw
                          ? `Stock: ${product.stock}`
                          : `Stock: ${product.stock}`}
                      </p>

                      <button
                        type="button"
                        onClick={() => handleAddToCart(product)}
                        disabled={
                          product.price === null ||
                          !Number.isFinite(Number(product.price)) ||
                          Number(product.price) <= 0
                        }
                        className="mt-4 w-full rounded-xl bg-[#292622] px-3 py-3 text-xs font-bold text-white transition hover:bg-[#e79508] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        🛒 {sw ? "Ongeza kwenye kikapu" : "Add to cart"}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          removeFromWishlist(wishlistId, product.id)
                        }
                        disabled={removingId === wishlistId}
                        className="mt-2 w-full rounded-xl border border-[#ead9c5] px-3 py-2.5 text-xs font-semibold text-[#8a5c43] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      >
                        {removingId === wishlistId
                          ? sw
                            ? "Inaondoa..."
                            : "Removing..."
                          : `♡ ${sw ? "Ondoa kwenye wishlist" : "Remove from wishlist"}`}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {/* UNAVAILABLE PRODUCTS */}
        {!authLoading && !loading && user && unavailableItems > 0 && (
          <div className="mt-10 rounded-2xl border border-[#ead9c5] bg-[#f8ecdf] p-5">
            <h3 className="font-bold text-[#292622]">
              {sw ? "Bidhaa zisizopatikana" : "Unavailable products"}
              <span className="ml-2 text-sm font-normal text-[#8b7d70]">
                ({unavailableItems})
              </span>
            </h3>

            <p className="mt-1 text-sm text-[#766b60]">
              {sw
                ? "Baadhi ya bidhaa ulizohifadhi hazipatikani kwa sasa, zimeisha stock au hazijaidhinishwa."
                : "Some saved products are currently unavailable, out of stock, or not approved."}
            </p>

            <div className="mt-4 space-y-2">
              {items
                .filter(
                  ({ product }) =>
                    !product ||
                    !product.is_active ||
                    product.status !== "active" ||
                    product.moderation_status !== "approved" ||
                    (product.stock ?? 0) < 1
                )
                .map(({ wishlistId, product }) => (
                  <div
                    key={wishlistId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3"
                  >
                    <span className="text-sm font-medium text-[#665b50]">
                      {product?.name ||
                        (sw
                          ? "Bidhaa haipatikani tena"
                          : "Product no longer available")}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        removeFromWishlist(
                          wishlistId,
                          product?.id ?? null
                        )
                      }
                      disabled={removingId === wishlistId}
                      className="text-xs font-bold text-red-600 hover:text-red-800 disabled:opacity-50"
                    >
                      {sw ? "Ondoa" : "Remove"}
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* FOOTER ACTION */}
        {!authLoading && !loading && user && items.length > 0 && (
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#292622] p-6 text-white">
            <div>
              <h3 className="font-bold">
                {sw ? "Unatafuta bidhaa nyingine?" : "Looking for more products?"}
              </h3>
              <p className="mt-1 text-xs text-white/65">
                {sw
                  ? "Endelea kugundua bidhaa mbalimbali kwenye SELBU MARKET."
                  : "Discover more products on SELBU MARKET."}
              </p>
            </div>

            <Link
              href="/"
              className="rounded-full bg-[#e79508] px-6 py-3 text-xs font-bold text-white transition hover:bg-[#c77d00]"
            >
              {sw ? "Nunua bidhaa" : "Shop products"} →
            </Link>
          </div>
        )}
      </section>

      {/* FOOTER */}
      <footer className="mt-10 bg-[#292622] px-4 py-8 text-center text-xs text-white/60">
        <p className="font-black tracking-wide">
          <span className="text-[#e79508]">SELBU</span> MARKET
        </p>
        <p className="mt-2">
          © {new Date().getFullYear()} SELBU MARKET.{" "}
          {sw ? "Haki zote zimehifadhiwa." : "All rights reserved."}
        </p>
      </footer>
    </main>
  );
}
