"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, MapPin, Save, ShoppingBag } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";

type DeliveryDetails = {
  recipient: string;
  phone: string;
  region: string;
  district: string;
  ward: string;
  street: string;
  directions: string;
};

const STORAGE_KEY = "selbu_delivery_details";

const emptyDetails: DeliveryDetails = {
  recipient: "",
  phone: "",
  region: "",
  district: "",
  ward: "",
  street: "",
  directions: "",
};

export default function AccountAddressesPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [details, setDetails] = useState<DeliveryDetails>(emptyDetails);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setDetails({ ...emptyDetails, ...JSON.parse(raw) });
    } catch {
      setDetails(emptyDetails);
    }
  }, [user]);

  function update(field: keyof DeliveryDetails, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setSaved(false);
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(details));
    setSaved(true);
  }

  if (loading || !user) {
    return <main className="flex min-h-screen items-center justify-center bg-[#fffaf4]"><p className="text-sm font-semibold text-[#777168]">Inapakia taarifa za akaunti...</p></main>;
  }

  const inputClass = "mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm outline-none focus:border-[#e79508]";
  const labelClass = "block text-sm font-bold text-[#292622]";

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:py-12">
      <div className="mx-auto max-w-4xl">
        <Link href="/account" className="mb-7 inline-flex items-center gap-2 text-sm font-bold text-[#777168] hover:text-[#bd7900]"><ArrowLeft size={17} /> Rudi Account Center</Link>
        <header className="mb-7 rounded-3xl bg-[#292622] p-6 text-white sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef8f0] text-green-700"><MapPin size={25} /></div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-[#f5b942]">Delivery Details</p>
          <h1 className="mt-2 text-3xl font-black">Anwani Zangu</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#e0d9ce]">Weka eneo na maelekezo ya mahali unapopenda kupokea bidhaa zako.</p>
        </header>

        <form onSubmit={handleSave} className="rounded-3xl border border-[#eee5d8] bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex items-center gap-3"><ShoppingBag className="text-[#d98b00]" size={22}/><div><h2 className="font-black">Taarifa za kupokea bidhaa</h2><p className="text-xs text-[#777168]">Jaza taarifa sahihi za eneo lako.</p></div></div>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className={labelClass}>Jina la mpokeaji<input className={inputClass} value={details.recipient} onChange={e=>update("recipient",e.target.value)} placeholder="Jina kamili" /></label>
            <label className={labelClass}>Namba ya simu<input className={inputClass} type="tel" required minLength={7} maxLength={20} value={details.phone} onChange={e=>update("phone",e.target.value)} placeholder="Mfano: 07XXXXXXXX" /></label>
            <label className={labelClass}>Mkoa<input className={inputClass} required value={details.region} onChange={e=>update("region",e.target.value)} placeholder="Mfano: Dar es Salaam" /></label>
            <label className={labelClass}>Wilaya<input className={inputClass} required value={details.district} onChange={e=>update("district",e.target.value)} placeholder="Mfano: Kinondoni" /></label>
            <label className={labelClass}>Kata / Eneo<input className={inputClass} required value={details.ward} onChange={e=>update("ward",e.target.value)} placeholder="Jina la kata au eneo" /></label>
            <label className={labelClass}>Mtaa / Barabara<input className={inputClass} required value={details.street} onChange={e=>update("street",e.target.value)} placeholder="Jina la mtaa au barabara" /></label>
          </div>
          <label className={labelClass + " mt-5"}>Maelekezo ya kufika (hiari)<textarea className={inputClass} rows={3} value={details.directions} onChange={e=>update("directions",e.target.value)} placeholder="Jengo, alama ya karibu au maelekezo mengine..." /></label>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white hover:bg-[#cf8100]"><Save size={17}/> Hifadhi taarifa</button>
            {saved && <span role="status" className="text-sm font-bold text-green-700">Taarifa zimehifadhiwa kwenye kifaa hiki.</span>}
          </div>
          <p className="mt-5 rounded-xl bg-[#fff8eb] p-4 text-xs leading-5 text-[#777168]">Kwa sasa taarifa hizi zinahifadhiwa kwenye browser/kifaa hiki pekee. Hazijahifadhiwa kwenye akaunti yako ya cloud database. Wakati wa checkout, unaweza kutumia taarifa hizi kuweka anwani kwenye oda.</p>
          <Link href="/cart" className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#bd7900]">Endelea kwenda kikapuni <ArrowLeft className="rotate-180" size={15}/></Link>
        </form>
      </div>
    </main>
  );
}
