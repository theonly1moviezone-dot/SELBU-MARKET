"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";
import OrderConfirmationPinManager from "@/components/orders/OrderConfirmationPinManager";

export default function AccountSecurityPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [current,setCurrent]=useState("");
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [showCurrent,setShowCurrent]=useState(false);
  const [showNew,setShowNew]=useState(false);
  const [showConfirm,setShowConfirm]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{if(!loading&&!user)router.replace("/login");},[loading,user,router]);
  const strength=useMemo(()=>[password.length>=8,/[A-Z]/.test(password),/[a-z]/.test(password),/[0-9]/.test(password),/[^A-Za-z0-9]/.test(password)].filter(Boolean).length,[password]);
  async function changePassword(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!user?.email)return;
    setMessage("");setError("");
    if(password.length<8){setError("Nenosiri jipya liwe na angalau herufi 8.");return;}
    if(password!==confirm){setError("Nenosiri jipya na uthibitisho havifanani.");return;}
    if(password===current){setError("Nenosiri jipya lazima liwe tofauti na la sasa.");return;}
    setBusy(true);
    const {error:verifyError}=await supabase.auth.signInWithPassword({email:user.email,password:current});
    if(verifyError){setError("Nenosiri la sasa si sahihi. Hakuna mabadiliko yaliyofanyika.");setBusy(false);return;}
    const {error:updateError}=await supabase.auth.updateUser({password});
    if(updateError){setError(updateError.message);setBusy(false);return;}
    setCurrent("");setPassword("");setConfirm("");setMessage("Nenosiri limebadilishwa kikamilifu.");setBusy(false);
  }
  if(loading||!user)return <main className="grid min-h-screen place-items-center bg-[#fffaf4]">Inapakia usalama...</main>;
  const field="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 pr-12 text-sm outline-none focus:border-[#e79508]";
  return <main className="min-h-screen bg-[#fffaf4] px-4 py-9 text-[#292622]"><div className="mx-auto max-w-3xl">
    <Link href="/account" className="inline-flex items-center gap-2 text-sm font-bold text-[#777168]"><ArrowLeft size={17}/> Rudi Account Center</Link>
    <header className="my-7 rounded-3xl bg-[#292622] p-7 text-white"><ShieldCheck size={32} className="text-[#f5b942]"/><p className="mt-4 text-xs font-bold tracking-widest text-[#f5b942]">ACCOUNT PROTECTION</p><h1 className="mt-2 text-3xl font-black">Usalama wa Akaunti</h1><p className="mt-2 text-sm text-[#d5cec3]">Linda akaunti yako na dhibiti nenosiri lako.</p></header>
    <section className="rounded-3xl border border-[#eee5d8] bg-white p-6 sm:p-8">
      <div className="flex items-center gap-3 rounded-xl bg-[#f7f5f0] p-4"><Mail className="text-[#d98b00]"/><div className="min-w-0"><p className="text-xs text-[#918a80]">Akaunti iliyothibitishwa kuingia</p><p className="break-all text-sm font-bold">{user.email}</p></div></div>
      <h2 className="mt-7 flex items-center gap-2 text-lg font-black"><KeyRound className="text-[#d98b00]"/> Badilisha nenosiri</h2>
      <form onSubmit={changePassword} className="mt-4 space-y-4">
        <label className="block text-sm font-bold">Nenosiri la sasa<div className="relative"><input required type={showCurrent?"text":"password"} autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} className={field}/><button type="button" aria-label="Onyesha au ficha nenosiri la sasa" onClick={()=>setShowCurrent(v=>!v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777168]">{showCurrent?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
        <label className="block text-sm font-bold">Nenosiri jipya<div className="relative"><input required minLength={8} type={showNew?"text":"password"} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className={field}/><button type="button" aria-label="Onyesha au ficha nenosiri jipya" onClick={()=>setShowNew(v=>!v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777168]">{showNew?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
        <div><div className="flex justify-between text-xs text-[#777168]"><span>Nguvu ya nenosiri</span><span>{password?strength<=2?"Dhaifu":strength<=4?"Wastani":"Imara":"—"}</span></div><div className="mt-2 grid grid-cols-5 gap-1">{[1,2,3,4,5].map(n=><span key={n} className={`h-1.5 rounded-full ${strength>=n?"bg-[#e79508]":"bg-[#eee5d8]"}`}/>)}</div><p className="mt-2 text-xs text-[#918a80]">Tumia herufi kubwa na ndogo, namba na alama maalumu kwa usalama zaidi.</p></div>
        <label className="block text-sm font-bold">Thibitisha nenosiri jipya<div className="relative"><input required minLength={8} type={showConfirm?"text":"password"} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} className={field}/><button type="button" aria-label="Onyesha au ficha uthibitisho wa nenosiri" onClick={()=>setShowConfirm(v=>!v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777168]">{showConfirm?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
        {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message&&<p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-700">{message}</p>}
        <button disabled={busy} className="rounded-xl bg-[#e79508] px-5 py-3 text-sm font-black text-white disabled:opacity-60">{busy?"Inabadilisha...":"Hifadhi nenosiri jipya"}</button>
      </form>
      <p className="mt-5 text-xs leading-5 text-[#777168]">Nenosiri halihifadhiwi kwenye profile. Mfumo unathibitisha nenosiri la sasa kupitia Supabase Auth kabla ya kubadilisha.</p><Link href="/forgot-password" className="mt-4 inline-block text-sm font-bold text-[#bd7900]">Umesahau nenosiri? Rejesha hapa.</Link>
    </section>
    <div className="mt-5"><OrderConfirmationPinManager /></div>
  </div></main>;
}
