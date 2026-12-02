"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UserRound, ShoppingBag, Store, ArrowRight, LogOut, Clock3,
  CheckCircle2, ShoppingCart, Heart, RefreshCw, Truck, Bell,
  LayoutDashboard, CreditCard, MapPin, CircleHelp, ShieldCheck,
  Package, ClipboardList
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";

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
  title, value, description, icon: Icon, href
}: {
  title: string; value: number | string; description: string;
  icon: React.ElementType; href: string;
}) {
  return (
    <Link href={href} className="group rounded-2xl border border-[#eee5d8] bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:border-[#e79508] hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#777168]">{title}</p>
          <p className="mt-3 text-3xl font-black tabular-nums">{value}</p>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]">
          <Icon size={24} />
        </div>
      </div>
      <p className="mt-3 text-xs text-[#918a80]">{description}</p>
      <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#bd7900]">Angalia <ArrowRight size={14} className="transition group-hover:translate-x-1" /></span>
    </Link>
  );
}

export default function AccountClient() {
  const { user, loading, signOut } = useAuth();
  const router = useRouter();
  const [application, setApplication] = useState<SellerApplication | null>(null);
  const [applicationLoading, setApplicationLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>(initialStats);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setDashboardLoading(true);
    setError("");
    try {
      const [orders, wishlist, unread] = await Promise.all([
        supabase.from("orders").select("id,status").eq("buyer_id", user.id),
        supabase.from("buyer_wishlist").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_read", false),
      ]);
      if (orders.error) throw orders.error;
      if (wishlist.error) console.error("WISHLIST COUNT ERROR:", wishlist.error);
      if (unread.error) console.error("UNREAD COUNT ERROR:", unread.error);
      const rows = orders.data ?? [];
      setStats({
        totalOrders: rows.length,
        pendingOrders: rows.filter((o) => o.status === "pending").length,
        activeOrders: rows.filter((o) => ["paid", "processing", "shipped"].includes(o.status)).length,
        deliveredOrders: rows.filter((o) => o.status === "delivered").length,
        wishlistCount: wishlist.error ? 0 : wishlist.count ?? 0,
        unreadNotifications: unread.error ? 0 : unread.count ?? 0,
      });
    } catch (e) {
      console.error("ACCOUNT DASHBOARD ERROR:", e);
      setError("Imeshindikana kupata takwimu za akaunti. Tafadhali jaribu tena.");
    } finally {
      setDashboardLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    async function loadSeller() {
      if (!user) {
        setApplication(null);
        setApplicationLoading(false);
        return;
      }
      setApplicationLoading(true);
      const { data, error: queryError } = await supabase
        .from("seller_applications")
        .select("business_name,status")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!active) return;
      if (queryError) {
        console.error("SELLER APPLICATION ERROR:", queryError);
      } else {
        setApplication(data as SellerApplication | null);
      }
      setApplicationLoading(false);
    }
    if (!loading) loadSeller();
    return () => { active = false; };
  }, [user, loading]);

  useEffect(() => {
    if (!loading && user) loadDashboard();
  }, [loading, user, loadDashboard]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } catch (e) {
      console.error("LOGOUT ERROR:", e);
      setError("Imeshindikana kutoka kwenye akaunti. Jaribu tena.");
      setLoggingOut(false);
    }
  }

  if (loading || applicationLoading) {
    return <main className="grid min-h-screen place-items-center bg-[#fffaf4]"><div className="text-center"><RefreshCw className="mx-auto animate-spin text-[#e79508]" size={28} /><p className="mt-3 text-sm font-semibold text-[#777168]">Inapakia akaunti...</p></div></main>;
  }

  if (!user) {
    return <main className="grid min-h-screen place-items-center bg-[#fffaf4] p-6"><div className="text-center"><h1 className="text-2xl font-black">Ingia kwanza</h1><p className="mt-2 text-sm text-[#777168]">Ingia kwenye akaunti yako ili kuendelea.</p><Link href="/login" className="mt-5 inline-flex rounded-xl bg-[#e79508] px-6 py-3 text-sm font-bold text-white">Ingia kwenye akaunti</Link></div></main>;
  }

  const fullName = user.user_metadata?.full_name || user.user_metadata?.name || "Mnunuzi wa SELBU MARKET";
  const firstName = String(fullName).trim().split(" ")[0] || "Mteja";
  const sellerHref = application?.status === "approved" ? "/seller" : "/sell";
  const sellerLabel = application?.status === "approved" ? "Seller Dashboard" : application?.status === "pending" ? "Ombi la Muuzaji (Linasubiri)" : "Omba kuwa Muuzaji";

  const links = [
    { href: "/account/overview", label: "Muhtasari", detail: "Takwimu na muonekano wa akaunti", icon: LayoutDashboard },
    { href: "/orders", label: "Oda Zangu", detail: "Oda, hali na ufuatiliaji wa delivery", icon: ShoppingBag },
    { href: "/account/payments", label: "Malipo", detail: "Taarifa za malipo na risiti", icon: CreditCard },
    { href: "/account/addresses", label: "Anwani Zangu", detail: "Anwani za kupokea oda", icon: MapPin },
    { href: "/account/wishlist", label: "Wishlist", detail: "Bidhaa ulizohifadhi", icon: Heart },
    { href: "/account/notifications", label: "Notifications", detail: "Taarifa za akaunti na oda", icon: Bell, count: stats.unreadNotifications },
    { href: "/account/support", label: "Msaada", detail: "Pata msaada kuhusu matumizi ya SELBU", icon: CircleHelp },
    { href: "/account/profile", label: "Wasifu Wangu", detail: "Taarifa zako binafsi", icon: UserRound },
    { href: "/account/security", label: "Usalama", detail: "Badili nenosiri na linda akaunti", icon: ShieldCheck },
    { href: sellerHref, label: sellerLabel, detail: "Usimamizi wa duka na mauzo", icon: Store },
  ];

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <header className="sticky top-0 z-30 border-b border-[#eee5d8] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="SELBU MARKET home" className="text-xl font-black tracking-tight"><span className="text-[#e79508]">SELBU</span> MARKET</Link>
          <nav className="flex items-center gap-2">
            <Link href="/orders" className="hidden rounded-xl px-3 py-2 text-sm font-bold text-[#777168] hover:bg-[#fff8eb] sm:block">Oda Zangu</Link>
            <Link href="/cart" className="flex items-center gap-2 rounded-xl border border-[#eee5d8] px-3 py-2 text-sm font-bold hover:bg-[#fff8eb]"><ShoppingCart size={18}/><span className="hidden sm:inline">Kikapu</span></Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9 lg:px-8">
        <section className="mb-7 overflow-hidden rounded-3xl bg-[#292622] p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#f5b942]"><LayoutDashboard size={16}/> ACCOUNT CENTER</div>
              <h1 className="text-2xl font-black sm:text-3xl">Karibu, {firstName}</h1>
              <p className="mt-2 break-all text-sm text-[#d5cec3]">{user.email}</p>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[#d5cec3]">Hapa ndipo unasimamia akaunti yako ya SELBU MARKET. Chagua kipengele unachotaka kufungua.</p>
              <Link href="/" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#f5b942] px-5 py-3 text-sm font-bold text-[#292622] hover:bg-[#ffca60]">Endelea Kununua <ArrowRight size={17}/></Link>
            </div>
            <div className="hidden h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-[#f5b942] text-[#292622] sm:flex"><UserRound size={46}/></div>
          </div>
        </section>

        {error && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><span>{error}</span><button type="button" onClick={loadDashboard} className="font-bold underline">Jaribu tena</button></div>}

        <section className="mb-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">ACCOUNT SUMMARY</p><h2 className="mt-1 text-xl font-black">Muhtasari wa shughuli</h2><p className="mt-1 text-sm text-[#777168]">Chagua takwimu yoyote kwenda kwenye ukurasa wake.</p></div>
            <button type="button" onClick={loadDashboard} disabled={dashboardLoading} className="inline-flex items-center gap-2 rounded-xl border border-[#eee5d8] bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-60"><RefreshCw size={16} className={dashboardLoading ? "animate-spin" : ""}/> Sasisha</button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Oda Zote" value={dashboardLoading ? "—" : stats.totalOrders} description="Oda ulizowahi kuweka" icon={ShoppingBag} href="/orders"/>
            <StatCard title="Zinasubiri" value={dashboardLoading ? "—" : stats.pendingOrders} description="Oda zinazohitaji hatua" icon={Clock3} href="/orders"/>
            <StatCard title="Zinaendelea" value={dashboardLoading ? "—" : stats.activeOrders} description="Oda zinazoandaliwa au kusafirishwa" icon={Truck} href="/orders"/>
            <StatCard title="Zimewasilishwa" value={dashboardLoading ? "—" : stats.deliveredOrders} description="Oda zilizokamilika" icon={CheckCircle2} href="/orders"/>
          </div>
        </section>

        <section>
          <div className="mb-4"><p className="text-xs font-bold uppercase tracking-wider text-[#e79508]">MY ACCOUNT FEATURES</p><h2 className="mt-1 text-xl font-black">Vipengele vya Akaunti</h2><p className="mt-1 text-sm text-[#777168]">Kila kipengele kina ukurasa wake tofauti. Hakuna sehemu inayojirudia hapa.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {links.map((item) => {
              const Icon = item.icon;
              return <Link key={item.href} href={item.href} className="group flex min-w-0 items-center gap-4 rounded-2xl border border-[#eee5d8] bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#e79508] hover:shadow-md">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#fff3dc] text-[#d98b00]"><Icon size={23}/></div>
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-black">{item.label}</h3>{"count" in item && item.count ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600">{item.count} mpya</span> : null}</div><p className="mt-1 text-xs leading-5 text-[#777168]">{item.detail}</p></div>
                <ArrowRight size={17} className="shrink-0 text-[#bd7900] transition group-hover:translate-x-1"/>
              </Link>;
            })}
          </div>
        </section>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eee5d8] bg-white p-5">
          <div><h2 className="font-black">Unataka kutoka?</h2><p className="mt-1 text-sm text-[#777168]">Unaweza kutoka kwenye akaunti yako kwa usalama.</p></div>
          <button type="button" onClick={handleLogout} disabled={loggingOut} className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-5 py-3 text-sm font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-60"><LogOut size={17}/>{loggingOut ? "Inatoka..." : "Toka kwenye akaunti"}</button>
        </div>

        <footer className="py-7 text-center text-xs text-[#a39b90]">SELBU MARKET · Buyer Account Center</footer>
      </div>
    </main>
  );
}
