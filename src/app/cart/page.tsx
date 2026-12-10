
"use client";

import Link from "next/link";
import Image from "next/image";
import {
  useCart,
} from "@/components/cart/CartProvider";
import { quantityUnitLabel } from "@/lib/product-quantity";
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ArrowLeft,
} from "lucide-react";

const money = (amount: number) =>
  new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 2,
  }).format(amount);

export default function CartPage() {
  const {
    items,
    itemCount,
    subtotal,
    removeItem,
    updateQuantity,
    pricingStatus,
    syncStatus,
  } = useCart();

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-sm font-bold text-[#777168] hover:text-[#e79508]"
        >
          <ArrowLeft size={18} />
          Endelea kununua
        </Link>

        <div className="mb-8">
          <h1 className="text-3xl font-black text-[#292622] sm:text-4xl">
            Kikapu changu
          </h1>

          <p className="mt-2 text-sm text-[#777168]">
            Una bidhaa {itemCount} kwenye kikapu chako.
          </p>
          <p className="mt-2 text-xs font-semibold text-[#777168]" role="status" aria-live="polite">
            {syncStatus === "synced"
              ? "Kikapu kimehifadhiwa kwenye akaunti yako. Utaendelea kukikuta ukitumia kifaa kingine."
              : syncStatus === "syncing" || syncStatus === "loading"
                ? "SELBU inasawazisha kikapu chako na akaunti..."
                : syncStatus === "error"
                  ? "Kikapu hakijaweza kusawazishwa. Hakikisha intaneti ipo kabla ya kuondoka kwenye ukurasa."
                  : "Kikapu cha mgeni kinahifadhiwa kwenye kifaa hiki. Ingia kwenye akaunti ili kisawazishwe kwenye vifaa vyako."}
          </p>
        </div>

        {items.length === 0 ? (
          <section className="rounded-3xl border border-[#e9e1d4] bg-white px-6 py-16 text-center">
            <ShoppingBag
              size={52}
              className="mx-auto mb-5 text-[#e79508]"
            />

            <h2 className="text-xl font-black text-[#292622]">
              Kikapu chako bado hakina bidhaa
            </h2>

            <p className="mt-2 text-sm text-[#777168]">
              Tembelea duka na ongeza bidhaa unazozipenda.
            </p>

            <Link
              href="/"
              className="mt-7 inline-flex rounded-xl bg-[#e79508] px-7 py-3 font-bold text-white hover:bg-[#cf8100]"
            >
              Anza kununua
            </Link>
          </section>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
            <section className="space-y-4">
              {pricingStatus !== "ready" || items.some((item) => item.price_verified !== true) ? <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">SELBU inathibitisha bei na upatikanaji wa bidhaa kutoka database. Checkout itafunguliwa baada ya uthibitisho.</p> : null}
              {items.map((item) => {
                const customerPrice = item.customer_price ?? 0;
                const originalCustomerPrice = item.original_customer_price ?? null;
                const lineTotal = customerPrice * item.quantity;

                return (
                  <article
                    key={item.id}
                    className="flex flex-col gap-4 rounded-2xl border border-[#e9e1d4] bg-white p-4 sm:flex-row sm:items-center"
                  >
                    <div className="relative h-28 w-full shrink-0 overflow-hidden rounded-xl bg-[#f5eee5] sm:w-28">
                      {item.image_url ? (
                        <Image
                          src={item.image_url}
                          alt={item.name}
                          fill
                          sizes="112px"
                          className="object-cover"
                          unoptimized
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-[#999187]">
                          Hakuna picha
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h2 className="font-bold text-[#292622]">
                        {item.name}
                      </h2>

                      {item.original_customer_price != null ? (
                        <p className="mt-1 text-xs font-semibold text-[#928779] line-through">{money(originalCustomerPrice ?? 0)}</p>
                      ) : null}
                      <p className={`mt-1 text-sm font-bold ${item.original_price && item.original_price > item.price ? "text-[#d17a00]" : "text-[#777168]"}`}>
                        {item.price_verified ? `${money(customerPrice)} kwa bidhaa` : "Bei haijathibitishwa"}
                      </p>

                      <p className="mt-2 font-black text-[#e79508]">
                        {item.price_verified ? money(lineTotal) : "—"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                      <div className="flex items-center gap-3 rounded-xl border border-[#e9e1d4] p-1">
                        <button
                          type="button"
                          aria-label="Punguza idadi"
                          onClick={() =>
                            updateQuantity(item.id, item.quantity - 1)
                          }
                          className="rounded-lg p-2 hover:bg-[#fff3dc]"
                        >
                          <Minus size={16} />
                        </button>

                        <span className="min-w-5 text-center text-sm font-bold">
                          {item.quantity} {item.quantity_unit && item.quantity_unit !== "piece" ? quantityUnitLabel(item.quantity_unit) : ""}
                        </span>

                        <button
                          type="button"
                          aria-label="Ongeza idadi"
                          disabled={
                            item.stock != null &&
                            item.quantity >= item.stock
                          }
                          onClick={() =>
                            updateQuantity(item.id, item.quantity + 1)
                          }
                          className="rounded-lg p-2 hover:bg-[#fff3dc] disabled:opacity-40"
                        >
                          <Plus size={16} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="inline-flex items-center gap-2 text-xs font-bold text-red-600 hover:text-red-800"
                      >
                        <Trash2 size={15} />
                        Ondoa
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>

            <aside className="h-fit rounded-2xl border border-[#e9e1d4] bg-white p-6">
              <h2 className="text-lg font-black text-[#292622]">
                Muhtasari wa oda
              </h2>

              <div className="mt-6 flex justify-between text-sm text-[#777168]">
                <span>Bidhaa ({itemCount})</span>
                <span>{pricingStatus === "ready" && items.every((item) => item.price_verified === true) ? money(subtotal) : "Inathibitisha bei..." }</span>
              </div>

              <div className="mt-4 flex justify-between border-t border-[#e9e1d4] pt-4 font-black text-[#292622]">
                <span>Jumla</span>
                <span>{money(subtotal)}</span>
              </div>

              <p className="mt-3 text-xs text-[#999187]">
                Gharama za usafirishaji zitahesabiwa wakati wa checkout.
              </p>

              <Link
                href="/checkout"
                aria-disabled={pricingStatus !== "ready" || items.some((item) => item.price_verified !== true)}
                className={`mt-7 flex w-full justify-center rounded-xl bg-[#e79508] px-5 py-4 font-black text-white hover:bg-[#cf8100] ${(pricingStatus !== "ready" || items.some((item) => item.price_verified !== true)) ? "pointer-events-none opacity-50" : ""}`}
              >
                Endelea kulipia
              </Link>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
