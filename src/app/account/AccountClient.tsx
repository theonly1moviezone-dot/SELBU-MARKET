
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UserRound,
  ShoppingBag,
  ArrowRight,
  LogOut,
  Clock3,
  CheckCircle2,
  ShoppingCart,
  RefreshCw,
  Truck,
  LayoutDashboard,
  CreditCard,
  MapPin,
  CircleHelp,
  ShieldCheck,
  MessageSquareText,
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";
import AccountModeButton from "@/components/account/AccountModeButton";
import BrandLogo from "@/components/BrandLogo";

type SellerApplication = {
  business_name: string;
  status: "pending" | "approved" | "rejected";
};

type DashboardStats = {
  totalOrders: number;
  pendingOrders: number;
  activeOrders: number;
  deliveredOrders: number;
  wishlistCount: number;
  unreadNotifications: number;
};

const initialStats: DashboardStats = {
  totalOrders: 0,
  pendingOrders: 0,
  activeOrders: 0,
  deliveredOrders: 0,
  wishlistCount: 0,
  unreadNotifications: 0,
};

function StatCard({
  title,
  value,
  description,
  icon: Icon,
  href,
}: {
  title: string;
  value: number | string;
  description: string;
  icon: React.ElementType;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:border-[#e79508] hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#777168]">
            {title}
          </p>
          <p className="mt-3 text-3xl font-black tabular-nums">
            {value}
          </p>
        </div>

        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]">
          <Icon size={24} />
        </div>
      </div>

      <p className="mt-3 text-xs text-[#918a80]">
        {description}
      </p>

      <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#bd7900]">
        Angalia
        <ArrowRight
          size={14}
          className="transition group-hover:translate-x-1"
        />
      </span>
    </Link>
  );
}

export default function AccountClient() {
  const { user, loading, signOut } = useAuth();
  const router = useRouter();

  const [application, setApplication] =
    useState<SellerApplication | null>(null);

  const [applicationLoading, setApplicationLoading] =
    useState(true);
  const [sellerRoleActive, setSellerRoleActive] = useState(false);
  const [buyerRoleActive, setBuyerRoleActive] = useState(false);

  const [stats, setStats] =
    useState<DashboardStats>(initialStats);

  const [dashboardLoading, setDashboardLoading] =
    useState(true);

  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  const loadDashboard = useCallback(async () => {
    if (!user || !buyerRoleActive) {
      setStats(initialStats);
      setDashboardLoading(false);
      return;
    }

    setDashboardLoading(true);
    setError("");

    try {
      const [orders, wishlist, unread] = await Promise.all([
        supabase
          .from("orders")
          .select("id,status")
          .eq("buyer_id", user.id),

        supabase
          .from("buyer_wishlist")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id),

        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_read", false),
      ]);

      if (orders.error) {
        throw orders.error;
      }

      if (wishlist.error) {
        console.error("WISHLIST COUNT ERROR:", wishlist.error);
      }

      if (unread.error) {
        console.error("UNREAD COUNT ERROR:", unread.error);
      }

      const rows = orders.data ?? [];

      setStats({
        totalOrders: rows.length,

        pendingOrders: rows.filter(
          (order) => order.status === "pending"
        ).length,

        activeOrders: rows.filter((order) =>
          ["paid", "processing", "shipped"].includes(order.status)
        ).length,

        deliveredOrders: rows.filter(
          (order) => order.status === "delivered"
        ).length,

        wishlistCount: wishlist.error
          ? 0
          : wishlist.count ?? 0,

        unreadNotifications: unread.error
          ? 0
          : unread.count ?? 0,
      });
    } catch (e) {
      console.error("ACCOUNT DASHBOARD ERROR:", e);

      setError(
        "Imeshindikana kupata takwimu za akaunti. Tafadhali jaribu tena."
      );
    } finally {
      setDashboardLoading(false);
    }
  }, [user, buyerRoleActive]);

  useEffect(() => {
    let active = true;

    async function loadSeller() {
      if (!user) {
        setApplication(null);
        setApplicationLoading(false);
        return;
      }

      setApplicationLoading(true);

      const [applicationResult, accessResult] = await Promise.all([
        supabase
          .from("seller_applications")
          .select("business_name,status")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase.rpc("account_my_access_v1"),
      ]);

      if (!active) return;

      if (applicationResult.error) {
        console.error("SELLER APPLICATION ERROR:", applicationResult.error);
      } else {
        setApplication(applicationResult.data as SellerApplication | null);
      }
      if (accessResult.error) {
        console.error("ACCOUNT ROLE LOOKUP ERROR:", accessResult.error);
      } else {
        const accessData = accessResult.data as { roles?: unknown } | null;
        setSellerRoleActive(Array.isArray(accessData?.roles) && accessData.roles.includes("seller"));
        setBuyerRoleActive(Array.isArray(accessData?.roles) && accessData.roles.includes("buyer"));
      }

      setApplicationLoading(false);
    }

    if (!loading) {
      void loadSeller();
    }

    return () => {
      active = false;
    };
  }, [user, loading]);

  useEffect(() => {
    if (!loading && !applicationLoading && user) {
      void Promise.resolve().then(() => loadDashboard());
    }
  }, [loading, applicationLoading, user, loadDashboard]);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } catch (e) {
      console.error("LOGOUT ERROR:", e);

      setError(
        "Imeshindikana kutoka kwenye akaunti. Jaribu tena."
      );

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
            Inapakia akaunti...
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4] p-6">
        <div className="text-center">
          <h1 className="text-2xl font-black">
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

  const firstName =
    String(fullName).trim().split(" ")[0] || "Mteja";

  const sellerHref =
    application?.status === "approved" && sellerRoleActive ? "/seller" : "/sell";

  const sellerLabel =
    application?.status === "approved" && sellerRoleActive
      ? "Fungua Seller Dashboard"
      : application?.status === "approved" && !sellerRoleActive
        ? "Omba tena kuwa Muuzaji"
        : application?.status === "pending"
          ? "Ombi Linasubiri"
          : application?.status === "rejected"
            ? "Angalia Ombi Lako"
            : "Omba Kuwa Muuzaji";

  const sellerDescription =
    application?.status === "approved" && sellerRoleActive
      ? `Dhibiti biashara ya ${application.business_name} na bidhaa zako kwenye SELBU MARKET.`
      : application?.status === "approved" && !sellerRoleActive
        ? "Seller access yako imezimwa. Unaweza kutuma ombi jipya bila kupoteza akaunti au historia yako."
        : application?.status === "pending"
          ? `Ombi la biashara ya ${application.business_name} bado linasubiri kupitiwa.`
          : application?.status === "rejected"
            ? `Ombi la ${application.business_name} halikuidhinishwa. Tembelea ukurasa wa muuzaji kuona hatua zinazofuata.`
            : "Fungua duka lako, weka bidhaa na uanze kuuza kwa wateja kupitia SELBU MARKET.";

  const links = [
    {
      href: "/account/overview",
      label: "My Overview",
      detail: "Muhtasari wa akaunti na shughuli zako",
      icon: LayoutDashboard,
    },
    {
      href: "/orders",
      label: "My Orders",
      detail: "Oda zako, hali na maelezo ya uwasilishaji",
      icon: ShoppingBag,
    },
    {
      href: "/account/recently-viewed",
      label: "Recently Viewed",
      detail: "Bidhaa ulizotazama hivi karibuni",
      icon: Clock3,
    },
    {
      href: "/account/payments",
      label: "Payment Center",
      detail: "Malipo, miamala na risiti",
      icon: CreditCard,
    },
    {
      href: "/account/addresses",
      label: "Delivery Details",
      detail: "Anwani za kupokea oda zako",
      icon: MapPin,
    },
    {
      href: "/account/profile",
      label: "My Profile",
      detail: "Taarifa zako binafsi",
      icon: UserRound,
    },
    {
      href: "/account/security",
      label: "Account Security",
      detail: "Nenosiri na usalama wa akaunti",
      icon: ShieldCheck,
    },
    {
      href: "/account/feedback",
      label: "Feedback",
      detail: "Tuma mapendekezo ya kuboresha SELBU MARKET",
      icon: MessageSquareText,
    },
    {
      href: "/account/support",
      label: "Customer Care",
      detail: "Msaada, AI Assistant na mawasiliano",
      icon: CircleHelp,
    },
  ];
  const visibleLinks = links.filter((item) =>
    buyerRoleActive || !["/account/overview", "/orders", "/account/payments", "/account/addresses", "/account/service-bookings", "/account/wishlist"].includes(item.href)
  );

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <header className="sticky top-0 z-30 border-b border-[#eee5d8] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="SELBU MARKET home"
            className="inline-flex min-w-0 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e79508]"
          >
            <BrandLogo size="small" showTagline={false} />
          </Link>

          <nav className="flex items-center gap-2">
            {buyerRoleActive && (
              <Link
                href="/orders"
                className="hidden rounded-xl px-3 py-2 text-sm font-bold text-[#777168] hover:bg-[#fff8eb] sm:block"
              >
                Oda Zangu
              </Link>
            )}

            <Link
              href="/cart"
              className="flex items-center gap-2 rounded-xl border border-[#eee5d8] px-3 py-2 text-sm font-bold hover:bg-[#fff8eb]"
            >
              <ShoppingCart size={18} />
              <span className="hidden sm:inline">Kikapu</span>
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9 lg:px-8">
        <section className="mb-7 overflow-hidden rounded-3xl bg-[#292622] p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#f5b942]">
                <LayoutDashboard size={16} />
                ACCOUNT CENTER
                <span className="ml-2 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-black tracking-normal text-[#f5b942]">
                  {buyerRoleActive && sellerRoleActive ? "BUYER + SELLER" : buyerRoleActive ? "BUYER ACCOUNT" : sellerRoleActive ? "SELLER ACCOUNT" : "ACCOUNT"}
                </span>
              </div>

              <h1 className="!text-[#f5b942] text-2xl font-black sm:text-3xl">
                Karibu, <span className="!text-[#f5b942]">{firstName}</span>
              </h1>

              <p className="mt-2 break-all text-sm text-[#d5cec3]">
                {user.email}
              </p>

              <p className="mt-3 max-w-xl text-sm leading-6 text-[#d5cec3]">
                Hapa ndipo unasimamia akaunti yako ya SELBU MARKET.
                Chagua kipengele unachotaka kufungua.
              </p>

              <Link
                href={buyerRoleActive ? "/" : "/become-buyer"}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#f5b942] px-5 py-3 text-sm font-bold text-[#292622] hover:bg-[#ffca60]"
              >
                {buyerRoleActive ? "Endelea Kununua" : "Become a Buyer"}
                <ArrowRight size={17} />
              </Link>
            </div>

            <div className="hidden h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-[#f5b942] text-[#292622] sm:flex">
              <UserRound size={46} />
            </div>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <span>{error}</span>

            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="font-bold underline"
            >
              Jaribu tena
            </button>
          </div>
        )}

        {buyerRoleActive && (
        <section className="mb-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
                ACCOUNT SUMMARY
              </p>

              <h2 className="mt-1 text-xl font-black">
                Muhtasari wa shughuli
              </h2>

              <p className="mt-1 text-sm text-[#777168]">
                Chagua takwimu yoyote kwenda kwenye ukurasa wake.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={dashboardLoading}
              className="inline-flex items-center gap-2 rounded-xl border border-[#eee5d8] bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              <RefreshCw
                size={16}
                className={dashboardLoading ? "animate-spin" : ""}
              />
              Sasisha
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Oda Zote"
              value={dashboardLoading ? "—" : stats.totalOrders}
              description="Oda ulizowahi kuweka"
              icon={ShoppingBag}
              href="/orders"
            />

            <StatCard
              title="Zinasubiri"
              value={dashboardLoading ? "—" : stats.pendingOrders}
              description="Oda zinazohitaji hatua"
              icon={Clock3}
              href="/orders"
            />

            <StatCard
              title="Zinaendelea"
              value={dashboardLoading ? "—" : stats.activeOrders}
              description="Oda zinazoandaliwa au kusafirishwa"
              icon={Truck}
              href="/orders"
            />

            <StatCard
              title="Zimewasilishwa"
              value={dashboardLoading ? "—" : stats.deliveredOrders}
              description="Oda zilizokamilika"
              icon={CheckCircle2}
              href="/orders"
            />

            <StatCard
              title="Booking za Huduma"
              value="Angalia"
              description="Huduma ulizoomba na mawasiliano yako"
              icon={Clock3}
              href="/account/service-bookings"
            />
          </div>
        </section>
        )}

        <section>
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">
              MY ACCOUNT FEATURES
            </p>

            <h2 className="mt-1 text-xl font-black">
              Vipengele vya Akaunti
            </h2>

            <p className="mt-1 text-sm text-[#777168]">
              Kila kipengele kina ukurasa wake tofauti. Hakuna sehemu
              inayojirudia hapa.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleLinks.map((item) => {
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex min-w-0 items-center gap-4 rounded-2xl border border-[#eee5d8] bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#e79508] hover:shadow-md"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]">
                    <Icon size={23} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="font-black">
                      {item.label}
                    </h3>

                    <p className="mt-1 text-xs leading-5 text-[#777168]">
                      {item.detail}
                    </p>
                  </div>

                  <ArrowRight
                    size={17}
                    className="shrink-0 text-[#bd7900] transition group-hover:translate-x-1"
                  />
                </Link>
              );
            })}
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-[#eee5d8] bg-white p-5 text-[#292622] shadow-sm sm:p-6">
          <div className="relative z-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-[#bd7900]">
                SELLER CENTER
              </p>

              <h2 className="mt-1 text-xl font-black text-[#292622]">
                {application?.status === "approved" && sellerRoleActive
                  ? "Dhibiti Biashara Yako"
                  : application?.status === "approved"
                    ? "Washa tena Seller Account"
                    : "Unataka Kuuza SELBU MARKET?"}
              </h2>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#625f58]">
                {sellerDescription}
              </p>

              {application?.status === "approved" && sellerRoleActive && (
                <span className="mt-3 inline-flex rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-800">
                  Muuzaji ameidhinishwa
                </span>
              )}

              {application?.status === "pending" && (
                <span className="mt-3 inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                  Ombi linasubiri
                </span>
              )}

              {application?.status === "rejected" && (
                <span className="mt-3 inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-800">
                  Ombi halikuidhinishwa
                </span>
              )}
            </div>

            {sellerRoleActive && application?.status === "approved" ? (
              <AccountModeButton
                mode="seller"
                href="/seller"
                className="relative z-20 inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f5b942] px-5 py-3 text-center text-sm font-bold !text-[#292622] shadow-sm transition-colors hover:bg-[#ffca60] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#bd7900] active:scale-[0.98] sm:w-auto"
              >
                {sellerLabel} <ArrowRight size={17} />
              </AccountModeButton>
            ) : (
              <Link href={sellerHref}
                className="relative z-20 inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f5b942] px-5 py-3 text-center text-sm font-bold !text-[#292622] shadow-sm transition-colors hover:bg-[#ffca60] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#bd7900] active:scale-[0.98] sm:w-auto">
                {sellerLabel}
                <ArrowRight size={17} />
              </Link>
            )}
          </div>
        </section>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eee5d8] bg-white p-5">
          <div>
            <h2 className="font-black">
              Unataka kutoka?
            </h2>

            <p className="mt-1 text-sm text-[#777168]">
              Unaweza kutoka kwenye akaunti yako kwa usalama.
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-5 py-3 text-sm font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
          >
            <LogOut size={17} />
            {loggingOut ? "Inatoka..." : "Toka kwenye akaunti"}
          </button>
        </div>

        <footer className="py-7 text-center text-xs text-[#a39b90]">
          SELBU MARKET · Account Center
        </footer>
      </div>
    </main>
  );
}
