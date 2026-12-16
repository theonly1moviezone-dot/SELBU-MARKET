
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { fetchSellerOrderItems, isSellerSaleItem, type SellerOrderItem } from "@/lib/seller-dashboard";
import SellerCancellationRequests from "@/components/seller/SellerCancellationRequests";
import SellerItemRefundRequests from "@/components/seller/SellerItemRefundRequests";
import DeliveryAssignmentControl from "@/components/seller/DeliveryAssignmentControl";

type DeliveryDetails = { delivery_address: string | null; delivery_phone: string | null; access_logged_at: string; location: { latitude: number; longitude: number; accuracy_m: number | null; updated_at: string; sharing_stopped: boolean; stale: boolean } | null };

export default function SellerOrdersPage() {
  const [items, setItems] = useState<SellerOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [trackingNumbers, setTrackingNumbers] = useState<Record<string, string>>({});
  const [deliveryProviders, setDeliveryProviders] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [deliveryDetails, setDeliveryDetails] = useState<Record<string, DeliveryDetails>>({});
  const [loadingDeliveryId, setLoadingDeliveryId] = useState<string | null>(null);

  useEffect(() => {
    async function loadOrders() {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        setError("Tafadhali ingia kwenye akaunti yako ya seller.");
        setLoading(false);
        return;
      }

      try {
        const rows = await fetchSellerOrderItems();
        setItems(rows);
      } catch (fetchError) {
        setError(fetchError instanceof Error ? fetchError.message : "Imeshindikana kupata oda.");
      }

      setLoading(false);
    }

    loadOrders();
  }, []);

  const statusForItem = (item: SellerOrderItem) => {
    if (item.order?.status === "expired") return "expired";
    if (item.order?.status === "pending") return "pending";
    if (["paid", "processing", "shipped"].includes(item.order?.status ?? "") && item.status === "pending") return "paid";
    return (item.status || item.order?.status || "unknown").toLowerCase();
  };
  const filteredItems = items.filter((item) => filter === "all" || statusForItem(item) === filter);
  const paidItems = items.filter(isSellerSaleItem);
  const totalSales = paidItems.reduce((sum, item) => sum + Number(item.seller_amount), 0);
  const totalQuantity = paidItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalOrders = new Set(items.map(item => item.order_id)).size;

  async function updateOrderItem(item: SellerOrderItem, newStatus: "processing" | "shipped") {
    setUpdatingId(item.id);
    setActionError("");
    setActionMessage("");
    try {
      const trackingNumber = trackingNumbers[item.id]?.trim() ?? "";
      const deliveryProvider = deliveryProviders[item.id]?.trim() ?? "";
      if (newStatus === "shipped" && (!trackingNumber || !deliveryProvider)) {
        throw new Error("Weka namba ya ufuatiliaji na jina la mtoa huduma kabla ya kusafirisha.");
      }
      const { error: updateError } = await supabase.rpc("seller_update_order_item_status", {
        p_order_item_id: item.id,
        p_new_status: newStatus,
        p_tracking_number: newStatus === "shipped" ? trackingNumber : null,
        p_delivery_provider: newStatus === "shipped" ? deliveryProvider : null,
        p_note: null,
      });
      if (updateError) throw updateError;
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw authError ?? new Error("Session imeisha. Ingia tena.");
      const refreshed = await fetchSellerOrderItems();
      setItems(refreshed);
      setActionMessage(newStatus === "processing" ? "Umeidhinisha oda iliyolipiwa. Bidhaa yako imeingia hatua ya maandalizi." : "Oda imewekwa kuwa imesafirishwa.");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Imeshindikana kusasisha oda.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function revealDeliveryDetails(item: SellerOrderItem) {
    setLoadingDeliveryId(item.id);
    setActionError("");
    setActionMessage("");
    try {
      const { data, error: detailsError } = await supabase.rpc(
        "seller_get_order_fulfillment_details",
        { p_order_item_id: item.id }
      );
      if (detailsError) throw detailsError;
      const details = Array.isArray(data) ? data[0] : data;
      if (!details) throw new Error("Taarifa za delivery hazijapatikana.");
      const { data: locationResult } = await supabase.rpc("seller_get_delivery_live_location_v1", { p_order_item_id: item.id });
      const gps = locationResult?.available === true ? locationResult.location : null;
      setDeliveryDetails((current) => ({
        ...current,
        [item.id]: { ...(details as DeliveryDetails), location: gps },
      }));
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Imeshindikana kupata taarifa za delivery.");
    } finally {
      setLoadingDeliveryId(null);
    }
  }

  const statusLabel: Record<string, string> = {
    pending: "Inasubiri malipo",
    paid: "Imelipwa",
    processing: "Inaandaliwa",
    shipped: "Imetumwa",
    delivered: "Imekamilika",
    cancelled: "Imefutwa",
    refunded: "Imerejeshwa",
    expired: "Muda wa malipo umeisha",
  };

  const money = (amount: number) =>
    new Intl.NumberFormat("en-TZ", {
      style: "currency",
      currency: "TZS",
      maximumFractionDigits: 0,
    }).format(amount);

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 md:p-8">
      <div className="mx-auto max-w-7xl">

        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#e79508]">
              SELLER CENTER
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#292622]">
              Orders
            </h1>
            <p className="mt-2 text-sm text-[#625f58]">
              Simamia oda za bidhaa zako hapa.
            </p>
          </div>

          <Link
            href="/seller"
            className="rounded-xl border border-[#e9e1d4] bg-white px-5 py-3 text-sm font-semibold text-[#292622] hover:bg-[#f8ecdf]"
          >
            ← Dashboard
          </Link>
        </div>

        <SellerCancellationRequests />
        <SellerItemRefundRequests />

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}
        {actionError && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{actionError}</div>}
        {actionMessage && <div role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{actionMessage}</div>}

        <div className="mb-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#625f58]">Jumla ya bidhaa zilizoagizwa</p>
            <h2 className="mt-3 text-2xl font-bold text-[#292622]">
              {loading ? "..." : totalQuantity}
            </h2>
          </div>

          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#625f58]">Oda za bidhaa zako</p>
            <h2 className="mt-3 text-2xl font-bold text-[#292622]">
              {loading ? "..." : totalOrders}
            </h2>
          </div>

          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#625f58]">Thamani ya oda zilizolipiwa</p>
            <h2 className="mt-3 text-xl font-bold text-[#e79508]">
              {loading ? "..." : money(totalSales)}
            </h2>
          </div>
        </div>

        <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5 md:p-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-xl font-bold text-[#292622]">
              Oda Zako
            </h2>

            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm outline-none"
            >
              <option value="all">Oda zote</option>
              <option value="pending">Zinasubiri malipo</option>
              <option value="paid">Zilizolipwa</option>
              <option value="processing">Zinaandaliwa</option>
              <option value="shipped">Zilizotumwa</option>
              <option value="delivered">Zilizokamilika</option>
              <option value="cancelled">Zilizofutwa</option>
              <option value="expired">Muda umeisha</option>
            </select>
          </div>

          {loading ? (
            <div className="py-12 text-center text-[#625f58]">
              Inapakia oda...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl bg-[#fffaf4] py-14 text-center">
              <div className="mb-3 text-4xl">📦</div>
              <h3 className="font-bold text-[#292622]">
                Hakuna oda bado
              </h3>
              <p className="mt-2 text-sm text-[#625f58]">
                Oda mpya za bidhaa zako zitaonekana hapa.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left">
                <thead>
                  <tr className="border-b border-[#e9e1d4] text-sm text-[#625f58]">
                    <th className="px-3 py-4">Oda</th>
                    <th className="px-3 py-4">Bidhaa</th>
                    <th className="px-3 py-4">Idadi</th>
                    <th className="px-3 py-4">Malipo yako</th>
                    <th className="px-3 py-4">Hali</th>
                    <th className="px-3 py-4">Tarehe</th>
                    <th className="px-3 py-4">Kitendo</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredItems.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-[#f1ebe2] text-sm"
                    >
                      <td className="px-3 py-4 font-semibold text-[#292622]">
                        {item.order?.order_number || "—"}
                      </td>

                      <td className="px-3 py-4 text-[#292622]">
                        {item.product_name}
                      </td>

                      <td className="px-3 py-4">
                        {item.quantity}
                      </td>

                      <td className="px-3 py-4 font-semibold text-[#e79508]">
                        {money(Number(item.seller_amount))}
                      </td>

                      <td className="px-3 py-4">
                        <span className="rounded-full bg-[#f8ecdf] px-3 py-1 text-xs font-semibold text-[#8b5b13]">
                          {statusLabel[statusForItem(item)] || "Haijulikani"}
                        </span>
                      </td>

                      <td className="px-3 py-4 text-[#625f58]">
                        {new Date(item.created_at).toLocaleDateString("sw-TZ")}
                      </td>
                      <td className="min-w-[260px] px-3 py-4">
                        <DeliveryAssignmentControl orderItemId={item.id} orderStatus={item.order?.status ?? ""} itemStatus={item.status ?? ""} />
                        {["paid", "processing", "shipped"].includes(item.order?.status ?? "") && ["pending", "processing", "shipped"].includes(item.status ?? "") && (
                          <div className="mb-3 rounded-lg bg-[#fff7e9] p-3">
                            {deliveryDetails[item.id] ? (
                              <div className="space-y-2 text-xs text-[#51463a]">
                                <p><strong>Anwani ya delivery:</strong><br />{deliveryDetails[item.id].delivery_address || "Haijawekwa"}</p>
                                <p><strong>Simu ya delivery:</strong><br />{deliveryDetails[item.id].delivery_phone || "Haijawekwa"}</p>
                                {deliveryDetails[item.id].location ? (
                                  <div className="rounded-lg border border-[#ead9b8] bg-white p-3">
                                    <p className="font-bold">GPS ya mnunuzi</p>
                                    <p className="mt-1 break-all">{deliveryDetails[item.id].location.latitude.toFixed(6)}, {deliveryDetails[item.id].location.longitude.toFixed(6)}</p>
                                    <p className="mt-1">{deliveryDetails[item.id].location.sharing_stopped ? "Mnunuzi amesimamisha kushiriki eneo." : deliveryDetails[item.id].location.stale ? "Eneo hili halijasasishwa kwa zaidi ya dakika 5." : "Eneo limeshirikiwa hivi karibuni."}</p>
                                    {deliveryDetails[item.id].location.accuracy_m !== null && <p>Usahihi wa GPS: takriban {Math.round(deliveryDetails[item.id].location.accuracy_m)}m</p>}
                                    <p>Mara ya mwisho: {new Date(deliveryDetails[item.id].location.updated_at).toLocaleString("sw-TZ")}</p>
                                    <a className="mt-2 inline-flex font-bold text-[#9a6500] underline" href={`https://www.google.com/maps?q=${deliveryDetails[item.id].location.latitude},${deliveryDetails[item.id].location.longitude}`} target="_blank" rel="noreferrer">Fungua eneo kwenye ramani</a>
                                  </div>
                                ) : <p className="text-xs text-[#8a8175]">GPS haijashirikiwa kwa oda hii. Anwani ya maandishi imeonyeshwa hapo juu.</p>}
                                <p className="text-[10px] text-[#8a8175]">Ufikiaji huu umerekodiwa kwa usalama.</p>
                              </div>
                            ) : (
                              <button type="button" disabled={loadingDeliveryId === item.id} onClick={() => void revealDeliveryDetails(item)} className="rounded-lg border border-[#e9d1aa] bg-white px-3 py-2 text-xs font-bold text-[#875500] disabled:opacity-50">
                                {loadingDeliveryId === item.id ? "Inapakia taarifa..." : "Location"}
                              </button>
                            )}
                            <p className="mt-2 text-[10px] leading-4 text-[#8a8175]">Taarifa binafsi hufunguliwa kwa oda iliyolipiwa pekee; usizitumie nje ya utekelezaji wa oda.</p>
                          </div>
                        )}
                        {!["paid", "processing", "shipped"].includes(item.order?.status ?? "") ? (
                          <span className="text-xs text-[#8a8175]">{item.order?.status === "pending" ? "Subiri uthibitisho wa malipo" : "Hakuna hatua inayopatikana"}</span>
                        ) : item.status === "pending" ? (
                          <button type="button" disabled={updatingId === item.id} onClick={() => void updateOrderItem(item, "processing")} className="rounded-lg bg-[#e79508] px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{updatingId === item.id ? "Inasasisha..." : "Idhinisha oda iliyolipiwa"}</button>
                        ) : item.status === "processing" ? (
                          <div className="space-y-2">
                            <input value={trackingNumbers[item.id] ?? ""} onChange={event => setTrackingNumbers(current => ({...current, [item.id]: event.target.value}))} placeholder="Tracking number" className="w-full rounded-lg border border-[#e9e1d4] px-2 py-2 text-xs" />
                            <input value={deliveryProviders[item.id] ?? ""} onChange={event => setDeliveryProviders(current => ({...current, [item.id]: event.target.value}))} placeholder="Delivery provider" className="w-full rounded-lg border border-[#e9e1d4] px-2 py-2 text-xs" />
                            <button type="button" disabled={updatingId === item.id} onClick={() => void updateOrderItem(item, "shipped")} className="rounded-lg bg-[#292622] px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{updatingId === item.id ? "Inasasisha..." : "Thibitisha imesafirishwa"}</button>
                          </div>
                        ) : item.status === "shipped" ? <span className="text-xs text-blue-700">Inasubiri mnunuzi athibitishe kupokea</span> : item.status === "delivered" ? <span className="text-xs text-emerald-700">Imepokelewa</span> : <span className="text-xs text-[#8a8175]">Hakuna hatua zaidi</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </main>
  );
}
