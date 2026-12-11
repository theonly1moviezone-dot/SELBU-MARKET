"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type SellerApplication = {
  business_name: string | null;
  phone: string | null;
  business_description: string | null;
  status: string | null;
};

export default function SellerSettingsPage() {
  const router = useRouter();
  const [application, setApplication] = useState<SellerApplication | null>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showDeactivate, setShowDeactivate] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivationError, setDeactivationError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login"); return; }
        setEmail(user.email ?? "");
        const { data, error: applicationError } = await supabase
          .from("seller_applications")
          .select("business_name, phone, business_description, status")
          .eq("user_id", user.id)
          .maybeSingle();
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

  async function deactivateSeller() {
    setDeactivating(true);
    setDeactivationError("");
    try {
      const { error: requestError } = await supabase.rpc("account_deactivate_seller_v1");
      if (requestError) {
        setDeactivationError(requestError.message || "Seller account haikuweza kuzimwa.");
        setDeactivating(false);
        return;
      }
      router.replace("/account");
      router.refresh();
    } catch {
      setDeactivationError("Muunganisho umekatika. Hakikisha intaneti ipo kisha ujaribu tena.");
      setDeactivating(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] md:p-8">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/seller" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi Dashboard</Link>
          <Link href="/" className="rounded-xl border border-[#e9e1d4] bg-white px-4 py-2 text-sm font-bold text-[#514b43] hover:border-[#e79508]">Go to Marketplace</Link>
        </div>
        <header className="my-7">
          <p className="text-sm font-bold tracking-widest text-[#e79508]">SELLER CENTER</p>
          <h1 className="mt-2 text-3xl font-black">Store & Account Settings</h1>
          <p className="mt-2 text-sm text-[#777168]">Taarifa za akaunti na ombi lako la kuwa muuzaji.</p>
          <Link href="/seller/settings/payment-methods" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-4 py-3 text-sm font-extrabold text-[#211f1c] hover:bg-[#f0a51c]"><span>Payment Methods</span><span aria-hidden="true">→</span></Link>
        </header>
        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {loading ? (
          <p className="rounded-2xl border border-[#e9e1d4] bg-white p-8 text-center text-sm text-[#777168]">Inapakia taarifa...</p>
        ) : (
          <div className="space-y-5">
            <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6">
              <h2 className="font-black">Taarifa za duka</h2>
              {application ? (
                <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div><dt className="text-xs text-[#827b72]">Jina la biashara</dt><dd className="mt-1 font-semibold">{application.business_name || "Haijawekwa"}</dd></div>
                  <div><dt className="text-xs text-[#827b72]">Simu ya biashara</dt><dd className="mt-1 font-semibold">{application.phone || "Haijawekwa"}</dd></div>
                  <div><dt className="text-xs text-[#827b72]">Hali ya ombi</dt><dd className="mt-1 font-semibold">{application.status || "Haijulikani"}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-xs text-[#827b72]">Maelezo ya biashara</dt><dd className="mt-1 whitespace-pre-wrap text-sm">{application.business_description || "Hakuna maelezo yaliyowekwa."}</dd></div>
                </dl>
              ) : <p className="mt-3 text-sm text-[#777168]">Hakuna ombi la muuzaji lililopatikana kwenye akaunti hii.</p>}
            </section>
            <section className="rounded-2xl border border-[#e9e1d4] bg-white p-6">
              <h2 className="font-black">Akaunti ya kuingia</h2>
              <p className="mt-3 text-sm text-[#827b72]">Email</p>
              <p className="font-semibold">{email || "Haijawekwa"}</p>
              <p className="mt-3 text-xs leading-5 text-[#827b72]">Mipangilio ya taarifa binafsi na usalama inasimamiwa kwenye Account Center.</p>
              <Link href="/account/profile" className="mt-4 inline-flex rounded-xl bg-[#e79508] px-4 py-3 text-sm font-bold text-white">Fungua wasifu wangu</Link>
            </section>
            <section className="rounded-2xl border border-red-200 bg-white p-6">
              <h2 className="font-black text-red-800">Delete Seller Account</h2>
              <p className="mt-2 text-sm leading-6 text-[#777168]">Hii itazima seller role na kuficha listings zako bila kufuta historia ya bidhaa, oda au fedha. Akaunti yako itabaki kama Buyer na utaelekezwa Buyer Dashboard.</p>
              <p className="mt-3 text-xs leading-5 text-[#827b72]">Mfumo utakagua oda ambazo hazijakamilika, refund/cancellation, payout zinazohitaji ukaguzi, bookings na Premium membership. Ikiwa kuna wajibu unaosubiri, hautazima akaunti na utakuonyesha sababu.</p>
              {deactivationError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{deactivationError}</p>}
              <button type="button" onClick={() => { setDeactivationError(""); setShowDeactivate(true); }} className="mt-5 rounded-xl border border-red-300 px-4 py-3 text-sm font-bold text-red-700 hover:bg-red-50">Delete Seller Account</button>
            </section>
          </div>
        )}
        {showDeactivate && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
            <section role="dialog" aria-modal="true" aria-labelledby="deactivate-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <h2 id="deactivate-title" className="text-xl font-black text-[#292622]">Thibitisha kuzima Seller Account</h2>
              <p className="mt-3 text-sm leading-6 text-[#716a60]">Seller dashboard na uwezo wa kusimamia listings utazimwa. Bidhaa zako zitafichwa, lakini rekodi za oda, malipo na historia vitahifadhiwa. Buyer role itawashwa ili uendelee kutumia akaunti hii kununua.</p>
              <p className="mt-3 text-sm font-semibold text-red-700">Huwezi kuendelea ikiwa kuna oda, payout, dispute, booking au subscription ambayo haijatatuliwa.</p>
              {deactivationError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{deactivationError}</p>}
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button type="button" disabled={deactivating} onClick={() => setShowDeactivate(false)} className="rounded-xl border border-[#e9e1d4] px-4 py-3 text-sm font-bold text-[#514b43]">Cancel</button>
                <button type="button" disabled={deactivating} onClick={() => void deactivateSeller()} className="rounded-xl bg-red-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{deactivating ? "Inakagua wajibu..." : "Thibitisha Delete Seller Account"}</button>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
