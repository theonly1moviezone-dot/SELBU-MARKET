
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UserRound,
  ShoppingBag,
  Store,
  ArrowRight,
  LogOut,
  Clock3,
  CheckCircle2,
  XCircle,
  ShoppingCart,
  ClipboardList,
  Heart,
  RefreshCw,
  Package,
  Truck,
  Bell,
  LayoutDashboard,
  ExternalLink,
  Sparkles,
  CalendarDays,
  CreditCard,
  MapPin,
  CircleHelp,
  ShieldCheck,
} from "lucide-react";

import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

type SellerApplication = {
  business_name: string;
  status: "pending" | "approved" | "rejected";
};

type BuyerOrder = {
  id: string;
  order_number: string;
  status: string;
  total_amount: number;
  created_at: string;
};

type BuyerNotification = {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
};

type DashboardData = {
  orders: BuyerOrder[];
  totalOrders: number;
  pendingOrders: number;
  activeOrders: number;
  deliveredOrders: number;
  wishlistCount: number;
  unreadNotifications: number;
  notifications: BuyerNotification[];
};

const initialDashboard: DashboardData = {
  orders: [],
  totalOrders: 0,
  pendingOrders: 0,
  activeOrders: 0,
  deliveredOrders: 0,
  wishlistCount: 0,
  unreadNotifications: 0,
  notifications: [],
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

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("sw-TZ", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function orderStatusStyle(status: string) {
  switch (status) {
    case "paid":
    case "delivered":
      return "bg-green-50 text-green-700";

    case "shipped":
      return "bg-blue-50 text-blue-700";

    case "processing":
      return "bg-purple-50 text-purple-700";

    case "cancelled":
    case "refunded":
      return "bg-red-50 text-red-700";

    default:
      return "bg-amber-50 text-amber-700";
  }
}

export default function AccountClient() {
  const { user, loading, signOut } = useAuth();
  const router = useRouter();

  const [application, setApplication] =
    useState<SellerApplication | null>(null);

  const [applicationLoading, setApplicationLoading] = useState(true);
  const [dashboard, setDashboard] =
    useState<DashboardData>(initialDashboard);

  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const [dashboardError, setDashboardError] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  const loadDashboard = useCallback(async () => {
    if (!user) return;

    setDashboardLoading(true);
    setDashboardError("");

    try {
      const [
        ordersResult,
        wishlistResult,
        notificationsResult,
        unreadResult,
      ] = await Promise.all([
        supabase
          .from("orders")
          .select("id, order_number, status, total_amount, created_at")
          .eq("buyer_id", user.id)
          .order("created_at", { ascending: false }),

        supabase
          .from("buyer_wishlist")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id),

        supabase
          .from("notifications")
          .select("id, title, message, type, is_read, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(5),

        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_read", false),
      ]);

      if (ordersResult.error) {
        throw ordersResult.error;
      }

      if (wishlistResult.error) {
        console.error("WISHLIST COUNT ERROR:", wishlistResult.error);
      }

      if (notificationsResult.error) {
        console.error(
          "NOTIFICATIONS ERROR:",
          notificationsResult.error
        );
      }

      if (unreadResult.error) {
        console.error("UNREAD COUNT ERROR:", unreadResult.error);
      }

      const orders = (ordersResult.data ?? []) as BuyerOrder[];

      const pendingOrders = orders.filter(
        (order) => order.status === "pending"
      ).length;

      const activeOrders = orders.filter((order) =>
        ["paid", "processing", "shipped"].includes(order.status)
      ).length;

      const deliveredOrders = orders.filter(
        (order) => order.status === "delivered"
      ).length;

      setDashboard({
        orders: orders.slice(0, 5),
        totalOrders: orders.length,
        pendingOrders,
        activeOrders,
        deliveredOrders,
        wishlistCount: wishlistResult.error
          ? 0
          : wishlistResult.count ?? 0,
        unreadNotifications: unreadResult.error
          ? 0
          : unreadResult.count ?? 0,
        notifications: notificationsResult.error
          ? []
          : ((notificationsResult.data ?? []) as BuyerNotification[]),
      });
    } catch (err) {
      console.error("BUYER DASHBOARD ERROR:", err);
      setDashboardError(
        "Imeshindikana kupata baadhi ya taarifa za dashboard. Tafadhali jaribu tena."
      );
    } finally {
      setDashboardLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;

    async function loadSellerApplication() {
      if (!user) {
        setApplication(null);
        setApplicationLoading(false);
        return;
      }

      setApplicationLoading(true);

      const { data, error: queryError } = await supabase
        .from("seller_applications")
        .select("business_name, status")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!active) return;

      if (queryError) {
        console.error("SELLER APPLICATION ERROR:", queryError);
        setError(
          "Imeshindikana kupata taarifa za ombi lako la kuwa muuzaji."
        );
      } else {
        setApplication(data as SellerApplication | null);
      }

      setApplicationLoading(false);
    }

    if (!loading) {
      loadSellerApplication();
    }

    return () => {
      active = false;
    };
  }, [user, loading]);

  useEffect(() => {
    if (!loading && user) {
      loadDashboard();
    }
  }, [loading, user, loadDashboard]);

  async function handleLogout() {
    setError("");
    setLoggingOut(true);

    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } catch (logoutError) {
      console.error("LOGOUT ERROR:", logoutError);
      setError("Imeshindikana kutoka kwenye akaunti. Jaribu tena.");
      setLoggingOut(false);
    }
  }

  if (loading || applicationLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        <div className="text-center">
          <RefreshCw
            className="mx-auto animate-spin text-[#e79508]"
            size={28}
          />
          <p className="mt-3 text-sm font-semibold text-[#777168]">
            Inapakia dashboard...
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4] p-6">
        <div className="text-center">
          <h1 className="text-2xl font-black text-[#292622]">
            Ingia kwanza
          </h1>
          <p className="mt-2 text-sm text-[#777168]">
            Ingia kwenye akaunti yako ili kuendelea.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex rounded-xl bg-[#e79508] px-6 py-3 text-sm font-bold text-white"
          >
            Ingia kwenye akaunti
          </Link>
        </div>
      </main>
    );
  }

  const fullName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    "Mnunuzi wa SELBU MARKET";

  const firstName = String(fullName).trim().split(" ")[0];

  const isApprovedSeller = application?.status === "approved";

  const statCards = [
    {
      title: "Oda Zote",
      value: dashboard.totalOrders,
      description: "Oda ulizowahi kuweka",
      icon: ShoppingBag,
      color: "bg-[#fff3dc] text-[#d98b00]",
    },
    {
      title: "Zinasubiri",
      value: dashboard.pendingOrders,
      description: "Oda zinazohitaji hatua",
      icon: Clock3,
      color: "bg-amber-50 text-amber-600",
    },
    {
      title: "Zinaendelea",
      value: dashboard.activeOrders,
      description: "Oda zinazoandaliwa au kusafirishwa",
      icon: Truck,
      color: "bg-blue-50 text-blue-600",
    },
    {
      title: "Zimewasilishwa",
      value: dashboard.deliveredOrders,
      description: "Oda zilizokamilika",
      icon: CheckCircle2,
      color: "bg-green-50 text-green-600",
    },
  ];

  const quickActions = [
    {
      title: "Endelea Kununua",
      description: "Gundua bidhaa mbalimbali dukani.",
      href: "/",
      icon: ShoppingBag,
      action: "Fungua duka",
    },
    {
      title: "Kikapu Changu",
      description: "Angalia bidhaa ulizoweka kwenye kikapu.",
      href: "/cart",
      icon: ShoppingCart,
      action: "Fungua kikapu",
    },
    {
      title: "Maagizo Yangu",
      description: "Angalia oda na maendeleo ya delivery.",
      href: "/orders",
      icon: ClipboardList,
      action: "Angalia oda",
    },
    {
      title: "Wishlist Yangu",
      description: "Bidhaa ulizohifadhi kwa ajili ya baadaye.",
      href: "/account/wishlist",
      icon: Heart,
      action: "Fungua wishlist",
    },
  ];

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      {/* TOP NAVIGATION */}
      <header className="sticky top-0 z-30 border-b border-[#eee5d8] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="SELBU MARKET home">
            <span className="text-xl font-black tracking-tight">
              <span className="text-[#e79508]">SELBU</span>{" "}
              <span className="text-[#292622]">MARKET</span>
            </span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/orders"
              className="hidden rounded-xl px-3 py-2 text-sm font-bold text-[#777168] hover:bg-[#fff8eb] sm:block"
            >
              Oda Zangu
            </Link>

            <Link
              href="/cart"
              className="flex items-center gap-2 rounded-xl border border-[#eee5d8] px-3 py-2 text-sm font-bold hover:bg-[#fff8eb]"
            >
              <ShoppingCart size={18} />
              <span className="hidden sm:inline">Kikapu</span>
            </Link>

            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]">
              <UserRound size={21} />
            </div>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9 lg:px-8">
        {/* WELCOME HEADER */}
        <section className="mb-7 overflow-hidden rounded-3xl bg-[#292622] p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#f5b942]">
                <Sparkles size={16} />
                BUYER DASHBOARD
              </div>

              <h1 className="text-2xl font-black sm:text-3xl">
                Karibu, {firstName}
              </h1>

              <p className="mt-2 break-all text-sm text-[#d5cec3]">
                {user.email}
              </p>

              <p className="mt-3 max-w-xl text-sm leading-6 text-[#d5cec3]">
                Simamia oda zako, fuatilia delivery, hifadhi bidhaa
                na endelea kufurahia ununuzi wako SELBU MARKET.
              </p>

              <Link
                href="/"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#f5b942] px-5 py-3 text-sm font-bold text-[#292622] transition hover:bg-[#ffca60]"
              >
                Anza Kununua
                <ArrowRight size={17} />
              </Link>
            </div>

            <div className="hidden h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-[#f5b942] text-[#292622] sm:flex">
              <LayoutDashboard size={48} />
            </div>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {dashboardError && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <span>{dashboardError}</span>
            <button
              type="button"
              onClick={loadDashboard}
              className="font-bold underline"
            >
              Jaribu tena
            </button>
          </div>
        )}

        {/* BUYER ACCOUNT CENTER LAYOUT */}
        <div className="grid gap-6 lg:grid-cols-[245px_minmax(0,1fr)]">
          <aside className="h-fit rounded-2xl border border-[#eee5d8] bg-white p-4 shadow-sm lg:sticky lg:top-24">
            <div className="mb-4 border-b border-[#f0ebe3] px-2 pb-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
                ACCOUNT CENTER
              </p>
              <h2 className="mt-1 text-lg font-black">Akaunti Yangu</h2>
              <p className="mt-1 truncate text-xs text-[#918a80]">{user.email}</p>
            </div>

            <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
              {[
                { href: "#overview", label: "Muhtasari", icon: LayoutDashboard },
                { href: "#orders", label: "Oda Zangu", icon: ShoppingBag },
                { href: "#payments", label: "Malipo", icon: CreditCard },
                { href: "#addresses", label: "Anwani", icon: MapPin },
                { href: "/account/wishlist", label: "Wishlist", icon: Heart },
                { href: "#notifications", label: "Notifications", icon: Bell },
                { href: "#help", label: "Msaada", icon: CircleHelp },
                { href: "#profile", label: "Wasifu Wangu", icon: UserRound },
                { href: "#security", label: "Usalama", icon: ShieldCheck },
                { href: "#seller", label: "Seller Center", icon: Store },
              ].map((item) => {
                const Icon = item.icon;
                const isExternal = item.href.startsWith("/");
                const classes =
                  "flex min-w-0 items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#625d55] transition hover:bg-[#fff5e5] hover:text-[#bd7900]";
                return isExternal ? (
                  <Link key={item.href} href={item.href} className={classes}>
                    <Icon size={18} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                ) : (
                  <a key={item.href} href={item.href} className={classes}>
                    <Icon size={18} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </a>
                );
              })}
            </nav>

            <div className="mt-5 hidden rounded-xl bg-[#fff8eb] p-3 lg:block">
              <p className="text-xs font-bold text-[#9a6500]">Unahitaji msaada?</p>
              <p className="mt-1 text-xs leading-5 text-[#777168]">
                Tembelea sehemu ya Help & Support kupata mwongozo wa matumizi.
              </p>
              <a href="#help" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#bd7900]">
                Pata msaada <ArrowRight size={13} />
              </a>
            </div>
          </aside>

          <div className="min-w-0">
        {/* OVERVIEW */}
        <section id="overview" className="mb-9 scroll-mt-24">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
                OVERVIEW
              </p>
              <h2 className="mt-1 text-2xl font-black">
                Muhtasari wa Akaunti
              </h2>
              <p className="mt-1 text-sm text-[#777168]">
                Muonekano wa shughuli zako za ununuzi.
              </p>
            </div>

            <button
              type="button"
              onClick={loadDashboard}
              disabled={dashboardLoading}
              className="inline-flex items-center gap-2 rounded-xl border border-[#eee5d8] bg-white px-4 py-2.5 text-sm font-bold text-[#625d55] transition hover:border-[#e79508] disabled:opacity-60"
            >
              <RefreshCw
                size={16}
                className={dashboardLoading ? "animate-spin" : ""}
              />
              Sasisha
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {statCards.map((stat) => {
              const Icon = stat.icon;

              return (
                <article
                  key={stat.title}
                  className="rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#777168]">
                        {stat.title}
                      </p>

                      <p className="mt-3 text-3xl font-black tabular-nums">
                        {dashboardLoading ? "—" : stat.value}
                      </p>
                    </div>

                    <div
                      className={`flex h-12 w-12 items-center justify-center rounded-xl ${stat.color}`}
                    >
                      <Icon size={24} />
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-[#918a80]">
                    {stat.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* QUICK ACCESS */}
        <section id="quick-access" className="mb-9 scroll-mt-24">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
              QUICK ACCESS
            </p>
            <h2 className="mt-1 text-xl font-black">
              Ufikiaji wa Haraka
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {quickActions.map((card) => {
              const Icon = card.icon;

              return (
                <Link
                  key={card.href}
                  href={card.href}
                  className="group rounded-2xl border border-[#eee5d8] bg-white p-5 transition hover:-translate-y-1 hover:border-[#e79508] hover:shadow-md"
                >
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff3dc] text-[#e79508]">
                    <Icon size={25} />
                  </div>

                  <h3 className="font-black">{card.title}</h3>

                  <p className="mt-1 min-h-10 text-sm text-[#777168]">
                    {card.description}
                  </p>

                  <span className="mt-4 flex items-center gap-2 text-sm font-bold text-[#e79508]">
                    {card.action}
                    <ArrowRight
                      size={16}
                      className="transition group-hover:translate-x-1"
                    />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* RECENT ORDERS + WISHLIST */}
        <section id="orders" className="mb-9 scroll-mt-24 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
          <div className="overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee5d8] p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
                  ORDER ACTIVITY
                </p>
                <h2 className="mt-1 text-xl font-black">
                  Oda za Hivi Karibuni
                </h2>
              </div>

              <Link
                href="/orders"
                className="inline-flex items-center gap-1 text-sm font-bold text-[#d98b00] hover:underline"
              >
                Zote
                <ArrowRight size={15} />
              </Link>
            </div>

            <div className="p-5">
              {dashboardLoading ? (
                <div className="flex items-center justify-center py-10 text-sm text-[#777168]">
                  <RefreshCw size={18} className="mr-2 animate-spin" />
                  Inapakia oda...
                </div>
              ) : dashboard.orders.length === 0 ? (
                <div className="relative isolate z-0 bg-white py-8 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#fff3dc] text-[#e79508]">
                    <Package size={28} />
                  </div>

                  <h3 className="mt-4 font-black">
                    Bado huna oda
                  </h3>

                  <p className="mt-2 text-sm text-[#777168]">
                    Oda zako mpya zitaonekana hapa baada ya kufanya ununuzi.
                  </p>

                  <Link
                    href="/"
                    className="mt-5 inline-flex items-center gap-2 rounded-xl border-2 border-[#f5b942] px-5 py-3 text-sm font-extrabold shadow-lg transition hover:border-[#ffd477]"
                    style={{
                      position: "relative",
                      zIndex: 9999,
                      isolation: "isolate",
                      backgroundColor: "#292622",
                      color: "#ffffff",
                      opacity: 1,
                      textDecoration: "none",
                    }}
                  >
                    <span style={{ color: "#ffffff", position: "relative", zIndex: 10000 }}>Tembelea duka</span>
                    <ArrowRight size={16} style={{ color: "#f5b942", position: "relative", zIndex: 10000 }} />
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {dashboard.orders.map((order) => (
                    <article
                      key={order.id}
                      className="flex flex-col justify-between gap-3 border-b border-[#f0ebe3] pb-4 last:border-0 last:pb-0 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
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
                          className={`rounded-full px-3 py-1.5 text-xs font-bold ${orderStatusStyle(order.status)}`}
                        >
                          {statusLabels[order.status] ?? order.status}
                        </span>

                        <Link
                          href={`/orders/${order.id}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#d98b00] hover:underline"
                        >
                          Maelezo
                          <ExternalLink size={13} />
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* WISHLIST SUMMARY */}
          <div className="rounded-2xl border border-[#eee5d8] bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff0f0] text-rose-500">
                <Heart size={25} />
              </div>

              <span className="rounded-full bg-[#fff3dc] px-3 py-1.5 text-xs font-bold text-[#9a6500]">
                Wishlist
              </span>
            </div>

            <h2 className="mt-5 text-lg font-black">
              Bidhaa Ulizohifadhi
            </h2>

            <p className="mt-2 text-sm text-[#777168]">
              Hifadhi bidhaa unazozipenda ili uweze kuzipata kwa urahisi baadaye.
            </p>

            <p className="mt-5 text-4xl font-black tabular-nums">
              {dashboardLoading ? "—" : dashboard.wishlistCount}
            </p>

            <p className="mt-1 text-xs text-[#918a80]">
              Bidhaa zilizohifadhiwa
            </p>

            <Link
              href="/account/wishlist"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-[#eee5d8] px-4 py-3 text-sm font-bold transition hover:border-[#e79508] hover:bg-[#fffaf0]"
            >
              Fungua Wishlist
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>

        {/* NOTIFICATIONS */}
        <section id="notifications" className="mb-9 scroll-mt-24 overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee5d8] p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fff3dc] text-[#e79508]">
                <Bell size={23} />
              </div>

              <div>
                <h2 className="font-black">Notifications</h2>
                <p className="text-xs text-[#777168]">
                  Taarifa za akaunti na oda zako
                </p>
              </div>
            </div>

            <span className="rounded-full bg-[#fff3dc] px-3 py-1.5 text-xs font-bold text-[#9a6500]">
              {dashboardLoading
                ? "..."
                : `${dashboard.unreadNotifications} hazijasomwa`}
            </span>
          </div>

          <div className="p-5">
            {dashboardLoading ? (
              <div className="py-6 text-center text-sm text-[#777168]">
                Inapakia taarifa...
              </div>
            ) : dashboard.notifications.length === 0 ? (
              <div className="py-7 text-center">
                <Bell
                  size={27}
                  className="mx-auto text-[#c6bfb4]"
                />
                <p className="mt-3 text-sm text-[#777168]">
                  Huna notifications mpya kwa sasa.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {dashboard.notifications.map((notification) => (
                  <article
                    key={notification.id}
                    className={`flex gap-3 rounded-xl p-3 ${
                      notification.is_read
                        ? "bg-[#faf8f4]"
                        : "border border-[#f3dfb7] bg-[#fffaf0]"
                    }`}
                  >
                    <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#d98b00]">
                      <Bell size={17} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold">
                          {notification.title}
                        </h3>

                        {!notification.is_read && (
                          <span className="h-2 w-2 rounded-full bg-[#e79508]" />
                        )}
                      </div>

                      <p className="mt-1 text-sm leading-6 text-[#777168]">
                        {notification.message}
                      </p>

                      <p className="mt-2 text-xs text-[#a39b90]">
                        {formatDateTime(notification.created_at)}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* PAYMENT CENTER */}
        <section id="payments" className="mb-9 scroll-mt-24 overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
          <div className="flex items-center gap-3 border-b border-[#eee5d8] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#edf4ff] text-blue-600">
              <CreditCard size={23} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">PAYMENT CENTER</p>
              <h2 className="mt-1 text-lg font-black">Malipo Yangu</h2>
              <p className="text-xs text-[#777168]">Taarifa kuhusu malipo ya oda zako.</p>
            </div>
          </div>

          <div className="p-5">
            <div className="relative isolate z-0 rounded-xl border border-dashed border-[#e8d7b8] bg-[#fffaf0] p-5 text-[#292622] shadow-none">
              <div className="flex items-center gap-2">
                <Clock3 size={19} className="text-[#bd7900]" />
                <h3 className="relative z-10 font-bold text-[#55452a]">Payment history haijaunganishwa bado</h3>
              </div>
              <p className="relative z-10 mt-2 text-sm leading-6 text-[#625d55]">
                Historia ya miamala, njia za malipo na risiti zitaonekana hapa baada ya payment system ya SELBU MARKET kuunganishwa.
                Kwa sasa, unaweza kuangalia jumla na hali ya oda zako kupitia sehemu ya Oda Zangu.
              </p>
              <Link
                href="/orders"
                className="mt-4 inline-flex items-center gap-2 rounded-xl border-2 border-[#f5b942] px-4 py-2.5 text-sm font-extrabold shadow-lg transition hover:border-[#ffd477]"
                style={{
                  position: "relative",
                  zIndex: 9999,
                  isolation: "isolate",
                  backgroundColor: "#292622",
                  color: "#ffffff",
                  opacity: 1,
                  textDecoration: "none",
                }}
              >
                <span style={{ color: "#ffffff", position: "relative", zIndex: 10000 }}>Angalia oda zangu</span>
                <ArrowRight size={15} style={{ color: "#f5b942", position: "relative", zIndex: 10000 }} />
              </Link>
            </div>
          </div>
        </section>

        {/* ADDRESS BOOK */}
        <section id="addresses" className="mb-9 scroll-mt-24 overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
          <div className="flex items-center gap-3 border-b border-[#eee5d8] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eef8f0] text-green-700">
              <MapPin size={23} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">DELIVERY DETAILS</p>
              <h2 className="mt-1 text-lg font-black">Anwani Zangu</h2>
              <p className="text-xs text-[#777168]">Anwani za kupokea bidhaa ulizonunua.</p>
            </div>
          </div>

          <div className="p-5">
            <div className="rounded-xl border border-dashed border-[#ddd5c9] bg-[#faf8f4] p-5">
              <MapPin size={25} className="text-[#a69b8b]" />
              <h3 className="mt-3 font-bold">Address Book haijaunganishwa bado</h3>
              <p className="mt-2 text-sm leading-6 text-[#777168]">
                Kwa sasa, taarifa za delivery zinawekwa wakati wa checkout.
                Sehemu ya kuhifadhi na kusimamia anwani nyingi itawezeshwa baada ya kuunganishwa na database.
              </p>
              <Link href="/cart" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#e5d9c7] bg-white px-4 py-2.5 text-sm font-bold hover:border-[#e79508]">
                Fungua kikapu <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </section>

        {/* HELP AND SUPPORT */}
        <section id="help" className="mb-9 scroll-mt-24 overflow-hidden rounded-2xl border border-[#eee5d8] bg-white">
          <div className="flex items-center gap-3 border-b border-[#eee5d8] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f2efff] text-purple-600">
              <CircleHelp size={23} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">CUSTOMER CARE</p>
              <h2 className="mt-1 text-lg font-black">Help & Support</h2>
              <p className="text-xs text-[#777168]">Mwongozo wa kutumia SELBU MARKET.</p>
            </div>
          </div>

          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <Link href="/orders" className="group rounded-xl border border-[#eee5d8] p-4 transition hover:border-[#e79508] hover:bg-[#fffaf0]">
              <ShoppingBag size={22} className="text-[#d98b00]" />
              <h3 className="mt-3 font-bold">Kufuatilia oda</h3>
              <p className="mt-1 text-sm text-[#777168]">Angalia hali na maelezo ya oda zako.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#bd7900]">Angalia oda <ArrowRight size={13} /></span>
            </Link>

            <Link href="/cart" className="group rounded-xl border border-[#eee5d8] p-4 transition hover:border-[#e79508] hover:bg-[#fffaf0]">
              <ShoppingCart size={22} className="text-[#d98b00]" />
              <h3 className="mt-3 font-bold">Kikapu na checkout</h3>
              <p className="mt-1 text-sm text-[#777168]">Pitia bidhaa ulizochagua kabla ya kununua.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#bd7900]">Fungua kikapu <ArrowRight size={13} /></span>
            </Link>

            <Link href="/account/wishlist" className="group rounded-xl border border-[#eee5d8] p-4 transition hover:border-[#e79508] hover:bg-[#fffaf0]">
              <Heart size={22} className="text-rose-500" />
              <h3 className="mt-3 font-bold">Wishlist</h3>
              <p className="mt-1 text-sm text-[#777168]">Pata bidhaa ulizohifadhi.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#bd7900]">Fungua wishlist <ArrowRight size={13} /></span>
            </Link>

            <Link href="/" className="group rounded-xl border border-[#eee5d8] p-4 transition hover:border-[#e79508] hover:bg-[#fffaf0]">
              <Store size={22} className="text-[#d98b00]" />
              <h3 className="mt-3 font-bold">Kurudi dukani</h3>
              <p className="mt-1 text-sm text-[#777168]">Endelea kugundua bidhaa zinazopatikana.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#bd7900]">Tembelea duka <ArrowRight size={13} /></span>
            </Link>
          </div>
        </section>

        {/* ACCOUNT SECURITY */}
        <section id="security" className="mb-9 scroll-mt-24 rounded-2xl border border-[#eee5d8] bg-white p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eef8f0] text-green-700">
              <ShieldCheck size={23} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">ACCOUNT PROTECTION</p>
              <h2 className="mt-1 text-lg font-black">Usalama wa Akaunti</h2>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 rounded-xl bg-[#faf8f4] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs text-[#918a80]">Barua pepe ya akaunti</p>
              <p className="mt-1 break-all text-sm font-bold">{user.email}</p>
            </div>
            <span className="inline-flex w-fit items-center gap-1 rounded-full bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700">
              <CheckCircle2 size={14} /> Umeingia
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-lg text-sm leading-6 text-[#777168]">
              Badilisha nenosiri lako ikiwa unahisi akaunti yako haiko salama au unataka kuweka nenosiri jipya.
            </p>
            <Link href="/forgot-password" className="inline-flex items-center gap-2 rounded-xl border border-[#eee5d8] px-4 py-2.5 text-sm font-bold transition hover:border-[#e79508] hover:bg-[#fffaf0]">
              Badilisha nenosiri <ArrowRight size={15} />
            </Link>
          </div>
        </section>

        {/* SELLER CENTER - PRESERVED */}
        <section id="seller" className="mb-9 scroll-mt-24">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
              SELLER CENTER
            </p>
            <h2 className="mt-1 text-2xl font-black">
              Eneo la Muuzaji
            </h2>
            <p className="mt-1 text-sm text-[#777168]">
              Unaweza kuomba kuuza bidhaa kupitia akaunti hii hii.
            </p>
          </div>

          <div className="rounded-2xl border border-[#eee5d8] bg-white p-5 sm:p-6">
            {application?.status === "approved" ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <CheckCircle2 className="text-green-600" size={26} />
                  <h3 className="text-lg font-black">
                    Seller Mode imeidhinishwa
                  </h3>
                </div>

                <p className="mt-2 text-sm text-[#777168]">
                  Duka lako: {application.business_name}
                </p>

                <Link
                  href="/seller"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white hover:bg-[#cf8100]"
                >
                  Fungua Seller Dashboard
                  <ArrowRight size={17} />
                </Link>
              </>
            ) : application?.status === "pending" ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <Clock3 className="text-amber-600" size={26} />
                  <h3 className="text-lg font-black">
                    Ombi lako linasubiri kuidhinishwa
                  </h3>
                </div>

                <p className="mt-2 text-sm text-[#777168]">
                  Duka: {application.business_name}
                </p>

                <p className="mt-2 text-sm text-[#777168]">
                  Timu ya SELBU MARKET inalipitia ombi lako.
                  Seller Mode itafunguliwa baada ya kuidhinishwa.
                </p>
              </>
            ) : application?.status === "rejected" ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <XCircle className="text-red-600" size={26} />
                  <h3 className="text-lg font-black">
                    Ombi lako halikukubaliwa
                  </h3>
                </div>

                <p className="mt-2 text-sm text-[#777168]">
                  Unaweza kuwasiliana na timu ya SELBU MARKET
                  ili kupata maelezo kuhusu ombi lako.
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <Store className="text-[#e79508]" size={26} />
                  <h3 className="text-lg font-black">
                    Anza biashara yako SELBU MARKET
                  </h3>
                </div>

                <p className="mt-2 text-sm text-[#777168]">
                  Tumia akaunti yako hii hii kuomba kuwa muuzaji.
                  Baada ya ombi lako kuidhinishwa utaweza kufungua
                  Seller Dashboard.
                </p>

                <Link
                  href="/sell"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-bold text-white hover:bg-[#cf8100]"
                >
                  Omba kuwa Muuzaji
                  <ArrowRight size={17} />
                </Link>
              </>
            )}
          </div>
        </section>

        {/* ACCOUNT DETAILS */}
        <section id="profile" className="scroll-mt-24 rounded-2xl border border-[#eee5d8] bg-white p-5 sm:p-6">
          <h2 className="text-lg font-black">Akaunti Yangu</h2>
          <p className="mt-1 text-sm text-[#777168]">
            Taarifa za akaunti yako ya SELBU MARKET.
          </p>

          <div className="mt-4 flex flex-col gap-2 border-t border-[#eee5d8] pt-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[#777168]">Hali ya Seller Mode</span>
            <span className="font-bold">
              {isApprovedSeller
                ? "Imeidhinishwa"
                : application?.status === "pending"
                  ? "Inasubiri"
                  : application?.status === "rejected"
                    ? "Haikukubaliwa"
                    : "Mnunuzi"}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-5 py-3 text-sm font-bold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut size={17} />
            {loggingOut ? "Inatoka..." : "Toka kwenye akaunti"}
          </button>
        </section>

          </div>
        </div>

        <footer className="py-7 text-center text-xs text-[#a39b90]">
          SELBU MARKET · Buyer Dashboard
        </footer>
      </div>
    </main>
  );
}
