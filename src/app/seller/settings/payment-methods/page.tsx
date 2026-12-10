"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  ArrowLeft, Banknote, CheckCircle2, Crown, CreditCard, Loader2,
  LockKeyhole, Phone, ShieldCheck, Trash2, Wallet, RefreshCw
} from "lucide-react";

type MethodType = "mobile_money" | "lipa_namba" | "bank_account";
type PaymentMethod = {
  id: string;
  method_type: MethodType;
  provider: string;
  account_holder_name: string;
  account_last4: string;
  is_active: boolean;
  is_primary: boolean;
  updated_at: string;
  verification_status: "pending" | "verified" | "rejected";
};
type Provider = { id: string; name: string; domain: string; color: string };
type Bank = { id: string; name: string; domain: string };

const mobileProviders: Provider[] = [
  { id: "mpesa", name: "M-Pesa · Vodacom", domain: "vodacom.co.tz", color: "#e21b2d" },
  { id: "airtel_money", name: "Airtel Money", domain: "airtel.co.tz", color: "#e32636" },
  { id: "mixx_by_yas", name: "Mixx by Yas", domain: "yas.co.tz", color: "#2455a6" },
  { id: "halopesa", name: "HaloPesa", domain: "halotel.co.tz", color: "#f28c00" },
  { id: "t_pesa", name: "T-Pesa · TTCL", domain: "ttcl.co.tz", color: "#0a9c8e" },
  { id: "azam_pesa", name: "AzamPesa", domain: "azampesa.co.tz", color: "#2464b4" },
];

const banks: Bank[] = [
  { id: "absa", name: "Absa Bank Tanzania", domain: "absa.co.tz" },
  { id: "access_bank", name: "Access Bank Tanzania", domain: "accessbank.co.tz" },
  { id: "akiba", name: "Akiba Commercial Bank", domain: "acbtz.co.tz" },
  { id: "amana", name: "Amana Bank", domain: "amanabank.co.tz" },
  { id: "azania", name: "Azania Bank", domain: "azaniabank.co.tz" },
  { id: "boa", name: "Bank of Africa Tanzania", domain: "boatanzania.com" },
  { id: "baroda", name: "Bank of Baroda Tanzania", domain: "bankofbaroda.co.tz" },
  { id: "boi", name: "Bank of India Tanzania", domain: "bankofindia.co.in" },
  { id: "canara", name: "Canara Bank Tanzania", domain: "canarabank.co.tz" },
  { id: "china_dasheng", name: "China Dasheng Bank", domain: "cdbbank.co.tz" },
  { id: "citibank", name: "Citibank Tanzania", domain: "citibank.co.tz" },
  { id: "cooperative", name: "Cooperative Bank of Tanzania", domain: "cbtbank.co.tz" },
  { id: "crdb", name: "CRDB Bank", domain: "crdbbank.co.tz" },
  { id: "dcb", name: "DCB Commercial Bank", domain: "dcb.co.tz" },
  { id: "dtb", name: "Diamond Trust Bank Tanzania", domain: "dtbtanzania.co.tz" },
  { id: "ecobank", name: "Ecobank Tanzania", domain: "ecobank.com" },
  { id: "equity", name: "Equity Bank Tanzania", domain: "equitybank.co.tz" },
  { id: "exim", name: "Exim Bank Tanzania", domain: "eximbank.co.tz" },
  { id: "gtbank", name: "Guaranty Trust Bank Tanzania", domain: "gtbank.co.tz" },
  { id: "habib", name: "Habib African Bank", domain: "habibafricanbank.co.tz" },
  { id: "im", name: "I&M Bank Tanzania", domain: "imbank.co.tz" },
  { id: "icb", name: "International Commercial Bank Tanzania", domain: "icbank.co.tz" },
  { id: "kcb", name: "KCB Bank Tanzania", domain: "kcbbank.co.tz" },
  { id: "letshego", name: "Letshego Faidika Bank", domain: "letshego.com" },
  { id: "maendeleo", name: "Maendeleo Bank", domain: "maendeleobank.co.tz" },
  { id: "mkombozi", name: "Mkombozi Commercial Bank", domain: "mkombozibank.co.tz" },
  { id: "mwalimu", name: "Mwalimu Commercial Bank", domain: "mcb.co.tz" },
  { id: "mwanga_hakika", name: "Mwanga Hakika Bank", domain: "mhbbank.co.tz" },
  { id: "nbc", name: "National Bank of Commerce (NBC)", domain: "nbctz.com" },
  { id: "nmb", name: "NMB Bank", domain: "nmbbank.co.tz" },
  { id: "ncba", name: "NCBA Bank Tanzania", domain: "ncbagroup.com" },
  { id: "pbz", name: "People's Bank of Zanzibar", domain: "pbzbank.co.tz" },
  { id: "stanbic", name: "Stanbic Bank Tanzania", domain: "stanbicbank.co.tz" },
  { id: "scb", name: "Standard Chartered Tanzania", domain: "sc.com" },
  { id: "tcb", name: "Tanzania Commercial Bank", domain: "tpbbank.co.tz" },
  { id: "uba", name: "United Bank for Africa Tanzania", domain: "ubagroup.com" },
];

const labels: Record<MethodType, string> = {
  mobile_money: "Mobile Money Number",
  lipa_namba: "Lipa Namba",
  bank_account: "Bank Account",
};

function normalizeTanzaniaPhone(value: string) {
  const cleaned = value.replace(/[\s()-]/g, "");
  if (cleaned.startsWith("+255")) return cleaned;
  if (cleaned.startsWith("255")) return "+" + cleaned;
  if (cleaned.startsWith("0")) return "+255" + cleaned.slice(1);
  return cleaned;
}

function BrandMark({ domain, name, color }: { domain: string; name: string; color?: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#eee7dc] bg-white">
      {!failed ? (
        <Image
          src={"https://www.google.com/s2/favicons?domain=" + domain + "&sz=128"}
          alt={name + " logo"}
          width={28}
          height={28}
          unoptimized
          className="h-7 w-7 object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-xs font-black" style={{ color: color || "#8a8175" }}>{initials}</span>
      )}
    </span>
  );
}

function Field({ label, value, onChange, placeholder, type = "text", hint }: {
  label: string; value: string; onChange: (value: string) => void;
  placeholder: string; type?: string; hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-bold text-[#3c3731]">{label}</span>
      <input
        type={type}
        value={value}
        onChange={event => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="h-12 w-full rounded-xl border border-[#e8e1d6] bg-white px-4 text-sm text-[#292622] outline-none transition placeholder:text-[#aaa196] focus:border-[#e79508] focus:ring-4 focus:ring-[#e79508]/10"
      />
      {hint ? <span className="mt-1.5 block text-xs text-[#8a8175]">{hint}</span> : null}
    </label>
  );
}

export default function SellerPaymentMethodsPage() {
  const router = useRouter();
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [premiumActive, setPremiumActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<MethodType | null>(null);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [provider, setProvider] = useState<Record<MethodType, string>>({
    mobile_money: "mpesa", lipa_namba: "mpesa", bank_account: "crdb"
  });
  const [accountNumber, setAccountNumber] = useState<Record<MethodType, string>>({
    mobile_money: "", lipa_namba: "", bank_account: ""
  });
  const [holderName, setHolderName] = useState<Record<MethodType, string>>({
    mobile_money: "", lipa_namba: "", bank_account: ""
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        router.replace("/login");
        return;
      }

      const [sellerResult, subscriptionResult, methodsResult] = await Promise.all([
        supabase.from("seller_applications").select("status").eq("user_id", authData.user.id).maybeSingle(),
        supabase.from("premium_subscriptions").select("status,starts_at,expires_at").eq("seller_id", authData.user.id).maybeSingle(),
        supabase.rpc("get_seller_payment_methods"),
      ]);

      if (sellerResult.error) throw sellerResult.error;
      if (sellerResult.data?.status !== "approved") {
        router.replace("/sell");
        return;
      }
      if (subscriptionResult.error) throw subscriptionResult.error;
      if (methodsResult.error) throw methodsResult.error;

      const subscription = subscriptionResult.data;
      const active = subscription?.status === "active"
        && Boolean(subscription.starts_at && new Date(subscription.starts_at).getTime() <= Date.now())
        && Boolean(subscription.expires_at && new Date(subscription.expires_at).getTime() > Date.now());
      setPremiumActive(active);

      const rows = (methodsResult.data ?? []) as PaymentMethod[];
      setMethods(rows);
      setProvider({
        mobile_money: rows.find(row => row.method_type === "mobile_money")?.provider || "mpesa",
        lipa_namba: rows.find(row => row.method_type === "lipa_namba")?.provider || "mpesa",
        bank_account: rows.find(row => row.method_type === "bank_account")?.provider || "crdb"
      });
      setHolderName({
        mobile_money: rows.find(row => row.method_type === "mobile_money")?.account_holder_name || "",
        lipa_namba: rows.find(row => row.method_type === "lipa_namba")?.account_holder_name || "",
        bank_account: rows.find(row => row.method_type === "bank_account")?.account_holder_name || ""
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kupakia njia za malipo.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) void load(); });
    return () => { cancelled = true; };
  }, [load]);

  const methodByType = useMemo(() => {
    return {
      mobile_money: methods.find(method => method.method_type === "mobile_money"),
      lipa_namba: methods.find(method => method.method_type === "lipa_namba"),
      bank_account: methods.find(method => method.method_type === "bank_account")
    };
  }, [methods]);

  async function saveMethod(type: MethodType) {
    setError("");
    setNotice("");
    const existing = methodByType[type];
    const number = type === "mobile_money" ? normalizeTanzaniaPhone(accountNumber[type]) : accountNumber[type].trim();
    if (!holderName[type].trim() || holderName[type].trim().length < 2) {
      setError("Tafadhali weka jina lililosajiliwa kwenye akaunti.");
      return;
    }
    if (!existing && !number) {
      setError("Tafadhali weka namba ya akaunti.");
      return;
    }
    if (existing && provider[type] !== existing.provider && !number) {
      setError("Weka namba mpya ya akaunti unapobadilisha mtandao au benki.");
      return;
    }
    if (type === "mobile_money" && number && !/^\+255[67][0-9]{8}$/.test(number)) {
      setError("Weka namba sahihi ya Tanzania, mfano 0712345678 au +255712345678.");
      return;
    }
    if (type !== "mobile_money" && number && !/^[A-Za-z0-9./-]{4,34}$/.test(number)) {
      setError("Namba ya akaunti inapaswa kuwa na herufi au tarakimu 4–34.");
      return;
    }

    setSaving(type);
    try {
      const { error: saveError } = await supabase.rpc("save_seller_payment_method", {
        p_method_type: type,
        p_provider: provider[type],
        p_account_number: number,
        p_account_holder_name: holderName[type].trim()
      });
      if (saveError) throw saveError;
      setAccountNumber(current => ({ ...current, [type]: "" }));
      setNotice(labels[type] + " imehifadhiwa kwa usalama.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kuhifadhi taarifa.");
    } finally {
      setSaving(null);
    }
  }

  async function changeState(method: PaymentMethod, active: boolean, primary: boolean) {
    setError("");
    setNotice("");
    setBusyId(method.id);
    try {
      const { error: stateError } = await supabase.rpc("set_seller_payment_method_state", {
        p_method_id: method.id,
        p_is_active: active,
        p_is_primary: primary
      });
      if (stateError) throw stateError;
      setNotice("Mipangilio ya njia ya kupokea fedha imebadilishwa.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kubadilisha mipangilio.");
    } finally {
      setBusyId("");
    }
  }

  async function deleteMethod(method: PaymentMethod) {
    if (!window.confirm("Una uhakika unataka kufuta " + labels[method.method_type] + "?")) return;
    setError("");
    setNotice("");
    setBusyId(method.id);
    try {
      const { error: deleteError } = await supabase.rpc("delete_seller_payment_method", {
        p_method_id: method.id
      });
      if (deleteError) throw deleteError;
      setNotice("Taarifa za njia ya malipo zimefutwa.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kufuta njia ya malipo.");
    } finally {
      setBusyId("");
    }
  }

  function providerSelector(type: "mobile_money" | "lipa_namba") {
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {mobileProviders.map(item => (
          <button
            type="button"
            key={item.id}
            onClick={() => setProvider(current => ({ ...current, [type]: item.id }))}
            className={"flex min-h-[68px] items-center gap-2 rounded-xl border p-2 text-left transition " + (provider[type] === item.id ? "border-[#e79508] bg-[#fff7e8] ring-2 ring-[#e79508]/15" : "border-[#eee7dc] bg-white hover:border-[#d9c9a9]")}
          >
            <BrandMark domain={item.domain} name={item.name} color={item.color} />
            <span className="min-w-0 text-xs font-bold leading-4 text-[#39342e]">{item.name}</span>
          </button>
        ))}
      </div>
    );
  }

  function methodCard(type: MethodType) {
    const saved = methodByType[type];
    const locked = type !== "mobile_money" && !premiumActive;
    const title = labels[type];
    const Icon = type === "mobile_money" ? Phone : type === "lipa_namba" ? Wallet : Banknote;
    const bank = type === "bank_account" ? banks.find(item => item.id === provider.bank_account) : undefined;
    return (
      <section key={type} className={"relative overflow-hidden rounded-2xl border bg-white p-5 shadow-sm sm:p-6 " + (locked ? "border-[#e8e1d6]" : "border-[#e8e1d6]")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fff4df] text-[#bd7900]"><Icon size={21} /></span>
            <div>
              <h2 className="font-black text-[#292622]">{title}</h2>
              <p className="mt-1 text-xs text-[#81796e]">{type === "mobile_money" ? "Inapatikana kwa sellers wote walioidhinishwa." : "Inapatikana kwa wanachama wa Premium pekee."}</p>
            </div>
          </div>
          {locked ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f3eee5] px-3 py-1.5 text-[11px] font-extrabold text-[#75664e]"><LockKeyhole size={13} /> PREMIUM</span>
          ) : saved ? (
            <div className="flex items-center gap-2">
              <span className={"rounded-full px-3 py-1.5 text-[10px] font-extrabold " + (saved.is_active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600")}>{saved.is_active ? "ACTIVE" : "OFF"}</span>
              <button
                type="button"
                role="switch"
                aria-label={"Washa au zima " + title}
                aria-checked={saved.is_active}
                disabled={busyId === saved.id || locked}
                onClick={() => void changeState(saved, !saved.is_active, false)}
                className={"relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-50 " + (saved.is_active ? "bg-emerald-600" : "bg-[#b7b0a6]")}
              >
                <span className={"inline-block h-5 w-5 rounded-full bg-white shadow transition-transform " + (saved.is_active ? "translate-x-6" : "translate-x-1")} />
              </button>
            </div>
          ) : (
            <span className="rounded-full bg-[#f7f4ee] px-3 py-1.5 text-[11px] font-bold text-[#81796e]">NOT CONFIGURED</span>
          )}
        </div>

        {type === "bank_account" ? (
          <div className="mt-5">
            <label className="mb-2 block text-sm font-bold text-[#3c3731]">Chagua benki</label>
            <select
              disabled={locked || saving === type}
              value={provider.bank_account}
              onChange={event => setProvider(current => ({ ...current, bank_account: event.target.value }))}
              className="h-12 w-full rounded-xl border border-[#e8e1d6] bg-white px-3 text-sm outline-none focus:border-[#e79508] disabled:bg-[#f6f3ee] disabled:text-[#a59c90]"
            >
              {banks.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            {bank ? <div className="mt-3 flex items-center gap-3 rounded-xl bg-[#faf8f4] p-3"><BrandMark domain={bank.domain} name={bank.name} /><span className="text-sm font-bold">{bank.name}</span></div> : null}
          </div>
        ) : (
          <div className="mt-5">
            <p className="mb-2 text-sm font-bold text-[#3c3731]">Chagua mtandao</p>
            {providerSelector(type)}
          </div>
        )}

        <div className="mt-5 grid gap-4">
          <Field
            label={type === "mobile_money" ? "Namba ya simu" : type === "lipa_namba" ? "Lipa Namba" : "Namba ya akaunti ya benki"}
            value={accountNumber[type]}
            onChange={value => setAccountNumber(current => ({ ...current, [type]: value }))}
            placeholder={saved ? "Weka namba mpya kubadilisha iliyohifadhiwa" : type === "mobile_money" ? "0712345678" : "Weka namba ya akaunti"}
            type="text"
            hint={saved ? "Kwa usalama, namba kamili haionyeshwi tena. Acha tupu ili kubaki na namba iliyopo." : undefined}
          />
          <Field
            label="Jina la mmiliki wa akaunti"
            value={holderName[type]}
            onChange={value => setHolderName(current => ({ ...current, [type]: value }))}
            placeholder="Andika jina lililosajiliwa"
          />
        </div>

        {saved ? (
          <div className="mt-5 rounded-xl border border-[#eee7dc] bg-[#faf8f4] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[#81796e]">Akaunti iliyohifadhiwa</p>
                <p className="mt-1 text-sm font-extrabold tracking-wide text-[#332f29]">•••• {saved.account_last4}</p>
                <p className="mt-1 text-xs text-[#81796e]">{saved.account_holder_name}</p>
                <p className={"mt-2 inline-flex rounded-full px-2.5 py-1 text-[10px] font-extrabold " + (saved.verification_status === "verified" ? "bg-emerald-50 text-emerald-700" : saved.verification_status === "rejected" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}>
                  {saved.verification_status === "verified" ? "Imethibitishwa" : saved.verification_status === "rejected" ? "Imekataliwa — wasiliana na SELBU" : "Inasubiri uthibitisho"}
                </p>
              </div>
              {saved.is_primary ? <span className="rounded-full bg-[#fff0cf] px-2.5 py-1 text-[10px] font-extrabold text-[#8a5a00]">PRIMARY</span> : null}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={locked || busyId === saved.id || !saved.is_active} onClick={() => void changeState(saved, true, true)} className="rounded-lg border border-[#ded5c8] px-3 py-2 text-xs font-bold disabled:opacity-50">
                Weka Primary
              </button>
              <button type="button" disabled={busyId === saved.id} onClick={() => void deleteMethod(saved)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">
                <Trash2 size={13} /> Futa
              </button>
            </div>
          </div>
        ) : null}

        <button
          type="button"
          disabled={locked || saving === type || loading}
          onClick={() => void saveMethod(type)}
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e79508] px-4 text-sm font-extrabold text-white transition hover:bg-[#c98205] disabled:cursor-not-allowed disabled:bg-[#c8b99d]"
        >
          {saving === type ? <Loader2 className="animate-spin" size={17} /> : <ShieldCheck size={17} />}
          {saving === type ? "Inahifadhi..." : saved ? "Hifadhi mabadiliko" : "Hifadhi taarifa"}
        </button>

        {locked ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white/75 p-6 backdrop-blur-[2px]">
            <div className="max-w-xs text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f1e7d3] text-[#8a651e]"><LockKeyhole size={23} /></span>
              <p className="mt-3 font-black text-[#302b24]">Premium pekee</p>
              <p className="mt-1 text-xs leading-5 text-[#756c60]">Lipa usajili wa Premium ili kufungua njia hii. Taarifa zilizohifadhiwa hazifutwi subscription ikiisha.</p>
              <Link href="/seller/premium" className="mt-4 inline-flex rounded-xl bg-[#e79508] px-4 py-2.5 text-xs font-extrabold text-white">Angalia Premium</Link>
              {saved ? <button type="button" onClick={() => void deleteMethod(saved)} className="mt-3 block w-full text-xs font-bold text-red-700">Futa taarifa zilizohifadhiwa</button> : null}
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-7 text-[#292622] sm:px-7 md:py-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/seller" className="inline-flex items-center gap-2 text-sm font-semibold text-[#827b72] hover:text-[#a36b05]"><ArrowLeft size={16} /> Rudi Seller Dashboard</Link>
        <header className="my-7">
          <p className="text-xs font-extrabold tracking-[0.2em] text-[#e79508]">SELLER CENTER</p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">Payment Methods & Payout Settings</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#777168]">Chagua njia ambazo SELBU itatumia kukutambua unapostahili kulipwa. Unaweza kuhifadhi njia tofauti na kuchagua moja kuwa Primary.</p>
        </header>

        {error ? <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div> : null}
        {notice ? <div role="status" className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"><CheckCircle2 size={17} />{notice}</div> : null}

        <section className="mb-5 rounded-2xl border border-[#e8d8b7] bg-[#fff7e8] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <Crown className="mt-0.5 shrink-0 text-[#b77908]" size={20} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-black">Premium payout options</h2>
                <span className={"rounded-full px-2.5 py-1 text-[10px] font-extrabold " + (premiumActive ? "bg-emerald-100 text-emerald-800" : "bg-[#eee4d2] text-[#75664e]")}>{premiumActive ? "ACTIVE" : "LOCKED"}</span>
              </div>
              <p className="mt-1 text-xs leading-5 text-[#756c60]">{premiumActive ? "Premium yako iko active. Unaweza kutumia Mobile Money, Lipa Namba na Bank Account." : "Mobile Money inapatikana kwa sellers wote. Lipa Namba na Bank Account hufunguliwa tu kwa Premium iliyo active na kuthibitishwa."}</p>
            </div>
          </div>
        </section>

        {loading ? (
          <div className="rounded-2xl border border-[#e8e1d6] bg-white p-10 text-center text-sm text-[#81796e]"><Loader2 className="mx-auto mb-3 animate-spin" size={22} />Inapakia taarifa za malipo...</div>
        ) : (
          <div className="grid gap-5">
            {methodCard("mobile_money")}
            {methodCard("lipa_namba")}
            {methodCard("bank_account")}
          </div>
        )}

        <section className="mt-6 rounded-2xl border border-[#e8e1d6] bg-white p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 shrink-0 text-emerald-700" size={20} />
            <div>
              <h2 className="font-black">Usalama wa taarifa zako</h2>
              <p className="mt-1 text-xs leading-6 text-[#777168]">Namba kamili huhifadhiwa ikiwa imesimbwa kwa njia fiche kwenye database. Dashboard huonyesha tarakimu nne za mwisho pekee. SELBU haitakuomba PIN, password au OTP ya simu au benki.</p>
            </div>
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-black text-amber-950">Kuhusu kutumwa kwa fedha</h2>
          <p className="mt-2 text-sm leading-6 text-amber-900">Kuweka taarifa za kupokea fedha hakumaanishi fedha zimetumwa. Mfumo wa sasa unaonyesha payout eligibility na ukaguzi wa kifedha; mtoa huduma wa kutuma fedha kwa sellers bado hajathibitishwa kuunganishwa. Hakuna malipo yatakayoonyeshwa kama yamelipwa bila uthibitisho halisi.</p>
          <Link href="/seller/payouts" className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-amber-950 underline underline-offset-4">Angalia Payouts <CreditCard size={15} /></Link>
        </section>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Link href="/seller/settings" className="text-sm font-semibold text-[#827b72] hover:text-[#a36b05]">Account Settings</Link>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-[#e8e1d6] bg-white px-4 py-2.5 text-sm font-bold"><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>
    </main>
  );
}
