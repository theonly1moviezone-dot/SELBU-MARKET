"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Mail, Phone, UserRound, ShieldCheck, CalendarDays } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";

export default function AccountProfilePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!loading && !user) router.replace("/login"); }, [loading, user, router]);
  if (loading || !user) return <main className="grid min-h-screen place-items-center bg-[#fffaf4]"><p>Inapakia wasifu...</p></main>;
  const metadata = user.user_metadata ?? {};
  const fullName = metadata.full_name || metadata.name || metadata.fullName || "Haijawekwa";
  const phone = metadata.phone || metadata.phone_number || "Haijawekwa";
  const created = user.created_at ? new Date(user.created_at).toLocaleDateString("sw-TZ", { day:"numeric", month:"long", year:"numeric" }) : "Haijulikani";
  const rows = [
    { label:"Jina kamili", value:String(fullName), icon:UserRound },
    { label:"Barua pepe", value:user.email || "Haijawekwa", icon:Mail },
    { label:"Namba ya simu", value:String(phone), icon:Phone },
    { label:"Akaunti ilifunguliwa", value:created, icon:CalendarDays },
  ];
  return <main className="min-h-screen bg-[#fffaf4] px-4 py-9 text-[#292622]"><div className="mx-auto max-w-3xl">
    <Link href="/account" className="inline-flex items-center gap-2 text-sm font-bold text-[#777168]"><ArrowLeft size={17}/> Rudi Account Center</Link>
    <header className="my-7 rounded-3xl bg-[#292622] p-7 text-white"><UserRound size={32} className="text-[#f5b942]"/><p className="mt-4 text-xs font-bold tracking-widest text-[#f5b942]">ACCOUNT PROFILE</p><h1 className="mt-2 text-3xl font-black">Wasifu Wangu</h1><p className="mt-2 text-sm text-[#d5cec3]">Taarifa zinazopatikana kwenye akaunti yako.</p></header>
    <section className="rounded-3xl border border-[#eee5d8] bg-white p-6"><h2 className="mb-5 text-lg font-black">Taarifa binafsi</h2><div className="divide-y divide-[#eee5d8]">{rows.map(row=>{const Icon=row.icon;return <div key={row.label} className="flex items-center gap-4 py-4"><span className="rounded-xl bg-[#fff3dc] p-3 text-[#d98b00]"><Icon size={20}/></span><div className="min-w-0"><p className="text-xs text-[#918a80]">{row.label}</p><p className="break-all text-sm font-bold">{row.value}</p></div></div>})}</div>
    <p className="mt-5 rounded-xl bg-[#fff8eb] p-4 text-xs leading-5 text-[#777168]">Taarifa hizi zinasomwa kutoka kwenye akaunti yako ya kuingia. Baadhi ya taarifa zinaweza zisionekane kama hukuzijaza wakati wa usajili. Hakuna taarifa iliyobuniwa.</p>
    <Link href="/account/security" className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#bd7900]"><ShieldCheck size={17}/> Nenda kwenye usalama wa akaunti</Link></section>
  </div></main>;
}