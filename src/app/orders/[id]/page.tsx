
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
import { SELBU_FEATURES } from "@/lib/feature-flags";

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
  const [confirmingItemId, setConfirmingItemId] = useState<string | null>(null);
  const [pendingReceiptItemId, setPendingReceiptItemId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [clockNow, setClockNow] = useState(() => Date.now());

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

  const confirmDelivery = async (itemId: string) => {
    if (confirmingItemId) return;

    setConfirmingItemId(itemId);
    setActionMessage("");
    setActionError("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "buyer_confirm_order_item_delivery",
        {
          p_order_item_id: itemId,
        }
      );

      if (rpcError) {
        throw rpcError;
      }

      if (!data || data.success !== true) {
        throw new Error("Imeshindikana kuthibitisha kupokea bidhaa.");
      }

      setPendingReceiptItemId(null);
      setActionMessage("Umefanikiwa kuthibitisha kupokea bidhaa. Rekodi ya oda imesasishwa.");
      await loadOrder(false);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Hitilafu imetokea. Tafadhali jaribu tena.";

      setActionError(message);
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
      {pendingReceiptItemId && (() => {
        const selectedItem = items.find((item) => item.id === pendingReceiptItemId);
        if (!selectedItem) return null;
        const amount = Number(selectedItem.gross_amount ?? (Number(selectedItem.unit_price) * selectedItem.quantity + Number(selectedItem.commission_amount ?? 0)));
        return (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="presentation">
            <section role="dialog" aria-modal="true" aria-labelledby="receipt-confirm-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-700">
                <Check size={24} />
              </div>
              <h2 id="receipt-confirm-title" className="mt-4 text-center text-xl font-black text-[#292622]">Confirm Product Received</h2>
              <p className="mt-3 text-sm leading-6 text-[#625d55]">
                Natangaza kuwa nimepokea bidhaa hii na kuthibitisha kuwa iko katika hali nzuri. Tafadhali thibitisha tu ikiwa umeipokea kweli.
              </p>
              <div className="mt-4 rounded-xl bg-[#faf7f1] p-4 text-sm">
                <p className="font-bold">{selectedItem.product_name}</p>
                <div className="mt-2 flex justify-between gap-3"><span className="text-[#777168]">Idadi</span><strong>{selectedItem.quantity}</strong></div>
                <div className="mt-1 flex justify-between gap-3"><span className="text-[#777168]">Jumla ya bidhaa</span><strong>{money(amount)}</strong></div>
              </div>
              <p className="mt-3 text-xs leading-5 text-[#777168]">
                Uthibitisho huu utarekodi kupokea bidhaa. Hauahidi wala kuanzisha uhamisho wa fedha kwa seller; release ya fedha itafanyika tu kupitia mfumo wa malipo uliothibitishwa na SELBU.
              </p>
              {actionError && <p role="alert" className="mt-3 text-sm text-red-700">{actionError}</p>}
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button type="button" disabled={confirmingItemId !== null} onClick={() => { setPendingReceiptItemId(null); setActionError(""); }} className="rounded-xl border border-[#e9e1d4] px-4 py-3 text-sm font-bold text-[#514b43] disabled:opacity-60">GO BACK</button>
                <button type="button" disabled={confirmingItemId !== null} onClick={() => void confirmDelivery(selectedItem.id)} className="rounded-xl bg-[#e79508] px-4 py-3 text-sm font-black text-white disabled:opacity-60">{confirmingItemId === selectedItem.id ? "INATHIBITISHA..." : "CONFIRM RECEIPT"}</button>
              </div>
            </section>
          </div>
        );
      })()}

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
                    {SELBU_FEATURES.orderChat && <Link href={`/orders/chat/${item.id}`} className="mt-3 inline-flex items-center rounded-lg border border-[#e9d1aa] px-3 py-2 text-xs font-bold text-[#875500] hover:bg-[#fff8eb]">
                      Ongea na seller kuhusu bidhaa hii
                    </Link>}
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

                {/* BUYER DELIVERY CONFIRMATION */}
                {item.status === "shipped" && (
                  <div className="rounded-xl border border-[#f0d9a8] bg-[#fffaf0] p-4">
                    <h4 className="font-semibold">
                      Umepokea bidhaa yako?
                    </h4>

                    <p className="mt-2 text-sm text-[#625d55]">
                      Ikiwa bidhaa imekufikia na umeipokea,
                      thibitisha hapa.
                    </p>

                    <button
                      type="button"
                      onClick={() => setPendingReceiptItemId(item.id)}
                      disabled={confirmingItemId !== null}
                      className="mt-4 w-full rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#c77d00] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                      {confirmingItemId === item.id
                        ? "Inathibitisha..."
                        : "I HAVE RECEIVED"}
                    </button>
                  </div>
                )}

                {item.status === "delivered" && (
                  <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                    <p className="text-sm font-semibold text-green-800">
                      ✓ Umehakikisha kupokea bidhaa hii.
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
