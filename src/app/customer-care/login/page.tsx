"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Headset, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function CustomerCareLoginPage() {
 const router=useRouter();
 const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
 const [busy,setBusy]=useState(false); const [error,setError]=useState("");
 async function submit(event:FormEvent<HTMLFormElement>) {
  event.preventDefault(); setBusy(true); setError("");
  try {
   const {data,error:signInError}=await supabase.auth.signInWithPassword({email:email.trim(),password});
   if(signInError) throw signInError;
   if(!data.user) throw new Error("Imeshindikana kuthibitisha akaunti.");
   const {data:membership,error:membershipError}=await supabase.from("support_staff_memberships")
    .select("user_id,is_active").eq("user_id",data.user.id).eq("is_active",true).maybeSingle();
   if(membershipError||!membership) {
    await supabase.auth.signOut();
    throw new Error("Akaunti hii haijaidhinishwa kuingia Customer Care. Wasiliana na msimamizi.");
   }
   router.replace("/customer-care/dashboard"); router.refresh();
  } catch(cause) { setError(cause instanceof Error?cause.message:"Imeshindikana kuingia."); }
  finally { setBusy(false); }
 }
 return <main className="grid min-h-screen place-items-center bg-[#fffaf4] px-4 py-10 text-[#292622]">
  <div className="w-full max-w-md"><Link href="/" className="text-sm font-bold text-[#8a6a3d]">← SELBU MARKET</Link>
   <section className="mt-5 rounded-3xl border border-[#eee5d8] bg-white p-7 shadow-sm sm:p-9">
    <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#292622] text-[#f5b942]"><Headset size={28}/></div>
    <p className="mt-5 text-xs font-black tracking-widest text-[#bd7900]">STAFF ACCESS ONLY</p>
    <h1 className="mt-2 text-2xl font-black">Customer Care Login</h1>
    <p className="mt-2 text-sm leading-6 text-[#777168]">Ingia kwa akaunti ya staff iliyoidhinishwa. Usajili wa staff haupatikani kwa umma.</p>
    <form onSubmit={submit} className="mt-6 space-y-4">
     <label className="block text-sm font-bold">Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 outline-none focus:border-[#e79508]"/></label>
     <label className="block text-sm font-bold">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 outline-none focus:border-[#e79508]"/></label>
     {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
     <button disabled={busy} className="w-full rounded-xl bg-[#e79508] px-5 py-3.5 font-black text-white disabled:opacity-50">{busy?"Inathibitisha...":"Ingia Customer Care"}</button>
    </form>
    <p className="mt-5 flex items-center gap-2 text-xs text-[#777168]"><ShieldCheck size={16}/> Hakuna uwezo wa kuingia kama mteja.</p>
   </section>
  </div>
 </main>;
}
