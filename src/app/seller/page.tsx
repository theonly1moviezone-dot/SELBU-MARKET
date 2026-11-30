
"use client";

import Link from "next/link";
import { useState } from "react";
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
  ArrowDownRight,
  Eye,
  Clock,
  CheckCircle2,
  CircleDollarSign,
  Boxes,
  TrendingUp,
  CalendarDays,
  MoreHorizontal,
  Sparkles,
  CreditCard,
  ArrowRight,
  Store,
  ShieldCheck,
  Activity,
} from "lucide-react";

const menuItems = [
  { name: "Dashboard", icon: LayoutDashboard, href: "/seller" },
  { name: "Post Product", icon: Plus, href: "/seller/products/new" },
  { name: "My Products", icon: Package, href: "/seller/products" },
  { name: "Orders", icon: ShoppingBag, href: "/seller/orders" },
  { name: "Sales & Earnings", icon: ChartNoAxesCombined, href: "/seller/sales" },
  { name: "Delivery Tracking", icon: Truck, href: "/seller/delivery" },
  { name: "Business Analytics", icon: Activity, href: "/seller/analytics" },
  { name: "Payouts", icon: Wallet, href: "/seller/payouts" },
];

const demoOrders = [
  {
    id: "#CM-2048",
    product: "Premium Sneakers",
    category: "Fashion",
    price: "TSh 89,000",
    status: "Processing",
    date: "Today, 10:42 AM",
    color: "bg-[#f5eee4]",
    emoji: "👟",
  },
  {
    id: "#CM-2047",
    product: "Classic Leather Bag",
    category: "Accessories",
    price: "TSh 120,000",
    status: "Shipped",
    date: "Yesterday, 4:18 PM",
    color: "bg-[#f4e9e2]",
    emoji: "👜",
  },
  {
    id: "#CM-2046",
    product: "Smart Watch Series",
    category: "Electronics",
    price: "TSh 220,000",
    status: "Delivered",
    date: "Nov 26, 1:32 PM",
    color: "bg-[#eaf0ed]",
    emoji: "⌚",
  },
];

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Processing: "bg-amber-50 text-amber-700 ring-amber-200",
    Shipped: "bg-blue-50 text-blue-700 ring-blue-200",
    Delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    Pending: "bg-orange-50 text-orange-700 ring-orange-200",
  };

  const Icon =
    status === "Delivered"
      ? CheckCircle2
      : status === "Shipped"
        ? Truck
        : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${
        styles[status] || styles.Pending
      }`}
    >
      <Icon size={12} />
      {status}
    </span>
  );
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
    <div className="group relative overflow-hidden rounded-2xl border border-[#eee8df] bg-white p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[#f1c67c] hover:shadow-[0_12px_30px_rgba(40,30,10,0.06)] sm:p-6">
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

function SalesChart({ period }: { period: string }) {
  const chartValues: Record<string, number[]> = {
    "7D": [30, 55, 43, 75, 62, 86, 70],
    "30D": [25, 35, 29, 49, 43, 61, 54, 77, 65, 90],
    "90D": [20, 40, 32, 55, 47, 70, 62, 84, 75, 95],
    "1Y": [25, 32, 45, 38, 55, 64, 50, 73, 65, 90, 80, 98],
  };

  const values = chartValues[period] || chartValues["30D"];
  const points = values
    .map((value, index) => {
      const x = 40 + (index * 700) / (values.length - 1);
      const y = 190 - value * 1.6;
      return `${x},${y}`;
    })
    .join(" ");

  const first = points.split(" ")[0];
  const last = points.split(" ").at(-1);

  return (
    <div className="mt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-2xl font-bold text-[#24211d]">TSh 0</p>
          <p className="mt-1 text-xs text-[#969087]">
            Total sales for selected period
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#827b72]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#e79508]" />
          Sales
        </div>
      </div>

      <div className="overflow-hidden">
        <svg
          viewBox="0 0 780 230"
          className="w-full"
          preserveAspectRatio="none"
        >
          {[30, 70, 110, 150, 190].map((y) => (
            <line
              key={y}
              x1="40"
              y1={y}
              x2="740"
              y2={y}
              stroke="#f0ece6"
              strokeDasharray="4 5"
            />
          ))}

          <defs>
            <linearGradient id="premiumArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e79508" stopOpacity=".2" />
              <stop offset="100%" stopColor="#e79508" stopOpacity="0" />
            </linearGradient>
          </defs>

          <polygon
            points={`${first} ${points} 740,210 40,210`}
            fill="url(#premiumArea)"
          />

          <polyline
            points={points}
            fill="none"
            stroke="#e79508"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {values.map((value, index) => {
            const x = 40 + (index * 700) / (values.length - 1);
            const y = 190 - value * 1.6;

            return (
              <circle
                key={index}
                cx={x}
                cy={y}
                r="4"
                fill="#e79508"
                stroke="#ffffff"
                strokeWidth="2"
              />
            );
          })}

          <text x="40" y="225" fontSize="11" fill="#969087">
            Start
          </text>
          <text x="370" y="225" fontSize="11" fill="#969087">
            Mid-period
          </text>
          <text x="700" y="225" fontSize="11" fill="#969087">
            Today
          </text>
        </svg>
      </div>
    </div>
  );
}

export default function SellerDashboard() {
  const [activeMenu, setActiveMenu] = useState("Dashboard");
  const [period, setPeriod] = useState("30D");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  return (
    <main className="min-h-screen bg-[#f7f7f5] text-[#24211d]">
      <div className="flex min-h-screen">
        {/* SIDEBAR */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-[270px] flex-col bg-[#211f1c] text-white transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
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
          <div className="mx-4 mt-5 flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.04] p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e79508]/15 text-[#e79508]">
              <Store size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                My Business
              </p>
              <p className="mt-1 text-xs text-white/40">Seller account</p>
            </div>
            <ChevronDown size={15} className="text-white/40" />
          </div>

          <div className="px-5 pb-2 pt-7 text-[10px] font-bold uppercase tracking-[1.8px] text-white/35">
            Workspace
          </div>

          {/* MENU */}
          <nav className="flex-1 space-y-1 px-3">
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

                  {item.name === "Orders" && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                        active
                          ? "bg-[#211f1c]/15 text-[#211f1c]"
                          : "bg-white/10 text-white/70"
                      }`}
                    >
                      0
                    </span>
                  )}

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
              href="/help"
              className="mt-3 flex items-center gap-1 text-xs font-semibold text-white/80 transition hover:text-[#e79508]"
            >
              Visit Help Center <ArrowRight size={13} />
            </Link>
          </div>

          {/* SIDEBAR FOOTER */}
          <div className="border-t border-white/[0.07] p-4">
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
                placeholder="Search anything..."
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
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white bg-[#e79508]" />
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 top-12 z-50 w-[290px] rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xl">
                  <h3 className="font-bold">Notifications</h3>
                  <p className="mt-3 text-sm text-[#827b72]">
                    You&apos;re all caught up. New order notifications will appear here.
                  </p>
                </div>
              )}
            </div>

            <div className="hidden h-8 w-px bg-[#eae8e2] sm:block" />

            {/* PROFILE */}
            <button className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-[#f5f2ed]">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f5e6cd] text-[#a46b12]">
                <Store size={17} />
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold">Seller Account</p>
                <p className="mt-0.5 text-[10px] text-[#99938a]">My Store</p>
              </div>
              <ChevronDown size={15} className="hidden text-[#99938a] sm:block" />
            </button>
          </header>

          {/* CONTENT */}
          <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
            {/* WELCOME */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-[#99938a]">
                  <CalendarDays size={14} />
                  Seller Overview
                </div>
                <h1 className="text-2xl font-bold tracking-tight sm:text-[30px]">
                  Welcome back, Seller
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

            {/* STATS */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                title="Your Earnings"
                value="TSh 0"
                subtitle="From completed orders"
                icon={CircleDollarSign}
                color="bg-emerald-50 text-emerald-700"
                trend="0%"
                trendText="vs last period"
              />

              <StatCard
                title="Total Orders"
                value="0"
                subtitle="Orders received"
                icon={ShoppingBag}
                color="bg-blue-50 text-blue-700"
                trend="0%"
                trendText="vs last period"
              />

              <StatCard
                title="Products Posted"
                value="0"
                subtitle="Active listings"
                icon={Boxes}
                color="bg-amber-50 text-amber-700"
                trend="0%"
                trendText="vs last period"
              />

              <StatCard
                title="Pending Payout"
                value="TSh 0"
                subtitle="Awaiting settlement"
                icon={Wallet}
                color="bg-violet-50 text-violet-700"
              />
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

                <SalesChart period={period} />

                <div className="mt-4 flex flex-wrap gap-5 border-t border-[#f0ede8] pt-4">
                  <div>
                    <p className="text-[11px] text-[#99938a]">Orders</p>
                    <p className="mt-1 text-sm font-bold">0</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#99938a]">Average Order</p>
                    <p className="mt-1 text-sm font-bold">TSh 0</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#99938a]">Completed Sales</p>
                    <p className="mt-1 text-sm font-bold">0</p>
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
                      {demoOrders.map((order) => (
                        <tr
                          key={order.id}
                          className="border-t border-[#f1eee9] transition hover:bg-[#fcfbf9]"
                        >
                          <td className="px-5 py-4">
                            <span className="text-xs font-semibold text-[#a66c09]">
                              {order.id}
                            </span>
                          </td>

                          <td className="px-4 py-4">
                            <div className="flex items-center gap-3">
                              <div
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${order.color} text-xl`}
                              >
                                {order.emoji}
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-[#24211d]">
                                  {order.product}
                                </p>
                                <p className="mt-1 text-[10px] text-[#99938a]">
                                  {order.category}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-4 text-xs font-semibold">
                            {order.price}
                          </td>

                          <td className="px-4 py-4">
                            <StatusBadge status={order.status} />
                          </td>

                          <td className="px-4 py-4 text-[10px] text-[#99938a]">
                            {order.date}
                          </td>

                          <td className="px-4 py-4">
                            <button
                              className="rounded-lg p-1.5 text-[#99938a] hover:bg-[#f5f2ed] hover:text-[#24211d]"
                              aria-label="Order options"
                            >
                              <MoreHorizontal size={17} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="border-t border-[#f0ede8] px-5 py-3 text-center text-[10px] text-[#99938a]">
                  Sample preview — real orders will appear here when connected.
                </div>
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
                  <p className="mt-2 text-xl font-bold">TSh 0</p>
                  <p className="mt-1 text-[10px] text-[#99938a]">
                    Your cleared earnings
                  </p>
                </div>
              </div>
            </div>

            {/* FOOTER */}
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eae8e2] py-5">
              <p className="text-[11px] text-[#99938a]">
                © 2026 SELBU MARKET · Seller Center
              </p>
              <div className="flex gap-4 text-[11px] text-[#99938a]">
                <Link href="/help" className="hover:text-[#a66c09]">
                  Help Center
                </Link>
                <Link href="/terms" className="hover:text-[#a66c09]">
                  Terms
                </Link>
                <Link href="/privacy" className="hover:text-[#a66c09]">
                  Privacy
                </Link>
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
