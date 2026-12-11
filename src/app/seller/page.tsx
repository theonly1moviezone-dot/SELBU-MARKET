
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import AccountModeButton from "@/components/account/AccountModeButton";
import { fetchSellerOrderItems, sellerMoney, isSellerSaleItem, type SellerOrderItem } from "@/lib/seller-dashboard";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  ChartNoAxesCombined,
  Truck,
  Wallet,
  Settings,
  Plus,
  Search,
  Bell,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  CircleDollarSign,
  Boxes,
  TrendingUp,
  CalendarDays,
  Sparkles,
  CreditCard,
  ArrowRight,
  Store,
  ShieldCheck,
  Activity,
  Crown,
  Tag,
} from "lucide-react";

const menuItems = [
  { name: "Dashboard", icon: LayoutDashboard, href: "/seller" },
  { name: "Post Product", icon: Plus, href: "/seller/products/new" },
  { name: "My Products", icon: Package, href: "/seller/products" },
  { name: "My Services", icon: CalendarDays, href: "/seller/services" },
  { name: "Service Bookings", icon: CalendarDays, href: "/seller/services/bookings" },
  { name: "Discount Offers", icon: Tag, href: "/seller/offers" },
  { name: "Orders", icon: ShoppingBag, href: "/seller/orders" },
  { name: "Sales & Earnings", icon: ChartNoAxesCombined, href: "/seller/sales" },
  { name: "Delivery Tracking", icon: Truck, href: "/seller/delivery" },
  { name: "Business Analytics", icon: Activity, href: "/seller/analytics" },
  { name: "Premium Membership", icon: Crown, href: "/seller/premium" },
  { name: "Payouts", icon: Wallet, href: "/seller/payouts" },
  { name: "Payment Methods", icon: CreditCard, href: "/seller/settings/payment-methods" },
];

type SellerNotification = { id: string; title: string; message: string; is_read: boolean; created_at: string; };
function displayStatus(status: string) {
  const labels: Record<string, string> = { pending: "Pending", paid: "Paid", processing: "Processing", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled", expired: "Expired", refunded: "Refunded" };
  return labels[status.toLowerCase()] ?? status;
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const styles: Record<string, string> = { processing: "bg-amber-50 text-amber-700 ring-amber-200", shipped: "bg-blue-50 text-blue-700 ring-blue-200", delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200", pending: "bg-orange-50 text-orange-700 ring-orange-200", paid: "bg-emerald-50 text-emerald-700 ring-emerald-200", cancelled: "bg-red-50 text-red-700 ring-red-200", expired: "bg-gray-100 text-gray-700 ring-gray-200", refunded: "bg-violet-50 text-violet-700 ring-violet-200" };
  const Icon = normalized === "delivered" ? CheckCircle2 : normalized === "shipped" ? Truck : Clock;
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${styles[normalized] || styles.pending}`}><Icon size={12} />{displayStatus(status)}</span>;
}

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  color,
  trend,
  trendText,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ElementType;
  color: string;
  trend?: string;
  trendText?: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#eee8df] bg-white p-5 sm:p-6">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-[#827b72]">{title}</p>
          <h3 className="mt-3 text-2xl font-bold tracking-tight text-[#24211d] sm:text-[28px]">
            {value}
          </h3>
        </div>

        <div
          className={`flex h-12 w-12 items-center justify-center rounded-xl ${color}`}
        >
          <Icon size={22} strokeWidth={2} />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        {trend ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
            <ArrowUpRight size={14} />
            {trend}
          </span>
        ) : (
          <span className="text-xs text-[#969087]">{subtitle}</span>
        )}

        {trendText && (
          <span className="text-xs text-[#969087]">{trendText}</span>
        )}
      </div>

      <div className="absolute -bottom-8 -right-8 h-24 w-24 rounded-full bg-[#f39800]/[0.04] transition-transform group-hover:scale-150" />
    </div>
  );
}

function SalesChart({ period, items }: { period: string; items: SellerOrderItem[] }) {
  const days = period === "7D" ? 7 : period === "30D" ? 30 : period === "90D" ? 90 : 365;
  const bucketCount = period === "7D" ? 7 : period === "30D" ? 10 : 12;
  const now = new Date(); const start = new Date(now); start.setDate(start.getDate() - days + 1);
  const buckets = new Array(bucketCount).fill(0) as number[];
  for (const item of items) {
    if (!isSellerSaleItem(item)) continue;
    const date = new Date(item.created_at); if (Number.isNaN(date.getTime()) || date < start || date > now) continue;
    const index = period === "1Y" ? Math.min(11, Math.max(0, (date.getFullYear() - start.getFullYear()) * 12 + date.getMonth() - start.getMonth())) : Math.min(bucketCount - 1, Math.max(0, Math.floor((Math.floor((date.getTime() - start.getTime()) / 86400000) / days) * bucketCount)));
    buckets[index] += Number(item.seller_amount ?? 0);
  }
  const maximum = Math.max(1, ...buckets); const values = buckets.map(value => Math.round(value / maximum * 95));
  const points = values.map((value,index) => `${40+(index*700)/Math.max(1,values.length-1)},${190-value*1.6}`).join(" ");
  const first = points.split(" ")[0]; const total = buckets.reduce((sum,value)=>sum+value,0);
  return <div className="mt-6"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><p className="text-2xl font-bold text-[#24211d]">{sellerMoney(total)}</p><p className="mt-1 text-xs text-[#969087]">Thamani ya oda zilizolipiwa katika kipindi hiki</p></div><div className="flex items-center gap-2 text-xs text-[#827b72]"><span className="h-2.5 w-2.5 rounded-full bg-[#e79508]" />Sales</div></div><div className="overflow-hidden"><svg viewBox="0 0 780 230" className="w-full" preserveAspectRatio="none">{[30,70,110,150,190].map(y=><line key={y} x1="40" y1={y} x2="740" y2={y} stroke="#f0ece6" strokeDasharray="4 5" />)}<defs><linearGradient id="premiumArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#e79508" stopOpacity=".2" /><stop offset="100%" stopColor="#e79508" stopOpacity="0" /></linearGradient></defs>{total>0&&<polygon points={`${first} ${points} 740,210 40,210`} fill="url(#premiumArea)" />}{total>0&&<polyline points={points} fill="none" stroke="#e79508" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}{total>0&&values.map((value,index)=><circle key={index} cx={40+(index*700)/Math.max(1,values.length-1)} cy={190-value*1.6} r="4" fill="#e79508" stroke="#fff" strokeWidth="2" />)}<text x="40" y="225" fontSize="11" fill="#969087">Start</text><text x="370" y="225" fontSize="11" fill="#969087">Mid-period</text><text x="700" y="225" fontSize="11" fill="#969087">Today</text></svg>{total===0&&<p className="pb-3 text-center text-xs text-[#969087]">Hakuna mauzo yaliyolipiwa katika kipindi hiki.</p>}</div></div>;
}

export default function SellerDashboard() {
  const router = useRouter();
  const [activeMenu, setActiveMenu] = useState("Dashboard");
  const [period, setPeriod] = useState("30D");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [orderItems, setOrderItems] = useState<SellerOrderItem[]>([]);
  const [productCount, setProductCount] = useState(0);
  const [activeProductCount, setActiveProductCount] = useState(0);
  const [notifications, setNotifications] = useState<SellerNotification[]>([]);
  const [sellerBusinessName, setSellerBusinessName] = useState("");
  const [sellerDisplayName, setSellerDisplayName] = useState("Seller");
  const [buyerRoleActive, setBuyerRoleActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login"); return; }
        const [productsResult, orderRows, notificationResult, applicationResult, accountAccessResult] = await Promise.all([
          supabase.from("products").select("id, is_active, status, moderation_status, stock").eq("seller_id", user.id),
          fetchSellerOrderItems(),
          supabase.from("notifications").select("id, title, message, is_read, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(5),
          supabase.from("seller_applications").select("business_name").eq("user_id", user.id).maybeSingle(),
          supabase.rpc("account_my_access_v1"),
        ]);
        if (productsResult.error) throw productsResult.error;
        if (!active) return;
        const products = productsResult.data ?? [];
        setProductCount(products.length);
        setActiveProductCount(products.filter(product => product.is_active === true && product.status === "active" && product.moderation_status === "approved" && Number(product.stock ?? 0) > 0).length);
        setOrderItems(orderRows);
        if (notificationResult.error) console.error("Seller notifications could not load:", notificationResult.error.message);
        else setNotifications((notificationResult.data ?? []) as SellerNotification[]);
        if (applicationResult.error) console.error("Seller profile could not load:", applicationResult.error.message);
        else setSellerBusinessName(applicationResult.data?.business_name ?? "");
        if (accountAccessResult.error) console.error("Account roles could not load:", accountAccessResult.error.message);
        else {
          const accountData = accountAccessResult.data as { roles?: unknown } | null;
          setBuyerRoleActive(Array.isArray(accountData?.roles) && accountData.roles.includes("buyer"));
        }
        const fullName = String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? "").trim();
        if (fullName) setSellerDisplayName(fullName.split(/\s+/)[0]);
      } catch (cause) {
        if (active) setLoadError(cause instanceof Error ? cause.message : "Imeshindikana kupakia taarifa za dashboard.");
      } finally { if (active) setLoading(false); }
    }
    void loadDashboard();
    return () => { active = false; };
  }, [router]);
  const paidItems = orderItems.filter(item => isSellerSaleItem(item));
  const deliveredEarnings = orderItems.filter(item => item.status === "delivered" && isSellerSaleItem(item)).reduce((sum,item)=>sum+Number(item.seller_amount??0),0);
  const orderCount = new Set(paidItems.map(item=>item.order_id)).size;
  const completedCount = orderItems.filter(item=>item.status==="delivered").length;
  const averageOrder = orderCount>0 ? paidItems.reduce((sum,item)=>sum+Number(item.seller_amount??0),0)/orderCount : 0;
  const recentOrders = orderItems.slice(0,5);
  const unreadNotifications = notifications.filter(item=>!item.is_read).length;
  function submitDashboardSearch(event: React.KeyboardEvent<HTMLInputElement>) {
    if(event.key!=="Enter"||!searchTerm.trim()) return;
    const query=searchTerm.trim().toLowerCase();
    const aliases: Record<string,string>={product:"/seller/products",bidhaa:"/seller/products",order:"/seller/orders",oda:"/seller/orders",sales:"/seller/sales",earnings:"/seller/sales",mapato:"/seller/sales",delivery:"/seller/delivery",usafirishaji:"/seller/delivery",analytics:"/seller/analytics",takwimu:"/seller/analytics",payout:"/seller/payouts",premium:"/seller/premium",malipo:"/seller/payouts",settings:"/seller/settings",profile:"/seller/settings",wasifu:"/seller/settings"};
    const match=Object.entries(aliases).find(([key])=>query.includes(key));
    const menuMatch=menuItems.find(item=>item.name.toLowerCase().includes(query));
    const destination=match?.[1]??menuMatch?.href;
    if(destination) router.push(destination);
  }
  return (
    <main className="min-h-screen bg-[#f7f7f5] text-[#24211d]">
      <div className="flex min-h-screen">
        {/* SIDEBAR */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex h-dvh max-h-dvh w-[270px] flex-col overflow-hidden bg-[#211f1c] text-white transition-transform duration-300 overscroll-y-contain lg:sticky lg:top-0 lg:h-dvh lg:max-h-dvh lg:translate-x-0 ${
            mobileMenu ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          {/* BRAND */}
          <div className="flex h-[88px] items-center gap-3 border-b border-white/[0.07] px-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#e79508] text-[#211f1c]">
              <ShoppingBag size={23} strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-[19px] font-black tracking-[-0.7px]">
                <span className="text-[#e79508]">SELBU</span>
                <span className="ml-1 text-white">MARKET</span>
              </div>
              <p className="mt-1 text-[10px] font-medium uppercase tracking-[2px] text-white/40">
                Seller workspace
              </p>
            </div>
          </div>

          {/* SELLER MINI PROFILE */}
          <Link href="/seller/settings" className="mx-4 mt-5 flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] p-3 transition hover:bg-white/[0.07]">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e79508]/15 text-[#e79508]">
              <Store size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {sellerBusinessName || "My Business"}
              </p>
              <p className="mt-1 text-xs text-white/40">Seller account</p>
            </div>
            <ChevronDown size={15} className="text-white/40" />
          </Link>

          <div className="px-5 pb-2 pt-7 text-[10px] font-bold uppercase tracking-[1.8px] text-white/35">
            Workspace
          </div>

          {/* MENU */}
          <nav aria-label="Seller navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-y-contain px-3 pb-4 touch-pan-y">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = activeMenu === item.name;

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => {
                    setActiveMenu(item.name);
                    setMobileMenu(false);
                  }}
                  className={`group relative flex items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-medium transition-all duration-200 ${
                    active
                      ? "bg-[#e79508] text-[#211f1c] shadow-[0_5px_18px_rgba(231,149,8,0.18)]"
                      : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <Icon
                    size={18}
                    strokeWidth={active ? 2.4 : 1.8}
                    className={active ? "" : "transition group-hover:translate-x-0.5"}
                  />
                  <span className="flex-1">{item.name}</span>

                  {item.name === "Orders" && <span className={`rounded-md px-1.5 py-0.5 text-[10px] ${active ? "bg-[#211f1c]/15 text-[#211f1c]" : "bg-white/10 text-white/70"}`}>{loading ? "…" : orderCount}</span>}

                  {active && <ChevronRight size={15} />}
                </Link>
              );
            })}
          </nav>

          {/* HELP */}
          <div className="mx-4 mb-4 rounded-xl border border-white/[0.08] bg-gradient-to-br from-white/[0.06] to-transparent p-4">
            <div className="flex items-center gap-2 text-[#e79508]">
              <Sparkles size={16} />
              <span className="text-xs font-bold">Seller Support</span>
            </div>
            <p className="mt-2 text-xs leading-5 text-white/50">
              Need assistance managing your business?
            </p>
            <Link
              href="/account/support"
              className="mt-3 flex items-center gap-1 text-xs font-semibold text-white/80 transition hover:text-[#e79508]"
            >
              Visit Help Center <ArrowRight size={13} />
            </Link>
          </div>

          {/* SIDEBAR FOOTER */}
          <div className="border-t border-white/[0.07] p-4">
            <Link href="/" className="mb-2 flex items-center gap-3 rounded-xl p-2 text-white/60 transition hover:bg-white/[0.05] hover:text-[#e79508]">
              <Store size={17} />
              <span className="text-xs font-medium">Go to Marketplace</span>
            </Link>
            {buyerRoleActive ? (
              <AccountModeButton mode="buyer" href="/account" className="mb-2 flex w-full items-center gap-3 rounded-xl p-2 text-left text-white/60 transition hover:bg-white/[0.05] hover:text-[#e79508]">
                <ShoppingBag size={17} />
                <span className="text-xs font-medium">Buyer Dashboard</span>
              </AccountModeButton>
            ) : (
              <Link href="/become-buyer" className="mb-2 flex items-center gap-3 rounded-xl p-2 text-white/60 transition hover:bg-white/[0.05] hover:text-[#e79508]">
                <ShoppingBag size={17} />
                <span className="text-xs font-medium">Become a Buyer</span>
              </Link>
            )}
            <Link
              href="/seller/settings"
              className="flex items-center gap-3 rounded-xl p-2 text-white/60 transition hover:bg-white/[0.05] hover:text-white"
            >
              <Settings size={17} />
              <span className="text-xs font-medium">Account Settings</span>
            </Link>
            <p className="mt-3 px-2 text-[10px] text-white/25">
              SELBU MARKET © 2026
            </p>
          </div>
        </aside>

        {/* MAIN */}
        <section className="min-w-0 flex-1">
          {/* TOPBAR */}
          <header className="sticky top-0 z-30 flex h-[76px] items-center gap-3 border-b border-[#eae8e2] bg-white/90 px-4 backdrop-blur-xl sm:px-7">
            <button
              onClick={() => setMobileMenu(!mobileMenu)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#5e5850] hover:bg-[#f5f2ed] lg:hidden"
              aria-label="Toggle menu"
            >
              {mobileMenu ? <X size={20} /> : <Menu size={20} />}
            </button>

            <div className="hidden items-center gap-2 text-sm text-[#99938a] lg:flex">
              <LayoutDashboard size={16} />
              <span>/</span>
              <span className="font-semibold text-[#24211d]">Dashboard</span>
            </div>

            <div className="relative ml-auto hidden w-full max-w-[310px] md:block">
              <Search
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#99938a]"
              />
              <input
                placeholder="Search dashboard sections..."
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                onKeyDown={submitDashboardSearch}
                className="h-10 w-full rounded-xl border border-[#ece9e3] bg-[#f9f9f7] pl-10 pr-4 text-sm outline-none transition focus:border-[#e79508] focus:bg-white focus:ring-2 focus:ring-[#e79508]/10"
              />
              <span className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-[#e6e2dc] px-1.5 py-0.5 text-[10px] text-[#aaa39a] xl:block">
                ⌘ K
              </span>
            </div>

            {/* NOTIFICATIONS */}
            <div className="relative">
              <button
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[#686158] transition hover:bg-[#f5f2ed]"
                aria-label="Notifications"
              >
                <Bell size={19} />
                {unreadNotifications > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white bg-[#e79508]" />}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 top-12 z-50 w-[290px] rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xl">
                  <h3 className="font-bold">Notifications</h3>
                  {notifications.length === 0 ? <p className="mt-3 text-sm text-[#827b72]">Hakuna taarifa mpya zilizopatikana.</p> : <div className="mt-3 max-h-72 space-y-3 overflow-y-auto">{notifications.map(item => <div key={item.id} className="border-t border-[#f0ede8] pt-3"><p className="text-sm font-semibold text-[#24211d]">{item.title}</p><p className="mt-1 text-xs leading-5 text-[#827b72]">{item.message}</p><p className="mt-1 text-[10px] text-[#aaa39a]">{new Date(item.created_at).toLocaleString("sw-TZ")}</p></div>)}</div>}
                </div>
              )}
            </div>

            <div className="hidden h-8 w-px bg-[#eae8e2] sm:block" />

            <div className="hidden items-center gap-2 xl:flex">
              <Link href="/" className="rounded-xl border border-[#eae8e2] px-3 py-2 text-xs font-semibold text-[#5e5850] transition hover:border-[#e79508] hover:text-[#a66a00]">
                Go to Marketplace
              </Link>
              {buyerRoleActive ? (
                <AccountModeButton mode="buyer" href="/account" className="rounded-xl bg-[#fff3dc] px-3 py-2 text-xs font-bold text-[#8b5b09] hover:bg-[#ffe8bb]">
                  Buyer Dashboard
                </AccountModeButton>
              ) : (
                <Link href="/become-buyer" className="rounded-xl bg-[#e79508] px-3 py-2 text-xs font-bold text-white hover:bg-[#cf8100]">
                  Become a Buyer
                </Link>
              )}
            </div>

            {/* PROFILE */}
            <Link href="/seller/settings" className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-[#f5f2ed]">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f5e6cd] text-[#a46b12]">
                <Store size={17} />
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold">Seller Account</p>
                <p className="mt-0.5 text-[10px] text-[#99938a]">My Store</p>
              </div>
              <ChevronDown size={15} className="hidden text-[#99938a] sm:block" />
            </Link>
          </header>

          {/* CONTENT */}
          <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
            {loadError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Imeshindikana kupakia baadhi ya taarifa za dashboard: {loadError}</div>}
            {/* WELCOME */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-[#99938a]">
                  <CalendarDays size={14} />
                  Seller Overview
                </div>
                <h1 className="text-2xl font-bold tracking-tight sm:text-[30px]">
                  Welcome back, {sellerDisplayName}
                  <span className="ml-2">👋</span>
                </h1>
                <p className="mt-2 text-sm text-[#827b72]">
                  Here&apos;s what&apos;s happening with your business today.
                </p>
              </div>

              <Link
                href="/seller/products/new"
                className="inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-4 py-3 text-sm font-semibold text-[#211f1c] shadow-sm transition hover:bg-[#f4a91c] hover:shadow-md"
              >
                <Plus size={17} />
                Add New Product
              </Link>
            </div>

            {/* PAYMENT METHODS — primary dashboard shortcut; the sidebar keeps its own route link. */}
            <section
              aria-labelledby="seller-payment-methods-title"
              className="rounded-2xl border border-[#ead8b8] bg-gradient-to-r from-[#fff8eb] via-white to-[#fffdf8] p-4 shadow-[0_3px_12px_rgba(36,33,29,0.04)] sm:p-5"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e79508]/15 text-[#a96d00]">
                    <CreditCard size={21} />
                  </span>
                  <div className="min-w-0">
                    <h2 id="seller-payment-methods-title" className="text-base font-extrabold text-[#29251f] sm:text-lg">
                      Add Payment Method
                    </h2>
                    <p className="mt-1 max-w-2xl text-xs leading-5 text-[#786f63] sm:text-sm">
                      Weka au simamia akaunti yako ya benki na Mobile Money kwa ajili ya kupokea malipo ya biashara yako.
                    </p>
                  </div>
                </div>
                <Link
                  href="/seller/settings/payment-methods"
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-[#211f1c] shadow-sm transition hover:bg-[#f4a91c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e79508] focus-visible:ring-offset-2"
                >
                  <CreditCard size={16} />
                  Add Payment Method
                  <ArrowRight size={15} />
                </Link>
              </div>
            </section>

            {/* STATS */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Delivered Earnings" value={loading ? "..." : sellerMoney(deliveredEarnings)} subtitle="Bidhaa ambazo mnunuzi amethibitisha kupokea" icon={CircleDollarSign} color="bg-emerald-50 text-emerald-700" />

              <StatCard title="Paid Orders" value={loading ? "..." : String(orderCount)} subtitle="Oda zenye malipo yaliyothibitishwa" icon={ShoppingBag} color="bg-blue-50 text-blue-700" />

              <StatCard title="Products Posted" value={loading ? "..." : String(productCount)} subtitle={loading ? "Inapakia bidhaa" : `${activeProductCount} live listings`} icon={Boxes} color="bg-amber-50 text-amber-700" />

              <StatCard title="Payout Status" value="Not connected" subtitle="Payment provider haijaunganishwa" icon={Wallet} color="bg-violet-50 text-violet-700" />
            </div>

            {/* ANALYTICS */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.8fr)]">
              {/* SALES OVERVIEW */}
              <div className="rounded-2xl border border-[#eae8e2] bg-white p-5 shadow-[0_2px_8px_rgba(20,20,20,0.02)] sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold">Sales Overview</h2>
                    <p className="mt-1 text-xs text-[#99938a]">
                      Monitor your revenue performance
                    </p>
                  </div>

                  <div className="flex rounded-lg border border-[#eae8e2] bg-[#fafaf8] p-1">
                    {["7D", "30D", "90D", "1Y"].map((item) => (
                      <button
                        key={item}
                        onClick={() => setPeriod(item)}
                        className={`rounded-md px-3 py-1.5 text-[11px] font-semibold transition ${
                          period === item
                            ? "bg-[#e79508] text-[#211f1c] shadow-sm"
                            : "text-[#827b72] hover:bg-white"
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>

                <SalesChart period={period} items={orderItems} />

                <div className="mt-4 flex flex-wrap gap-5 border-t border-[#f0ede8] pt-4">
                  <div>
                    <p className="text-[11px] text-[#99938a]">Orders</p>
                    <p className="mt-1 text-sm font-bold">{loading ? "..." : orderCount}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#99938a]">Average Order</p>
                    <p className="mt-1 text-sm font-bold">{loading ? "..." : sellerMoney(averageOrder)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#99938a]">Completed Sales</p>
                    <p className="mt-1 text-sm font-bold">{loading ? "..." : completedCount}</p>
                  </div>
                </div>
              </div>

              {/* BUSINESS HEALTH */}
              <div className="relative overflow-hidden rounded-2xl bg-[#24211d] p-6 text-white shadow-sm">
                <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full border-[30px] border-[#e79508]/[0.07]" />
                <div className="absolute -right-5 -top-5 h-36 w-36 rounded-full border border-[#e79508]/10" />

                <div className="relative">
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e79508]/15 text-[#e79508]">
                      <TrendingUp size={20} />
                    </div>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] text-white/50">
                      Business insights
                    </span>
                  </div>

                  <h2 className="mt-6 text-xl font-bold leading-7">
                    Build your business
                    <br />
                    with confidence.
                  </h2>

                  <p className="mt-3 text-sm leading-6 text-white/50">
                    Your business insights and performance indicators will
                    appear here as you start receiving orders.
                  </p>

                  <div className="mt-6 space-y-3">
                    <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.04] p-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e79508]/10 text-[#e79508]">
                        <Package size={16} />
                      </div>
                      <div>
                        <p className="text-xs font-semibold">Product visibility</p>
                        <p className="mt-1 text-[10px] text-white/40">
                          Add products to reach customers
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.04] p-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                        <ShieldCheck size={16} />
                      </div>
                      <div>
                        <p className="text-xs font-semibold">Secure transactions</p>
                        <p className="mt-1 text-[10px] text-white/40">
                          Orders are managed within the marketplace
                        </p>
                      </div>
                    </div>
                  </div>

                  <Link
                    href="/seller/analytics"
                    className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-[#e79508] py-3 text-xs font-bold text-[#211f1c] transition hover:bg-[#f4a91c]"
                  >
                    Explore Analytics
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
            </div>

            {/* ORDERS & QUICK ACTIONS */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.8fr)]">
              {/* RECENT ORDERS */}
              <div className="overflow-hidden rounded-2xl border border-[#eae8e2] bg-white shadow-[0_2px_8px_rgba(20,20,20,0.02)]">
                <div className="flex items-center justify-between border-b border-[#f0ede8] px-5 py-5 sm:px-6">
                  <div>
                    <h2 className="text-base font-bold">Recent Orders</h2>
                    <p className="mt-1 text-xs text-[#99938a]">
                      Your latest customer orders
                    </p>
                  </div>
                  <Link
                    href="/seller/orders"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#a66c09] hover:text-[#e79508]"
                  >
                    View all <ArrowRight size={14} />
                  </Link>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left">
                    <thead className="bg-[#fafaf8]">
                      <tr className="text-[10px] font-semibold uppercase tracking-[1px] text-[#99938a]">
                        <th className="px-5 py-3">Order</th>
                        <th className="px-4 py-3">Product</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3"></th>
                      </tr>
                    </thead>

                    <tbody>
                      {loading ? <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-[#99938a]">Inapakia oda zako...</td></tr> : loadError ? <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-red-600">Imeshindikana kupakia oda.</td></tr> : recentOrders.length===0 ? <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-[#99938a]">Bado hujapokea oda. Oda halisi zitaonekana hapa.</td></tr> : recentOrders.map(order => (
                        <tr key={order.id} className="border-t border-[#f1eee9] transition hover:bg-[#fcfbf9]">
                          <td className="px-5 py-4"><span className="text-xs font-semibold text-[#a66c09]">{order.order?.order_number || "—"}</span></td>
                          <td className="px-4 py-4"><div className="flex items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f5eee4] text-[#a66c09]"><Package size={18} /></div><div><p className="text-xs font-semibold text-[#24211d]">{order.product_name}</p><p className="mt-1 text-[10px] text-[#99938a]">Qty: {order.quantity}</p></div></div></td>
                          <td className="px-4 py-4 text-xs font-semibold">{sellerMoney(Number(order.seller_amount ?? 0))}</td>
                          <td className="px-4 py-4"><StatusBadge status={order.status || order.order?.status || "pending"} /></td>
                          <td className="px-4 py-4 text-[10px] text-[#99938a]">{new Date(order.created_at).toLocaleDateString("sw-TZ")}</td>
                          <td className="px-4 py-4"><Link href="/seller/orders" aria-label="Angalia oda" className="rounded-lg p-1.5 text-[#99938a] hover:bg-[#f5f2ed] hover:text-[#24211d]"><ArrowRight size={17} /></Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="border-t border-[#f0ede8] px-5 py-3 text-center text-[10px] text-[#99938a]">Taarifa za oda zinaonyeshwa kutoka kwenye database ya SELBU MARKET.</div>
              </div>

              {/* QUICK ACTIONS */}
              <div className="rounded-2xl border border-[#eae8e2] bg-white p-5 shadow-[0_2px_8px_rgba(20,20,20,0.02)] sm:p-6">
                <div>
                  <h2 className="text-base font-bold">Quick Actions</h2>
                  <p className="mt-1 text-xs text-[#99938a]">
                    Manage your business faster
                  </p>
                </div>

                <div className="mt-5 space-y-3">
                  <Link
                    href="/seller/products/new"
                    className="group flex items-center gap-3 rounded-xl border border-[#f0d9ad] bg-[#fff8eb] p-3.5 transition hover:border-[#e79508] hover:bg-[#fff2d9]"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e79508] text-[#211f1c]">
                      <Plus size={20} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold">Post New Product</p>
                      <p className="mt-1 text-[10px] text-[#99938a]">
                        Add products to your marketplace
                      </p>
                    </div>
                    <ChevronRight
                      size={17}
                      className="text-[#99938a] transition group-hover:translate-x-1 group-hover:text-[#e79508]"
                    />
                  </Link>

                  <Link
                    href="/seller/products"
                    className="group flex items-center gap-3 rounded-xl border border-[#eeece7] p-3.5 transition hover:border-[#d8c8ad] hover:bg-[#fafaf8]"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f1eee8] text-[#625f58]">
                      <Package size={19} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold">Manage Products</p>
                      <p className="mt-1 text-[10px] text-[#99938a]">
                        Edit listings and inventory
                      </p>
                    </div>
                    <ChevronRight size={17} className="text-[#99938a]" />
                  </Link>

                  <Link
                    href="/seller/delivery"
                    className="group flex items-center gap-3 rounded-xl border border-[#eeece7] p-3.5 transition hover:border-[#d8c8ad] hover:bg-[#fafaf8]"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <Truck size={19} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold">Track Deliveries</p>
                      <p className="mt-1 text-[10px] text-[#99938a]">
                        Monitor order fulfilment
                      </p>
                    </div>
                    <ChevronRight size={17} className="text-[#99938a]" />
                  </Link>

                  <Link
                    href="/seller/payouts"
                    className="group flex items-center gap-3 rounded-xl border border-[#eeece7] p-3.5 transition hover:border-[#d8c8ad] hover:bg-[#fafaf8]"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                      <CreditCard size={19} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold">Payouts</p>
                      <p className="mt-1 text-[10px] text-[#99938a]">
                        View your payment history
                      </p>
                    </div>
                    <ChevronRight size={17} className="text-[#99938a]" />
                  </Link>
                </div>

                {/* PAYOUT SUMMARY */}
                <div className="mt-5 rounded-xl bg-[#f7f7f5] p-4">
                  <div className="flex items-center gap-2 text-[#827b72]">
                    <Wallet size={15} />
                    <span className="text-[11px] font-medium">
                      Available for payout
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-bold">Not connected</p>
                  <p className="mt-1 text-[10px] text-[#99938a]">Payouts hazijaanzishwa hadi provider aunganishwe</p>
                </div>
              </div>
            </div>

            {/* FOOTER */}
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eae8e2] py-5">
              <p className="text-[11px] text-[#99938a]">
                © 2026 SELBU MARKET · Seller Center
              </p>
              <div className="flex gap-4 text-[11px] text-[#99938a]">
                <Link href="/account/support" className="hover:text-[#a66c09]">Help Center</Link>
              </div>
            </footer>
          </div>
        </section>
      </div>

      {/* MOBILE OVERLAY */}
      {mobileMenu && (
        <button
          onClick={() => setMobileMenu(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] lg:hidden"
          aria-label="Close sidebar"
        />
      )}
    </main>
  );
}
