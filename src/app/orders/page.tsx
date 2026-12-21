"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  RefreshCw,
  ShoppingBag,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/shared/AuthProvider";

type Order = {
  id: string;
  order_number: string;
  status: string;
  total_amount: number;
  created_at: string;
};

const statusLabels: Record<string, string> = {
  pending: "Inasubiri malipo",
  paid: "Imelipiwa",
  processing: "Inaandaliwa",
  shipped: "Imesafirishwa",
  delivered: "Imewasilishwa",
  cancelled: "Imeghairiwa",
  expired: "Muda wa malipo umeisha",
  refunded: "Imerejeshwa",
};

function money(amount: number) {
  return new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("sw-TZ", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function statusStyle(status: string) {
  switch (status) {
    case "paid":
    case "delivered":
      return "bg-green-50 text-green-700";

    case "shipped":
      return "bg-blue-50 text-blue-700";

    case "cancelled":
    case "expired":
    case "refunded":
      return "bg-red-50 text-red-700";

    case "processing":
      return "bg-purple-50 text-purple-700";

    default:
      return "bg-amber-50 text-amber-700";
  }
}

export default function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.replace("/login");
      return;
    }

    let active = true;

    async function loadOrders() {
      setLoading(true);
      setError("");

      const { data, error: queryError } = await supabase
        .from("orders")
        .select("id, order_number, status, total_amount, created_at")
        .eq("buyer_id", user!.id)
        .order("created_at", { ascending: false });

      if (!active) return;

      if (queryError) {
        console.error("BUYER ORDERS ERROR:", queryError);
        setError("Imeshindikana kupata oda zako. Tafadhali jaribu tena.");
        setOrders([]);
      } else {
        setOrders((data ?? []) as Order[]);
      }

      setLoading(false);
    }

    loadOrders();

    return () => {
      active = false;
    };
  }, [user, authLoading, router]);

  if (authLoading || (loading && user)) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        <div className="text-center">
          <RefreshCw className="mx-auto animate-spin text-[#e79508]" size={28} />
          <p className="mt-3 text-sm text-[#777168]">
            Inapakia oda zako...
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4] p-6">
        <div className="text-center">
          <h1 className="text-xl font-black">Ingia kwanza</h1>
          <p className="mt-2 text-sm text-[#777168]">
            Ingia ili kuona oda zako.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-block rounded-xl bg-[#e79508] px-6 py-3 text-sm font-bold text-white"
          >
            Ingia
          </Link>
        </div>
      </main>
    );
  }

  const filteredOrders = orders.filter((order) => {
    if (filter === "all") return true;
    if (filter === "pending") return order.status === "pending";
    if (filter === "processing") return ["paid", "processing"].includes(order.status);
    if (filter === "shipped") return order.status === "shipped";
    if (filter === "delivered") return order.status === "delivered";
    if (filter === "cancelled") return ["cancelled", "expired", "refunded"].includes(order.status);
    return true;
  });

  const filters = [
    { id: "all", label: "Oda Zote" },
    { id: "pending", label: "Zinasubiri" },
    { id: "processing", label: "Zinaandaliwa" },
    { id: "shipped", label: "Zimesafirishwa" },
    { id: "delivered", label: "Zimewasilishwa" },
    { id: "cancelled", label: "Zimeghairiwa / muda umeisha" },
  ];

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#a66a00] hover:underline"
        >
          <ArrowLeft size={16} />
          Rudi kwenye akaunti
        </Link>

        <header className="mt-6 rounded-3xl bg-[#292622] p-6 text-white sm:p-8">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f5b942] text-[#292622]">
              <ClipboardList size={29} />
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#f5b942]">
                BUYER CENTER
              </p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">
                Maagizo Yangu
              </h1>
              <p className="mt-1 text-sm text-white/70">
                Oda zote ulizowahi kuweka kwenye SELBU MARKET.
              </p>
            </div>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {!error && orders.length === 0 ? (
          <section className="mt-6 rounded-2xl border border-[#eee5d8] bg-white px-6 py-12 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#fff3dc] text-[#e79508]">
              <ShoppingBag size={32} />
            </div>

            <h2 className="mt-5 text-xl font-black">
              Bado huna oda
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm text-[#777168]">
              Oda utakazoweka zitaonekana hapa. Tembelea duka
              uchague bidhaa unazohitaji.
            </p>

            <Link
              href="/"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-6 py-3 text-sm font-bold text-white hover:bg-[#cf8100]"
            >
              Anza kununua
              <ArrowRight size={17} />
            </Link>
          </section>
        ) : (
          <section className="mt-6 space-y-4">
            <div className="flex flex-wrap gap-2">
              {filters.map((item) => (
                <button key={item.id} type="button" onClick={() => setFilter(item.id)} className={`rounded-full border px-4 py-2 text-xs font-bold transition ${filter === item.id ? "border-[#292622] bg-[#292622] text-white" : "border-[#eee5d8] bg-white text-[#777168] hover:border-[#e79508]"}`}>
                  {item.label} {item.id === "all" ? `(${orders.length})` : `(${orders.filter((order) => item.id === "pending" ? order.status === "pending" : item.id === "processing" ? ["paid", "processing"].includes(order.status) : item.id === "shipped" ? order.status === "shipped" : item.id === "delivered" ? order.status === "delivered" : ["cancelled", "expired", "refunded"].includes(order.status)).length})`}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">
                Oda zako ({filteredOrders.length})
              </h2>
            </div>

            {filteredOrders.length === 0 ? <div className="rounded-2xl border border-[#eee5d8] bg-white p-8 text-center text-sm text-[#777168]">Hakuna oda katika kundi hili.</div> : filteredOrders.map((order) => (
              <article
                key={order.id}
                className="rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm transition hover:border-[#e79508] sm:p-6"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#999187]">
                      Namba ya oda
                    </p>

                    <h3 className="mt-1 text-lg font-black">
                      {order.order_number}
                    </h3>

                    <p className="mt-2 text-sm text-[#777168]">
                      Tarehe: {formatDate(order.created_at)}
                    </p>
                  </div>

                  <div className="sm:text-right">
                    <span
                      className={`inline-flex rounded-full px-3 py-2 text-xs font-bold ${statusStyle(order.status)}`}
                    >
                      {statusLabels[order.status] ?? order.status}
                    </span>

                    <p className="mt-3 text-lg font-black">
                      {money(Number(order.total_amount))}
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[#eee5d8] pt-4">
                  {["paid", "processing", "shipped", "delivered"].includes(order.status) && (
                    <Link
                      href={`/orders/${order.id}#order-cancellation`}
                      className="inline-flex items-center justify-center rounded-xl border border-[#e4c28d] px-4 py-3 text-sm font-bold text-[#855500] transition hover:bg-[#fff8eb]"
                    >
                      CANCEL ORDER
                    </Link>
                  )}
                  <Link
                    href={`/orders/${order.id}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#292622] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#454039]"
                  >
                    Tazama maelezo ya oda
                    <ArrowRight size={16} />
                  </Link>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}