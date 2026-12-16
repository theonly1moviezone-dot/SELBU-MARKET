
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/shared/AuthProvider";
import OrderCancellationPanel from "@/components/orders/OrderCancellationPanel";
import OrderReceiptLink from "@/components/orders/OrderReceiptLink";
import OrderItemRefundPanel from "@/components/orders/OrderItemRefundPanel";
import { Copy, Check } from "lucide-react";
import { enqueueDeliveryIntent, listDeliveryIntents, removeDeliveryIntent, updateDeliveryIntent, withDeliverySyncLock, type DeliveryIntent } from "@/lib/offline-delivery-confirmation";

type OrderItem = {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  gross_amount: number | null;
  commission_amount: number | null;
  status: string;
  tracking_number: string | null;
  delivery_provider: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  seller_approved_at: string | null;
};

type HistoryItem = {
  id: string;
  order_item_id: string;
  old_status: string | null;
  new_status: string;
  note: string | null;
  created_at: string;
};

type Order = {
  id: string;
  order_number: string;
  status: string;
  total_amount: number;
  delivery_address: string | null;
  delivery_phone: string | null;
  created_at: string;
  payment_expires_at: string | null;
};

const paymentLabels: Record<string, string> = {
  pending: "Inasubiri malipo",
  paid: "Imelipiwa",
  processing: "Malipo yamethibitishwa",
  shipped: "Malipo yamethibitishwa",
  delivered: "Malipo yamethibitishwa",
  cancelled: "Imeghairiwa",
  expired: "Muda wa malipo umeisha",
  refunded: "Imerejeshwa",
};

const fulfillmentLabels: Record<string, string> = {
  pending: "Inasubiri kuandaliwa",
  processing: "Inaandaliwa",
  shipped: "Imesafirishwa",
  delivered: "Imepokelewa",
  cancelled: "Imeghairiwa",
  expired: "Muda wa malipo umeisha",
  refunded: "Imerejeshwa",
};

const money = (amount: number) =>
  new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 0,
  }).format(amount);

const formatDate = (value: string) =>
  new Date(value).toLocaleString("sw-TZ", {
    dateStyle: "medium",
    timeStyle: "short",
  });

export default function OrderDetailsPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;
  const { user, loading: authLoading } = useAuth();

  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [orderNumberCopied, setOrderNumberCopied] = useState(false);
  const [error, setError] = useState("");
  const [confirmingItemId, setConfirmingItemId] = useState<string | null>(
    null
  );
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [isOnline, setIsOnline] = useState(true);
  const [offlineIntents, setOfflineIntents] = useState<DeliveryIntent[]>([]);
  const [sharingLocationId, setSharingLocationId] = useState<string | null>(null);

  useEffect(() => {
    if (order?.status !== "pending" || !order.payment_expires_at) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [order?.status, order?.payment_expires_at]);

  const loadOrder = useCallback(async (showLoading = true) => {
    if (!user) return;

    if (showLoading) {
      setLoading(true);
    }

    setError("");

    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .select(
        "id, order_number, status, total_amount, delivery_address, delivery_phone, created_at, payment_expires_at"
      )
      .eq("id", orderId)
      .eq("buyer_id", user.id)
      .maybeSingle();

    if (orderError || !orderData) {
      setError("Oda hii haijapatikana au huna ruhusa ya kuiona.");
      setLoading(false);
      return;
    }

    const { data: itemData, error: itemError } = await supabase
      .from("order_items")
      .select(
        "id, product_name, quantity, unit_price, gross_amount, commission_amount, status, tracking_number, delivery_provider, shipped_at, delivered_at, seller_approved_at"
      )
      .eq("order_id", orderId);

    if (itemError) {
      setError("Imeshindikana kupata bidhaa za oda hii.");
      setLoading(false);
      return;
    }

    const loadedItems = (itemData ?? []) as OrderItem[];
    const itemIds = loadedItems.map((item) => item.id);

    let loadedHistory: HistoryItem[] = [];

    if (itemIds.length > 0) {
      const { data: historyData, error: historyError } = await supabase
        .from("order_status_history")
        .select(
          "id, order_item_id, old_status, new_status, note, created_at"
        )
        .in("order_item_id", itemIds)
        .order("created_at", { ascending: true });

      if (historyError) {
        setError("Imeshindikana kupata historia ya usafirishaji.");
        setLoading(false);
        return;
      }

      loadedHistory = (historyData ?? []) as HistoryItem[];
    }

    setOrder(orderData as Order);
    setItems(loadedItems);
    setHistory(loadedHistory);
    setLoading(false);
  }, [user, orderId]);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      return;
    }

    let cancelled = false;

    async function initialLoad() {
      await loadOrder();

      if (cancelled) return;
    }

    initialLoad();

    return () => {
      cancelled = true;
    };
  }, [user, authLoading, loadOrder]);

  useEffect(() => {
    const refreshOfflineState = async () => {
      setIsOnline(navigator.onLine);
      try { setOfflineIntents(await listDeliveryIntents()); } catch { /* IndexedDB unavailable; online confirmation remains usable. */ }
    };
    const onOnline = () => { void refreshOfflineState(); };
    const onOffline = () => { setIsOnline(false); };
    void refreshOfflineState();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const queueOfflineConfirmation = async (itemId: string) => {
    try {
      const intent = await enqueueDeliveryIntent(itemId);
      setOfflineIntents(await listDeliveryIntents());
      setActionMessage(intent.state === "waiting_for_network"
        ? "Ombi la uthibitisho limehifadhiwa kwenye kifaa. Halijathibitishwa na SELBU; subiri mtandao kisha weka PIN."
        : "Ombi limehifadhiwa. Halijathibitishwa na SELBU.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Imeshindikana kuhifadhi ombi la offline.");
    }
  };

  const syncOfflineConfirmation = async (intent: DeliveryIntent) => {
    const pin = window.prompt("Mtandao umerudi. Weka PIN yako ili SELBU ithibitishe kupokea bidhaa.");
    if (!pin) {
      await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "PIN haijaingizwa." });
      setOfflineIntents(await listDeliveryIntents());
      return;
    }
    if (!/^[0-9]{6}$/.test(pin)) {
      await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "PIN si sahihi." });
      setActionError("PIN lazima iwe na tarakimu sita.");
      setOfflineIntents(await listDeliveryIntents());
      return;
    }
    await updateDeliveryIntent(intent.orderItemId, { state: "synchronizing", attempts: intent.attempts + 1 });
    setOfflineIntents(await listDeliveryIntents());
    try {
      const response = await fetch("/api/orders/delivery-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm_delivery", orderItemId: intent.orderItemId, pin, idempotencyKey: intent.idempotencyKey }),
      });
      const result = await response.json();
      if (response.status === 401) {
        await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "Session expired." });
        setActionError("Session imeisha. Ingia tena, kisha jaribu kusawazisha ombi.");
      } else if (response.ok && result.serverVerified === true && result.data?.success === true) {
        await removeDeliveryIntent(intent.orderItemId);
        setActionMessage("SELBU imethibitisha ombi la offline baada ya kuhakiki PIN na oda.");
        await loadOrder(false);
      } else if (response.status >= 500) {
        await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "Server temporarily unavailable." });
        setActionError("Server haipatikani kwa sasa. Ombi limehifadhiwa kwa jaribio jingine.");
      } else {
        await updateDeliveryIntent(intent.orderItemId, { state: "rejected", lastError: result.error || "Request rejected." });
        setActionError(result.error || "Ombi limekataliwa na server. Angalia hali ya oda au PIN.");
      }
    } catch {
      await updateDeliveryIntent(intent.orderItemId, { state: "retry_required", lastError: "Network unavailable." });
      setActionError("Mtandao umekatika. Ombi limehifadhiwa; jaribu tena ukiwa online.");
    }
    setOfflineIntents(await listDeliveryIntents());
  };

  const retryOfflineConfirmations = async () => {
    if (!navigator.onLine) return;
    await withDeliverySyncLock(async () => {
      const pending = await listDeliveryIntents();
      for (const intent of pending) {
        if (intent.state === "rejected") continue;
        await syncOfflineConfirmation(intent);
      }
    });
    setOfflineIntents(await listDeliveryIntents());
  };

  const shareDeliveryLocation = (itemId: string) => {
    if (!navigator.geolocation) {
      setActionError("Kivinjari hiki hakiungi mkono GPS. Tumia anwani uliyoihifadhi.");
      return;
    }
    setSharingLocationId(itemId);
    setActionError("");
    setActionMessage("");
    navigator.geolocation.getCurrentPosition(async (position) => {
      try {
        const { error: locationError } = await supabase.rpc("buyer_set_delivery_live_location_v1", {
          p_order_item_id: itemId,
          p_latitude: position.coords.latitude,
          p_longitude: position.coords.longitude,
          p_accuracy_m: position.coords.accuracy,
        });
        if (locationError) throw locationError;
        setActionMessage("GPS yako imeshirikiwa kwa seller wa oda hii pekee. Unaweza kusimamisha kushiriki wakati wowote.");
      } catch (cause) {
        setActionError(cause instanceof Error ? cause.message : "Imeshindikana kushiriki GPS. Hakikisha oda inaruhusu location sharing.");
      } finally {
        setSharingLocationId(null);
      }
    }, (geoError) => {
      setActionError(geoError.code === geoError.PERMISSION_DENIED
        ? "Hujaruhusu GPS. Unaweza kutumia anwani ya kawaida."
        : "GPS haipatikani kwa sasa. Jaribu tena au tumia anwani ya kawaida.");
      setSharingLocationId(null);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };

  const stopDeliveryLocationSharing = async (itemId: string) => {
    setActionError("");
    setActionMessage("");
    try {
      const { error: stopError } = await supabase.rpc("buyer_stop_delivery_live_location_v1", { p_order_item_id: itemId });
      if (stopError) throw stopError;
      setActionMessage("Kushiriki GPS kumesimamishwa kwa oda hii.");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Imeshindikana kusimamisha GPS.");
    }
  };

  const setDeliveryPin = async () => {
    const pin = window.prompt("Weka PIN mpya ya uthibitisho yenye tarakimu sita.");
    if (!pin) return;
    const currentPin = window.prompt("Ikiwa tayari una PIN, weka PIN yako ya sasa. Acha wazi kwa PIN ya kwanza.") || "";
    if (!/^[0-9]{6}$/.test(pin) || (currentPin && !/^[0-9]{6}$/.test(currentPin))) {
      setActionError("PIN lazima iwe na tarakimu sita.");
      return;
    }
    setActionError("");
    try {
      const response = await fetch("/api/orders/delivery-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_pin", pin, currentPin: currentPin || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Imeshindikana kuhifadhi PIN.");
      setActionMessage("PIN yako ya uthibitisho imehifadhiwa kwa usalama.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Imeshindikana kuhifadhi PIN.");
    }
  };

  const confirmDelivery = async (itemId: string) => {
    if (confirmingItemId) return;
    const confirmed = window.confirm("Je, umepokea bidhaa hii? Uthibitisho utatumwa kwa SELBU na kuhakikiwa na mfumo.");
    if (!confirmed) return;
    if (!navigator.onLine) { await queueOfflineConfirmation(itemId); return; }
    const pin = window.prompt("Weka PIN yako ya uthibitisho yenye tarakimu sita.");
    if (!pin) return;
    if (!/^[0-9]{6}$/.test(pin)) {
      setActionError("PIN lazima iwe na tarakimu sita.");
      return;
    }

    setConfirmingItemId(itemId);
    setActionMessage("");
    setActionError("");
    try {
      const response = await fetch("/api/orders/delivery-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_delivery",
          orderItemId: itemId,
          pin,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const result = await response.json();
      if (!response.ok || result.serverVerified !== true || result.data?.success !== true) {
        throw new Error(result.error || "Uthibitisho haujathibitishwa na server.");
      }
      setActionMessage("SELBU imethibitisha kupokea bidhaa. Rekodi ya oda imesasishwa.");
      await loadOrder(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Hitilafu imetokea. Jaribu tena.");
    } finally {
      setConfirmingItemId(null);
    }
  };

  if (authLoading || (loading && user)) {
    return (
      <main className="min-h-screen grid place-items-center bg-[#fffaf4]">
        <p className="text-[#625d55]">
          Inapakia taarifa za oda...
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen grid place-items-center bg-[#fffaf4] p-6">
        <div className="space-y-4 text-center">
          <h1 className="text-2xl font-bold text-[#292622]">
            Ingia kwanza
          </h1>

          <p className="text-[#625d55]">
            Unahitaji kuingia ili kuona taarifa za oda.
          </p>

          <Link
            href="/login"
            className="inline-block rounded-xl bg-[#292622] px-6 py-3 font-semibold text-white"
          >
            Ingia kwenye akaunti
          </Link>
        </div>
      </main>
    );
  }

  if (error || !order) {
    return (
      <main className="min-h-screen bg-[#fffaf4] p-6">
        <div className="mx-auto max-w-4xl space-y-4">
          <Link
            href="/orders"
            className="text-sm font-medium text-[#a66a00]"
          >
            ← Rudi kwenye oda
          </Link>

          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
            {error || "Oda haijapatikana."}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          href="/orders"
          className="text-sm font-medium text-[#a66a00] hover:underline"
        >
          ← Rudi kwenye oda zangu
        </Link>

        {actionMessage && (
          <div
            role="status"
            className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          >
            {actionMessage}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {actionError}
          </div>
        )}

        {/* ORDER INFORMATION */}
        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm text-[#77716a]">
                Namba ya oda
              </p>

              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold">{order.order_number}</h1>
                <button type="button" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(order.order_number);
                    setOrderNumberCopied(true);
                  } catch {
                    setError("Imeshindikana kunakili Order ID. Tafadhali ichague na kuinakili mwenyewe.");
                  }
                }} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e9e1d4] px-2.5 py-1.5 text-xs font-bold text-[#665f55] hover:bg-[#fffaf4]" aria-label="Nakili Parent Order ID">
                  {orderNumberCopied ? <Check size={14} /> : <Copy size={14} />}
                  {orderNumberCopied ? "Imenakiliwa" : "Nakili Order ID"}
                </button>
              </div>
              <Link href="/account/support/request" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#292622] px-3 py-2 text-xs font-bold text-white hover:bg-[#403a32]">
                Pata msaada kuhusu oda hii
              </Link>

              <p className="mt-2 text-sm text-[#77716a]">
                Iliagizwa: {formatDate(order.created_at)}
              </p>
            </div>

            <span className="rounded-full bg-[#fff2d9] px-4 py-2 text-sm font-semibold text-[#875500]">
              Malipo: {paymentLabels[order.status] ?? order.status}
            </span>
          </div>

          {order.status === "pending" && order.payment_expires_at && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">
                Muda wa mwisho wa kulipia oda
              </p>
              {(() => {
                const remainingMs = new Date(order.payment_expires_at).getTime() - clockNow;
                if (remainingMs <= 0) {
                  return (
                    <p className="mt-1 text-sm text-amber-800">
                      Muda wa malipo umefika. Mfumo unakagua na kusasisha hali ya oda.
                    </p>
                  );
                }
                const totalSeconds = Math.floor(remainingMs / 1000);
                const minutes = Math.floor(totalSeconds / 60);
                const seconds = totalSeconds % 60;
                return (
                  <>
                    <p className="mt-1 text-2xl font-black tabular-nums text-amber-950">
                      {minutes}:{String(seconds).padStart(2, "0")}
                    </p>
                    <p className="mt-1 text-xs text-amber-800">
                      Muda huu ni wa kuonyesha tu. Database ndiyo inayoamua muda wa mwisho na hali halisi ya oda.
                    </p>
                  </>
                );
              })()}
            </div>
          )}

          <div className="mt-6 grid gap-5 border-t border-[#eee8df] pt-5 sm:grid-cols-2">
            <div>
              <p className="text-sm text-[#77716a]">
                Anwani ya delivery
              </p>

              <p className="mt-1 font-medium">
                {order.delivery_address || "Haijawekwa"}
              </p>
            </div>

            <div>
              <p className="text-sm text-[#77716a]">
                Namba ya simu
              </p>

              <p className="mt-1 font-medium">
                {order.delivery_phone || "Haijawekwa"}
              </p>
            </div>
          </div>
        </section>

        {offlineIntents.length > 0 && (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-4" aria-live="polite">
            <p className="font-bold text-amber-950">Uthibitisho unaosubiri kusawazishwa</p>
            <p className="mt-1 text-sm text-amber-900">{isOnline ? "Mtandao upo. Weka PIN ili server ihakiki maombi." : "Huna mtandao. Maombi yamehifadhiwa kwenye kifaa pekee."} Hayajahesabiwa kama bidhaa zilizopokelewa.</p>
            <ul className="mt-2 space-y-1 text-xs text-amber-900">
              {offlineIntents.map((intent) => <li key={intent.orderItemId}>{intent.orderItemId.slice(0, 8)}… — {intent.state} ({intent.attempts} majaribio)</li>)}
            </ul>
            <button type="button" disabled={!isOnline} onClick={() => void retryOfflineConfirmations()} className="mt-3 rounded-lg bg-[#292622] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Jaribu kusawazisha</button>
          </section>
        )}
        <section className="mb-5 flex flex-wrap items-center gap-3">
          <OrderReceiptLink orderId={order.id} />
        </section>
        <div className="mb-5">
          <OrderCancellationPanel orderId={order.id} orderStatus={order.status} />
        </div>

        {/* ITEMS AND TRACKING */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold">
            Bidhaa na ufuatiliaji
          </h2>

          {items.length === 0 && (
            <div className="rounded-xl border border-[#e9e1d4] bg-white p-5">
              Hakuna bidhaa zilizopatikana kwenye oda hii.
            </div>
          )}

          {items.map((item) => {
            const itemHistory = history.filter(
              (entry) => entry.order_item_id === item.id
            );

            const sellerSubtotal =
              Number(item.unit_price) * item.quantity;
            const commissionAmount = Number(item.commission_amount ?? 0);
            const customerItemTotal =
              item.gross_amount ?? sellerSubtotal + commissionAmount;

            return (
              <article
                key={item.id}
                className="space-y-5 rounded-2xl border border-[#e9e1d4] bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">
                      {item.product_name}
                    </h3>

                    <p className="mt-1 text-sm text-[#77716a]">
                      Idadi: {item.quantity}
                    </p>
                  </div>

                  <span className="h-fit rounded-full bg-[#fff2d9] px-3 py-2 text-sm font-semibold text-[#875500]">
                    {fulfillmentLabels[item.status] ?? item.status}
                  </span>
                </div>

                <div className="space-y-2 border-t border-[#eee8df] pt-4">
                  <div className="flex flex-wrap justify-between gap-3 text-sm">
                    <span className="text-[#77716a]">
                      Bei ya bidhaa
                    </span>
                    <span>{money(sellerSubtotal)}</span>
                  </div>

                  <div className="flex flex-wrap justify-between gap-3 text-sm">
                    <span className="text-[#77716a]">
                      Commission ya SELBU MARKET
                    </span>
                    <span>{money(commissionAmount)}</span>
                  </div>

                  <div className="flex flex-wrap justify-between gap-3 border-t border-[#eee8df] pt-3">
                    <span className="font-semibold">
                      Jumla inayolipwa
                    </span>
                    <span className="font-bold">
                      {money(Number(customerItemTotal))}
                    </span>
                  </div>
                </div>

                {/* DELIVERY INFORMATION */}
                <div className="space-y-2 rounded-xl bg-[#faf8f4] p-4">
                  <h4 className="font-semibold">
                    Taarifa za usafirishaji
                  </h4>

                  <p className="text-sm">
                    Kampuni: {item.delivery_provider || "Bado haijawekwa"}
                  </p>

                  <p className="text-sm">
                    Tracking Number: {item.tracking_number || "Bado haipo"}
                  </p>

                  {item.seller_approved_at && (
                    <p className="text-sm text-[#625d55]">
                      Seller aliidhinisha: {formatDate(item.seller_approved_at)}
                    </p>
                  )}

                  {item.shipped_at && (
                    <p className="text-sm text-[#625d55]">
                      Ilisafirishwa: {formatDate(item.shipped_at)}
                    </p>
                  )}

                  {item.delivered_at && (
                    <p className="text-sm text-[#625d55]">
                      Iliwasilishwa: {formatDate(item.delivered_at)}
                    </p>
                  )}
                </div>

                {order && ["paid", "processing", "shipped"].includes(order.status) && ["processing", "shipped"].includes(item.status) && (
                  <div className="rounded-xl border border-[#e9e1d4] bg-white p-4">
                    <h4 className="font-semibold text-[#292622]">Mahali pa kupokea bidhaa (GPS)</h4>
                    <p className="mt-1 text-xs leading-5 text-[#777168]">Ukishiriki GPS, seller wa bidhaa hii pekee ataweza kuona eneo kwa ajili ya delivery. SELBU haitafuatilia mwendo wako mfululizo.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => shareDeliveryLocation(item.id)} disabled={sharingLocationId === item.id} className="rounded-lg bg-[#e79508] px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                        {sharingLocationId === item.id ? "Inapata GPS..." : "Shiriki GPS"}
                      </button>
                      <button type="button" onClick={() => void stopDeliveryLocationSharing(item.id)} className="rounded-lg border border-[#e9e1d4] px-4 py-2 text-xs font-bold text-[#625d55]">
                        Simamisha kushiriki
                      </button>
                    </div>
                  </div>
                )}

                {/* BUYER DELIVERY CONFIRMATION */}
                {item.status === "shipped" && (
                  <div className="rounded-xl border border-[#f0d9a8] bg-[#fffaf0] p-4">
                    <h4 className="font-semibold">
                      Umepokea bidhaa yako?
                    </h4>
                    <button type="button" onClick={setDeliveryPin} className="mt-3 rounded-lg border border-[#d7b879] px-3 py-2 text-xs font-bold text-[#78500a] hover:bg-[#fff1d4]">
                      Weka au badilisha PIN ya uthibitisho
                    </button>

                    <p className="mt-2 text-sm text-[#625d55]">
                      Ikiwa bidhaa imekufikia na umeipokea,
                      thibitisha hapa.
                    </p>

                    <button
                      type="button"
                      onClick={() => confirmDelivery(item.id)}
                      disabled={confirmingItemId !== null}
                      className="mt-4 w-full rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#c77d00] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                      {confirmingItemId === item.id
                        ? "Inathibitisha..."
                        : "Thibitisha nimepokea bidhaa"}
                    </button>
                  </div>
                )}

                {item.status === "delivered" && (
                  <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                    <p className="text-sm font-semibold text-green-800">
                      ✓ Umethibitisha kupokea bidhaa hii.
                    </p>
                  </div>
                )}

                <OrderItemRefundPanel
                  orderItemId={item.id}
                  itemStatus={item.status}
                  orderStatus={order.status}
                  estimatedAmount={Number(customerItemTotal)}
                />

                {/* ITEM HISTORY */}
                <div className="border-t border-[#eee8df] pt-4">
                  <h4 className="mb-4 font-semibold">
                    Historia ya bidhaa
                  </h4>

                  {itemHistory.length === 0 ? (
                    <p className="text-sm text-[#77716a]">
                      Hakuna mabadiliko ya status yaliyorekodiwa bado.
                    </p>
                  ) : (
                    <ol className="space-y-4">
                      {itemHistory.map((entry) => (
                        <li
                          key={entry.id}
                          className="border-l-2 border-[#e79508] pl-4"
                        >
                          <p className="font-medium">
                            {fulfillmentLabels[entry.new_status] ??
                              entry.new_status}
                          </p>

                          <p className="text-xs text-[#77716a]">
                            {formatDate(entry.created_at)}
                          </p>

                          {entry.note && (
                            <p className="mt-1 text-sm text-[#625d55]">
                              {entry.note}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {/* ORDER TOTAL */}
        <section className="flex flex-wrap justify-between gap-3 rounded-2xl border border-[#e9e1d4] bg-white p-6 shadow-sm">
          <span className="font-semibold">
            Jumla ya oda
          </span>

          <span className="text-xl font-bold">
            {money(Number(order.total_amount))}
          </span>
        </section>
      </div>
    </main>
  );
}
