
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type OrderItem = {
  id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  seller_amount: number;
  created_at: string;
  order: {
    order_number: string;
    status: string;
    created_at: string;
  } | null;
};

export default function SellerOrdersPage() {
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    async function loadOrders() {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        setError("Tafadhali ingia kwenye akaunti yako ya seller.");
        setLoading(false);
        return;
      }

      const { data, error: fetchError } = await supabase
        .from("order_items")
        .select(`
          id,
          order_id,
          product_name,
          quantity,
          seller_amount,
          created_at,
          order:orders (
            order_number,
            status,
            created_at
          )
        `)
        .eq("seller_id", authData.user.id)
        .order("created_at", { ascending: false });

      if (fetchError) {
        setError(fetchError.message);
      } else {
        setItems((data || []) as unknown as OrderItem[]);
      }

      setLoading(false);
    }

    loadOrders();
  }, []);

  const filteredItems = items.filter((item) => {
    if (filter === "all") return true;
    return item.order?.status === filter;
  });

  const totalSales = items.reduce(
    (sum, item) => sum + Number(item.seller_amount),
    0
  );

  const totalQuantity = items.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const statusLabel: Record<string, string> = {
    pending: "Inasubiri malipo",
    paid: "Imelipwa",
    processing: "Inaandaliwa",
    shipped: "Imetumwa",
    delivered: "Imekamilika",
    cancelled: "Imefutwa",
    refunded: "Imerejeshwa",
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

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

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
              {loading ? "..." : items.length}
            </h2>
          </div>

          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#625f58]">Thamani ya mauzo yako</p>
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
              <table className="w-full min-w-[650px] text-left">
                <thead>
                  <tr className="border-b border-[#e9e1d4] text-sm text-[#625f58]">
                    <th className="px-3 py-4">Oda</th>
                    <th className="px-3 py-4">Bidhaa</th>
                    <th className="px-3 py-4">Idadi</th>
                    <th className="px-3 py-4">Malipo yako</th>
                    <th className="px-3 py-4">Hali</th>
                    <th className="px-3 py-4">Tarehe</th>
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
                          {statusLabel[item.order?.status || ""] || "Haijulikani"}
                        </span>
                      </td>

                      <td className="px-3 py-4 text-[#625f58]">
                        {new Date(item.created_at).toLocaleDateString("sw-TZ")}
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
