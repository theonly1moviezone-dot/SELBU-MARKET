
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  RefreshCw,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

type BuyerOrder = {
  id: string;
  order_number: string;
  status: string;
  total_amount: number;
  created_at: string;
};

type OverviewData = {
  orders: BuyerOrder[];
  totalOrders: number;
  pendingOrders: number;
  activeOrders: number;
  deliveredOrders: number;
};

const initialData: OverviewData = {
  orders: [],
  totalOrders: 0,
  pendingOrders: 0,
  activeOrders: 0,
  deliveredOrders: 0,
};

const statusLabels: Record<string, string> = {
  pending: "Inasubiri",
  paid: "Imelipiwa",
  processing: "Inaandaliwa",
  shipped: "Imesafirishwa",
  delivered: "Imewasilishwa",
  cancelled: "Imeghairiwa",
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
  return new Date(value).toLocaleDateString("sw-TZ", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function statusStyle(status: string) {
  if (status === "paid" || status === "delivered") {
    return "bg-green-50 text-green-700";
  }

  if (status === "shipped") {
    return "bg-blue-50 text-blue-700";
  }

  if (status === "processing") {
    return "bg-purple-50 text-purple-700";
  }

  if (status === "cancelled" || status === "refunded") {
    return "bg-red-50 text-red-700";
  }

  return "bg-amber-50 text-amber-700";
}

export default function AccountOverviewPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [data, setData] = useState<OverviewData>(initialData);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  const loadOverview = useCallback(async () => {
    if (!user) return;

    setBusy(true);
    setError("");

    const { data: rows, error: queryError } = await supabase
      .from("orders")
      .select("id, order_number, status, total_amount, created_at")
      .eq("buyer_id", user.id)
      .order("created_at", { ascending: false });

    if (queryError) {
      console.error("ACCOUNT OVERVIEW ERROR:", queryError);

      setError(
        "Imeshindikana kupata muhtasari wa oda zako. Tafadhali jaribu tena."
      );

      setBusy(false);
      return;
    }

    const orders = (rows ?? []) as BuyerOrder[];

    setData({
      orders: orders.slice(0, 5),
      totalOrders: orders.length,
      pendingOrders: orders.filter(
        (order) => order.status === "pending"
      ).length,
      activeOrders: orders.filter((order) =>
        ["paid", "processing", "shipped"].includes(order.status)
      ).length,
      deliveredOrders: orders.filter(
        (order) => order.status === "delivered"
      ).length,
    });

    setBusy(false);
  }, [user]);

  useEffect(() => {
    if (loading || !user) return;

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void loadOverview();
      }
    });

    return () => {
      active = false;
    };
  }, [loading, user, loadOverview]);

  if (loading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        <p className="text-sm font-semibold text-[#777168]">
          Inapakia muhtasari...
        </p>
      </main>
    );
  }

  const cards = [
    {
      label: "Oda Zote",
      value: data.totalOrders,
      note: "Oda ulizowahi kuweka",
      icon: ShoppingBag,
      style: "bg-[#fff3dc] text-[#d98b00]",
    },
    {
      label: "Zinasubiri",
      value: data.pendingOrders,
      note: "Zinahitaji hatua",
      icon: Clock3,
      style: "bg-amber-50 text-amber-600",
    },
    {
      label: "Zinaendelea",
      value: data.activeOrders,
      note: "Zinaandaliwa au kusafirishwa",
      icon: Truck,
      style: "bg-blue-50 text-blue-600",
    },
    {
      label: "Zimewasilishwa",
      value: data.deliveredOrders,
      note: "Oda zilizokamilika",
      icon: CheckCircle2,
      style: "bg-green-50 text-green-600",
    },
  ];

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <header className="border-b border-[#eee5d8] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link
            href="/account"
            className="text-lg font-black tracking-tight"
          >
            <span className="text-[#e79508]">SELBU</span> MARKET
          </Link>

          <Link
            href="/account"
            className="inline-flex items-center gap-2 rounded-xl border border-[#eee5d8] px-3 py-2 text-sm font-bold hover:bg-[#fff8eb]"
          >
            <ArrowLeft size={16} />
            Akaunti Yangu
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-7">
          <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
            ACCOUNT OVERVIEW
          </p>

          <h1 className="mt-2 text-2xl font-black sm:text-3xl">
            Muhtasari wa Akaunti
          </h1>

          <p className="mt-2 text-sm text-[#777168]">
            Karibu,{" "}
            {user.user_metadata?.full_name ||
              user.user_metadata?.name ||
              user.email}
            . Hapa unaweza kuona muhtasari wa oda zako.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <span>{error}</span>

            <button
              type="button"
              onClick={() => void loadOverview()}
              className="font-bold underline"
            >
              Jaribu tena
            </button>
          </div>
        )}

        <div className="mb-8 flex justify-end">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl border border-[#eee5d8] bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-60"
          >
            <RefreshCw
              size={16}
              className={busy ? "animate-spin" : ""}
            />
            Sasisha taarifa
          </button>
        </div>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((card) => {
            const Icon = card.icon;

            return (
              <article
                key={card.label}
                className="rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#777168]">
                      {card.label}
                    </p>

                    <p className="mt-3 text-3xl font-black tabular-nums">
                      {busy ? "—" : card.value}
                    </p>
                  </div>

                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl ${card.style}`}
                  >
                    <Icon size={24} />
                  </div>
                </div>

                <p className="mt-3 text-xs text-[#918a80]">
                  {card.note}
                </p>
              </article>
            );
          })}
        </section>

        <section className="mt-8 overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee5d8] p-5">
            <div>
              <h2 className="text-lg font-black">
                Oda za Hivi Karibuni
              </h2>

              <p className="mt-1 text-sm text-[#777168]">
                Oda zako tano za mwisho.
              </p>
            </div>

            <Link
              href="/orders"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#bd7900] hover:underline"
            >
              Oda Zangu
              <ArrowRight size={15} />
            </Link>
          </div>

          <div className="p-5">
            {busy ? (
              <p className="py-6 text-center text-sm text-[#777168]">
                Inapakia oda...
              </p>
            ) : data.orders.length === 0 ? (
              <div className="py-8 text-center">
                <ShoppingBag
                  size={30}
                  className="mx-auto text-[#c6bfb4]"
                />

                <p className="mt-3 font-bold">
                  Bado huna oda
                </p>

                <p className="mt-1 text-sm text-[#777168]">
                  Oda utakazoweka zitaonekana hapa.
                </p>

                <Link
                  href="/"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-4 py-2.5 text-sm font-bold text-white"
                >
                  Anza Kununua
                  <ArrowRight size={15} />
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[#f0ebe3]">
                {data.orders.map((order) => (
                  <article
                    key={order.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <Link
                        href={`/orders/${order.id}`}
                        className="font-black hover:text-[#d98b00]"
                      >
                        {order.order_number}
                      </Link>

                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[#918a80]">
                        <CalendarDays size={13} />
                        {formatDate(order.created_at)}
                      </p>

                      <p className="mt-2 font-bold">
                        {money(Number(order.total_amount))}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                      <span
                        className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyle(
                          order.status
                        )}`}
                      >
                        {statusLabels[order.status] ?? order.status}
                      </span>

                      <Link
                        href={`/orders/${order.id}`}
                        className="text-xs font-bold text-[#d98b00] hover:underline"
                      >
                        Maelezo ya oda
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
