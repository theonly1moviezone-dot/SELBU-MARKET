"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ArrowLeft, BarChart3, CalendarClock, CheckCircle2, Crown, CreditCard, History, ShieldAlert } from "lucide-react";

type Subscription = {
  id: string;
  status: string;
  amount: number | string;
  currency: string;
  billing_period_days: number;
  starts_at: string | null;
  expires_at: string | null;
  auto_renew: boolean;
};

type Payment = {
  id: string;
  provider_name: string;
  payment_method: string;
  provider_transaction_reference: string;
  amount: number | string;
  currency: string;
  payment_status: string;
  verified_at: string | null;
  created_at: string;
};

type MembershipEvent = {
  id: string;
  event_type: string;
  old_status: string | null;
  new_status: string | null;
  note: string | null;
  created_at: string;
};

const dateFormat = new Intl.DateTimeFormat("sw-TZ", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function money(value: number | string) {
  return `TSh ${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function date(value: string | null) {
  return value ? dateFormat.format(new Date(value)) : "Haijarekodiwa";
}

function statusInfo(subscription: Subscription | null, currentTime: number) {
  if (!subscription) return { label: "NOT SUBSCRIBED", detail: "Bado huna Premium Membership.", tone: "neutral" };
  if (subscription.status === "suspended") return { label: "SUSPENDED", detail: "Membership imesimamishwa na SELBU MARKET.", tone: "danger" };
  if (subscription.status === "cancelled") return { label: "CANCELLED", detail: "Membership imefutwa.", tone: "neutral" };
  if (subscription.status === "pending_payment") return { label: "PENDING PAYMENT", detail: "Malipo bado hayajathibitishwa.", tone: "warning" };
  if (subscription.status === "active" && subscription.expires_at) {
    const remaining = new Date(subscription.expires_at).getTime() - currentTime;
    if (remaining <= 0) return { label: "EXPIRED", detail: "Muda wa membership umeisha.", tone: "neutral" };
    if (remaining <= 7 * 86400000) return { label: "EXPIRING SOON", detail: "Membership yako inakaribia kuisha.", tone: "warning" };
    return { label: "ACTIVE", detail: "Premium benefits zako zinastahili kutumika.", tone: "success" };
  }
  return { label: "EXPIRED", detail: "Membership haipo active.", tone: "neutral" };
}

export default function SellerPremiumPage() {
  const router = useRouter();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [events, setEvents] = useState<MembershipEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setCurrentTime(Date.now());
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) {
          router.replace("/login");
          return;
        }
        const [subscriptionResult, paymentResult, eventResult] = await Promise.all([
          supabase.from("premium_subscriptions").select("id,status,amount,currency,billing_period_days,starts_at,expires_at,auto_renew").eq("seller_id", user.id).maybeSingle(),
          supabase.from("premium_subscription_payments").select("id,provider_name,payment_method,provider_transaction_reference,amount,currency,payment_status,verified_at,created_at").eq("seller_id", user.id).order("created_at", { ascending: false }).limit(10),
          supabase.from("premium_subscription_events").select("id,event_type,old_status,new_status,note,created_at").eq("seller_id", user.id).order("created_at", { ascending: false }).limit(10),
        ]);
        if (subscriptionResult.error) throw subscriptionResult.error;
        if (paymentResult.error) throw paymentResult.error;
        if (eventResult.error) throw eventResult.error;
        if (!active) return;
        setSubscription(subscriptionResult.data as Subscription | null);
        setPayments((paymentResult.data ?? []) as Payment[]);
        setEvents((eventResult.data ?? []) as MembershipEvent[]);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia Premium Membership.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);

  const info = useMemo(() => statusInfo(subscription, currentTime), [subscription, currentTime]);
  const remainingDays = subscription?.expires_at
    ? Math.max(0, Math.ceil((new Date(subscription.expires_at).getTime() - currentTime) / 86400000))
    : null;

  const toneClass = info.tone === "success"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : info.tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : info.tone === "danger"
        ? "border-red-200 bg-red-50 text-red-800"
        : "border-[#e9e1d4] bg-[#faf8f4] text-[#625b53]";

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-7 text-[#292622] sm:px-7 md:py-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/seller" className="inline-flex items-center gap-2 text-sm font-semibold text-[#827b72] hover:text-[#a36b05]"><ArrowLeft size={16} /> Rudi Seller Dashboard</Link>

        <section className="relative mt-6 overflow-hidden rounded-3xl border border-[#8e713d]/30 bg-[#211f1b] p-6 text-white shadow-xl sm:p-10">
          <div className="pointer-events-none absolute -right-10 -top-12 h-56 w-56 rounded-full border-[30px] border-[#d7ad5c]/10" />
          <div className="relative max-w-3xl">
            <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-[0.2em] text-[#e7bd62]"><Crown size={17} /> SELBU MARKET PREMIUM SELLER</p>
            <h1 className="mt-5 max-w-2xl font-serif text-3xl font-black leading-tight sm:text-5xl">GIVE YOUR BUSINESS THE VISIBILITY IT DESERVES.</h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-white/70 sm:text-base">Unlock additional marketplace exposure, powerful promotional tools, and performance insights designed to help your business grow.</p>
            <div className="mt-7 flex flex-wrap items-end gap-2">
              <span className="text-3xl font-black text-[#f1ce7a] sm:text-4xl">TSh 75,000</span>
              <span className="pb-1 text-sm text-white/65">/ month · 30 days</span>
            </div>
            <ul className="mt-6 grid gap-3 text-sm text-white/80 sm:grid-cols-2">
              <li className="flex items-center gap-2"><CheckCircle2 size={16} className="text-[#e7bd62]" /> Premium Showcase eligibility</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={16} className="text-[#e7bd62]" /> Premium Seller Crown identity</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={16} className="text-[#e7bd62]" /> Fair seller-diverse rotation</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={16} className="text-[#e7bd62]" /> Membership and payment history</li>
            </ul>
          </div>
        </section>

        {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        <section className="mt-6 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs font-bold tracking-[0.15em] text-[#a36b05]">YOUR MEMBERSHIP</p><h2 className="mt-2 text-xl font-black">Membership status</h2></div>
              <span className={`rounded-full border px-3 py-1.5 text-[10px] font-black tracking-wide ${toneClass}`}>{loading ? "LOADING..." : info.label}</span>
            </div>
            <p className="mt-3 text-sm text-[#777168]">{loading ? "Inapakia taarifa..." : info.detail}</p>
            {subscription && (
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-[#faf8f4] p-4"><p className="text-xs text-[#827b72]">Activation date</p><p className="mt-1 font-bold">{date(subscription.starts_at)}</p></div>
                <div className="rounded-xl bg-[#faf8f4] p-4"><p className="text-xs text-[#827b72]">Expiration date</p><p className="mt-1 font-bold">{date(subscription.expires_at)}</p></div>
                <div className="rounded-xl bg-[#faf8f4] p-4"><p className="text-xs text-[#827b72]">Remaining days</p><p className="mt-1 font-bold">{remainingDays === null ? "—" : remainingDays}</p></div>
                <div className="rounded-xl bg-[#faf8f4] p-4"><p className="text-xs text-[#827b72]">Billing</p><p className="mt-1 font-bold">{money(subscription.amount)} / 30 days</p></div>
              </div>
            )}
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-3"><ShieldAlert size={19} className="mt-0.5 shrink-0 text-amber-700" /><div><p className="text-sm font-bold text-amber-900">Malipo ya Premium bado hayajaunganishwa</p><p className="mt-1 text-xs leading-6 text-amber-800">Payment provider bado hajasanidiwa kwenye SELBU MARKET. Huwezi kulipia au kuwasha membership kwa sasa. Membership itakuwa ACTIVE tu baada ya payment provider kuthibitisha TSh 75,000 kupitia backend salama.</p></div></div>
            </div>
            <button type="button" disabled className="mt-5 inline-flex min-h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-[#b8a47d] px-5 text-sm font-extrabold text-white opacity-75" title="Payment provider haijaunganishwa">
              <Crown size={17} /> {info.label === "ACTIVE" || info.label === "EXPIRING SOON" ? "RENEW MEMBERSHIP — NOT AVAILABLE YET" : "BECOME A PREMIUM SELLER — NOT AVAILABLE YET"}
            </button>
            <p className="mt-3 text-center text-[11px] text-[#8a8175]">Manual renewal · No automatic charges · 30-day period after verified payment.</p>
          </div>

          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5 sm:p-7">
            <div className="flex items-center gap-2"><CalendarClock size={19} className="text-[#b47b12]" /><h2 className="text-lg font-black">How membership works</h2></div>
            <ol className="mt-5 space-y-4 text-sm leading-6 text-[#625b53]">
              <li><b className="text-[#292622]">1. Subscribe:</b> Pay TSh 75,000 using a supported method once payment integration is available.</li>
              <li><b className="text-[#292622]">2. Verification:</b> SELBU verifies the provider transaction on the server. A screenshot or browser success message is not enough.</li>
              <li><b className="text-[#292622]">3. Activation:</b> A successful verified payment activates one 30-day membership period.</li>
              <li><b className="text-[#292622]">4. Expiration:</b> Premium visibility ends when the period expires. Your normal product listings remain active.</li>
              <li><b className="text-[#292622]">5. Renewal:</b> Renew manually. No automatic debit is enabled.</li>
            </ol>
            <Link href="/seller/premium/analytics" className="mt-6 inline-flex items-center gap-2 rounded-xl border border-[#e8d8bc] px-4 py-3 text-sm font-bold text-[#7a5514] hover:bg-[#fff8eb]"><BarChart3 size={17} /> Premium performance report</Link>
          </div>
        </section>

        <section className="mt-6 grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <div className="flex items-center gap-2"><CreditCard size={18} className="text-[#a36b05]" /><h2 className="font-black">Payment history</h2></div>
            {loading ? <p className="mt-5 text-sm text-[#827b72]">Inapakia...</p> : payments.length === 0 ? <p className="mt-5 text-sm text-[#827b72]">Hakuna malipo ya Premium yaliyothibitishwa.</p> : <div className="mt-4 space-y-3">{payments.map(payment => <div key={payment.id} className="rounded-xl bg-[#faf8f4] p-3"><div className="flex flex-wrap justify-between gap-2"><b className="text-sm">{money(payment.amount)}</b><span className="text-[10px] font-bold uppercase text-emerald-700">{payment.payment_status}</span></div><p className="mt-1 text-xs text-[#777168]">{payment.provider_name} · {payment.payment_method}</p><p className="mt-1 break-all text-[11px] text-[#8a8175]">Ref: {payment.provider_transaction_reference}</p><p className="mt-1 text-[11px] text-[#8a8175]">{date(payment.verified_at)}</p></div>)}</div>}
          </div>
          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <div className="flex items-center gap-2"><History size={18} className="text-[#a36b05]" /><h2 className="font-black">Membership history</h2></div>
            {loading ? <p className="mt-5 text-sm text-[#827b72]">Inapakia...</p> : events.length === 0 ? <p className="mt-5 text-sm text-[#827b72]">Hakuna mabadiliko ya membership yaliyorekodiwa.</p> : <div className="mt-4 space-y-3">{events.map(event => <div key={event.id} className="border-l-2 border-[#d8b66f] pl-3"><p className="text-sm font-bold">{event.event_type.replaceAll("_", " ")}</p><p className="mt-1 text-[11px] text-[#827b72]">{date(event.created_at)} · {event.old_status || "—"} → {event.new_status || "—"}</p>{event.note && <p className="mt-1 text-xs text-[#625b53]">{event.note}</p>}</div>)}</div>}
          </div>
        </section>
      </div>
    </main>
  );
}
