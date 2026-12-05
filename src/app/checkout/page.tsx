
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, MapPin, ShoppingBag } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import {
  useCart,
} from "@/components/cart/CartProvider";
import { supabase } from "@/lib/supabase";

type SavedDeliveryAddress = {
  id: string;
  label: string;
  full_name: string;
  phone: string;
  alternative_phone: string | null;
  country: string;
  region: string;
  district: string;
  ward: string;
  street: string;
  house_number: string | null;
  delivery_instructions: string | null;
  is_default: boolean;
  latitude: number | null;
  longitude: number | null;
};

const formatSavedAddress = (item: SavedDeliveryAddress) =>
  [
    item.full_name, item.alternative_phone, item.country, item.region,
    item.district, item.ward, item.street, item.house_number,
    item.delivery_instructions,
  ].filter(Boolean).join(", ");

const money = (amount: number) =>
  new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 2,
  }).format(amount);

export default function CheckoutPage() {
  const { user, loading } = useAuth();
  const { items, itemCount, subtotal, clearCart, pricingStatus } = useCart();
  const router = useRouter();

  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [savedAddresses, setSavedAddresses] = useState<SavedDeliveryAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadSavedAddresses() {
      const { data, error } = await supabase
        .from("customer_addresses")
        .select("id,label,full_name,phone,alternative_phone,country,region,district,ward,street,house_number,delivery_instructions,is_default,latitude,longitude")
        .eq("user_id", user!.id)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) {
        console.error("CHECKOUT SAVED ADDRESSES ERROR:", error);
        return;
      }
      const addresses = (data ?? []) as SavedDeliveryAddress[];
      setSavedAddresses(addresses);
      const defaultAddress = addresses.find((item) => item.is_default) ?? addresses[0];
      if (defaultAddress) {
        setSelectedAddressId(defaultAddress.id);
        setPhone(defaultAddress.phone || "");
        setAddress(formatSavedAddress(defaultAddress));
      }
    }
    void loadSavedAddresses();
    return () => { active = false; };
  }, [user]);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  async function handleContinue(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setMessage("");

    if (!user) {
      router.replace("/login");
      return;
    }

    if (pricingStatus !== "ready" || items.some((item) => item.price_verified !== true)) {
      setMessage("Bei za bidhaa bado hazijathibitishwa. Subiri kidogo kisha jaribu tena.");
      return;
    }

    if (!items.length) {
      setMessage("Kikapu chako hakina bidhaa.");
      return;
    }

    setSubmitting(true);

    try {
      // A saved GPS pin is copied into the order's delivery note only after
      // the buyer explicitly selected that saved address. Seller access remains
      // governed by the existing paid-order, seller-item-scoped fulfillment RPC.
      const selectedSavedAddress = savedAddresses.find((item) => item.id === selectedAddressId);
      const deliveryAddress = selectedSavedAddress?.latitude != null && selectedSavedAddress.longitude != null
        ? `${address.trim()}\nGPS map: https://www.google.com/maps?q=${selectedSavedAddress.latitude},${selectedSavedAddress.longitude}`
        : address.trim();

      // Reuse the same key after a timeout/network retry for the same
      // cart and delivery details. This prevents duplicate orders if the
      // database committed but the browser did not receive the response.
      const checkoutFingerprint = JSON.stringify({
        items: items
          .map((item) => ({ product_id: item.id, quantity: item.quantity }))
          .sort((a, b) => a.product_id - b.product_id),
        phone: phone.trim(),
        address: deliveryAddress,
      });
      const storageKey = `selbu-checkout-attempt:${user.id}`;
      let checkoutKey: string;

      try {
        const stored = sessionStorage.getItem(storageKey);
        const parsed = stored ? JSON.parse(stored) as {
          fingerprint?: string;
          key?: string;
        } : null;

        if (
          parsed?.fingerprint === checkoutFingerprint &&
          typeof parsed.key === "string" &&
          parsed.key.length > 10
        ) {
          checkoutKey = parsed.key;
        } else {
          checkoutKey = crypto.randomUUID();
          sessionStorage.setItem(
            storageKey,
            JSON.stringify({ fingerprint: checkoutFingerprint, key: checkoutKey })
          );
        }
      } catch {
        throw new Error(
          "Imeshindikana kuandaa checkout salama kwenye browser hii. Tafadhali ruhusu session storage kisha jaribu tena."
        );
      }

      const { data, error } = await supabase.rpc(
        "create_marketplace_order",
        {
          // Server ndiyo inayothibitisha bidhaa, bei, commission na stock.
          p_items: items.map((item) => ({
            product_id: item.id,
            quantity: item.quantity,
          })),
          p_delivery_phone: phone.trim(),
          p_delivery_address: deliveryAddress,
          p_checkout_idempotency_key: checkoutKey,
        }
      );

      if (error) {
        throw error;
      }

      if (!data || data.success !== true || !data.order_id) {
        throw new Error("Oda haikuhifadhiwa. Tafadhali jaribu tena.");
      }

      // The order is safely persisted (or this was an idempotent replay).
      // Remove the attempt key only after receiving the successful RPC result.
      sessionStorage.removeItem(`selbu-checkout-attempt:${user.id}`);
      clearCart();

      router.push(
        `/orders?created=${encodeURIComponent(data.order_number)}`
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Imeshindikana kuhifadhi oda. Jaribu tena.";

      setMessage(errorMessage);
      setSubmitting(false);
    }
  }

  if (loading || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fffaf4]">
        <p className="text-sm font-semibold text-[#777168]">
          Inapakia checkout...
        </p>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="min-h-screen bg-[#fffaf4] px-4 py-16">
        <section className="mx-auto max-w-xl rounded-3xl border border-[#e9e1d4] bg-white p-8 text-center">
          <ShoppingBag
            size={44}
            className="mx-auto mb-4 text-[#e79508]"
          />

          <h1 className="text-2xl font-black text-[#292622]">
            Kikapu chako hakina bidhaa
          </h1>

          <p className="mt-2 text-sm text-[#777168]">
            Ongeza bidhaa kabla ya kuendelea na checkout.
          </p>

          <Link
            href="/"
            className="mt-6 inline-flex rounded-xl bg-[#e79508] px-6 py-3 font-bold text-white"
          >
            Rudi dukani
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/cart"
          className="mb-8 inline-flex items-center gap-2 text-sm font-bold text-[#777168] hover:text-[#e79508]"
        >
          <ArrowLeft size={18} />
          Rudi kwenye kikapu
        </Link>

        <h1 className="mb-2 text-3xl font-black text-[#292622]">
          Malizia oda yako
        </h1>

        <p className="mb-8 text-sm text-[#777168]">
          Weka taarifa za kupokea bidhaa zako.
        </p>

        <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
          <form
            onSubmit={handleContinue}
            className="space-y-6 rounded-3xl border border-[#e9e1d4] bg-white p-6 sm:p-8"
          >
            <div>
              <h2 className="mb-5 flex items-center gap-2 text-lg font-black text-[#292622]">
                <MapPin className="text-[#e79508]" />
                Taarifa za delivery
              </h2>

              <label
                htmlFor="checkout-email"
                className="mb-2 block text-sm font-bold text-[#292622]"
              >
                Email
              </label>

              <input
                id="checkout-email"
                type="email"
                value={user.email ?? ""}
                readOnly
                className="mb-5 w-full rounded-xl border border-[#e9e1d4] bg-gray-50 px-4 py-3 text-sm"
              />

              {savedAddresses.length > 0 && (
                <div className="mb-5 rounded-xl border border-[#e9e1d4] bg-[#fffaf4] p-4">
                  <label htmlFor="saved-delivery-address" className="block text-sm font-bold text-[#292622]">Chagua anwani uliyohifadhi</label>
                  <select
                    id="saved-delivery-address"
                    value={selectedAddressId}
                    onChange={(event) => {
                      const next = savedAddresses.find((item) => item.id === event.target.value);
                      setSelectedAddressId(event.target.value);
                      if (next) {
                        setPhone(next.phone || "");
                        setAddress(formatSavedAddress(next));
                      }
                    }}
                    className="mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm"
                  >
                    {savedAddresses.map((item) => (
                      <option key={item.id} value={item.id}>{item.label} · {item.region}, {item.district}, {item.street}</option>
                    ))}
                    <option value="">Tumia anwani tofauti / andika kwa mkono</option>
                  </select>
                  <Link href="/account/addresses" className="mt-2 inline-block text-xs font-bold text-[#9a6500] underline">Simamia anwani zangu</Link>
                  {savedAddresses.find((item) => item.id === selectedAddressId)?.latitude != null && (
                    <p className="mt-2 text-xs leading-5 text-[#6f665a]">Anwani hii ina GPS uliyoshiriki kwa hiari. Kiungo cha ramani kitaambatanishwa kwenye maelekezo ya delivery ya oda hii.</p>
                  )}
                </div>
              )}

              <label
                htmlFor="checkout-phone"
                className="mb-2 block text-sm font-bold text-[#292622]"
              >
                Namba ya simu
              </label>

              <input
                id="checkout-phone"
                type="tel"
                value={phone}
                onChange={(event) => { setPhone(event.target.value); setSelectedAddressId(""); }}
                required
                minLength={7}
                maxLength={20}
                placeholder="Mfano: 07XXXXXXXX"
                className="mb-5 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 text-sm outline-none focus:border-[#e79508]"
              />

              <label
                htmlFor="checkout-address"
                className="mb-2 block text-sm font-bold text-[#292622]"
              >
                Anwani kamili ya kupokea bidhaa
              </label>

              <textarea
                id="checkout-address"
                value={address}
                onChange={(event) => { setAddress(event.target.value); setSelectedAddressId(""); }}
                required
                minLength={5}
                rows={4}
                placeholder="Mkoa, wilaya, eneo, mtaa na maelekezo ya kufika..."
                className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 text-sm outline-none focus:border-[#e79508]"
              />
            </div>

            {message && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || pricingStatus !== "ready" || items.some((item) => item.price_verified !== true)}
              className="w-full rounded-xl bg-[#e79508] px-5 py-4 font-black text-white transition hover:bg-[#cf8100] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Inahifadhi oda..."
                : pricingStatus === "loading"
                  ? "Inathibitisha bei..."
                  : pricingStatus === "error" || items.some((item) => item.price_verified !== true)
                    ? "Bei haijathibitishwa"
                    : "Thibitisha na hifadhi oda"}
            </button>

            <p className="text-xs leading-5 text-[#999187]">
              Oda itahifadhiwa ikiwa na hali ya kusubiri malipo.
              Kubonyeza kitufe hiki hakumaanishi kuwa malipo yamefanyika.
            </p>
          </form>

          <aside className="h-fit rounded-3xl border border-[#e9e1d4] bg-white p-6">
            <h2 className="text-lg font-black text-[#292622]">
              Muhtasari wa oda
            </h2>

            <div className="mt-5 space-y-4">
              {items.map((item) => {
                const customerPrice = item.customer_price ?? 0;

                return (
                  <div
                    key={item.id}
                    className="flex justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0 text-[#777168]">
                      {item.name} × {item.quantity}
                      {item.original_customer_price != null ? (
                        <span className="mt-1 block text-[11px] text-[#928779] line-through">{money((item.original_customer_price ?? 0) * item.quantity)}</span>
                      ) : null}
                    </span>

                    <span className={`shrink-0 font-bold ${item.original_price && item.original_price > item.price ? "text-[#d17a00]" : "text-[#292622]"}`}>
                      {item.price_verified ? money(customerPrice * item.quantity) : "Bei haijathibitishwa"}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex justify-between border-t border-[#e9e1d4] pt-5 text-sm">
              <span>Idadi ya bidhaa</span>
              <strong>{itemCount}</strong>
            </div>

            <div className="mt-4 flex justify-between text-lg font-black text-[#292622]">
              <span>Jumla</span>
              <span>{pricingStatus === "ready" && items.every((item) => item.price_verified === true) ? money(subtotal) : "Inathibitisha bei..." }</span>
            </div>

            {pricingStatus !== "ready" || items.some((item) => item.price_verified !== true) ? <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Bei na stock vinathibitishwa upya kutoka database. Hutaweza kuendelea hadi uthibitisho ukamilike.</p> : null}
            <p className="mt-4 text-xs leading-5 text-[#999187]">
              Hii ni jumla ya bei za bidhaa kwa mnunuzi.
              Bei halisi na stock vitathibitishwa tena kutoka database
              wakati wa kuhifadhi oda.
            </p>
          </aside>
        </div>
      </div>
    </main>
  );
}
