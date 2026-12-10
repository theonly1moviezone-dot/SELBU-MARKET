"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type SellerApplication = { business_name: string | null; phone: string | null; business_description: string | null; status: string | null };

export default function SellerSettingsPage() {
  const router = useRouter();
  const [application, setApplication] = useState<SellerApplication | null>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login"); return; }
        setEmail(user.email ?? "");
        const { data, error: applicationError } = await supabase.from("seller_applications").select("business_name, phone, business_description, status").eq("user_id", user.id).maybeSingle();
        if (applicationError) throw applicationError;
        if (active) setApplication(data as SellerApplication | null);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kupata taarifa za duka.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8"><div className="mx-auto max-w-4xl">
      <Link href="/seller" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi Dashboard</Link>
      <header className="my-7"><p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p><h1 className="mt-2 text-3xl font-black">Store & Account Settings</h1><p className="mt-2 text-sm text-[#777168]">Taarifa za akaunti na ombi lako la kuwa muuzaji.</p></header>
      {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {loading ? <p className="rounded-2xl border border-[#e9e1d4] bg-white p-8 text-center text-sm text-[#777168]">Inapakia taarifa...</p> : <div className="space-y-5">
        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6"><h2 className="font-black">Taarifa za duka</h2>{application ? <dl className="mt-5 grid gap-4 sm:grid-cols-2"><div><dt className="text-xs text-[#827b72]">Jina la biashara</dt><dd className="mt-1 font-semibold">{application.business_name || "Haijawekwa"}</dd></div><div><dt className="text-xs text-[#827b72]">Simu ya biashara</dt><dd className="mt-1 font-semibold">{application.phone || "Haijawekwa"}</dd></div><div><dt className="text-xs text-[#827b72]">Hali ya ombi</dt><dd className="mt-1 font-semibold">{application.status || "Haijulikani"}</dd></div><div className="sm:col-span-2"><dt className="text-xs text-[#827b72]">Maelezo ya biashara</dt><dd className="mt-1 whitespace-pre-wrap text-sm">{application.business_description || "Hakuna maelezo yaliyowekwa."}</dd></div></dl> : <p className="mt-3 text-sm text-[#777168]">Hakuna ombi la muuzaji lililopatikana kwenye akaunti hii.</p>}</section>
        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-black">Payment Methods & Payout Settings</h2><p className="mt-2 text-sm text-[#777168]">Weka namba ya simu, Lipa Namba au akaunti ya benki ya kupokea mapato yako.</p></div><Link href="/seller/settings/payment-methods" className="inline-flex items-center rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white">Manage Payment Methods</Link></div></section>
        <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6"><h2 className="font-black">Akaunti ya kuingia</h2><p className="mt-3 text-sm text-[#827b72]">Email</p><p className="font-semibold">{email || "Haijawekwa"}</p><p className="mt-3 text-xs leading-5 text-[#827b72]">Mipangilio ya taarifa binafsi na usalama inasimamiwa kwenye Account Center.</p><Link href="/account/profile" className="mt-4 inline-flex rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white">Fungua wasifu wangu</Link></section>
      </div>}
    </div></main>
  );
}
