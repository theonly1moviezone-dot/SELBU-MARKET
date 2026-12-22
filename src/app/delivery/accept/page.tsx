"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {supabase} from "@/lib/supabase";
export default function DeliveryAcceptPage(){
 const router=useRouter();const [message,setMessage]=useState("Inathibitisha invitation ya delivery...");
 useEffect(()=>{let active=true;async function run(){try{
  const fragment=window.location.hash.startsWith("#")?new URLSearchParams(window.location.hash.slice(1)):new URLSearchParams();
  const token=fragment.get("invite");
  if(token){window.history.replaceState(null,"",window.location.pathname+window.location.search);const staged=await fetch("/api/delivery/invitations/stage",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",credentials:"same-origin",body:JSON.stringify({token})});if(!staged.ok)throw new Error("Invitation haipatikani au imeharibika.");}
  const {data}=await supabase.auth.getUser();if(!data.user){router.replace("/login?next="+encodeURIComponent("/delivery/accept"));return;}
  const response=await fetch("/api/delivery/invitations/accept",{method:"POST",cache:"no-store",credentials:"same-origin"});const result=await response.json();
  if(!response.ok||!result.success)throw new Error(result.error||"Invitation haipatikani au muda wake umeisha.");router.replace("/delivery");
 }catch(e){if(active)setMessage(e instanceof Error?e.message:"Imeshindikana kukubali invitation.");}}
 void run();return()=>{active=false;};},[router]);
 return <main className="grid min-h-screen place-items-center bg-[#fffaf4] p-5 text-[#292622]"><section className="w-full max-w-md rounded-2xl border border-[#e9e1d4] bg-white p-6 text-center"><h1 className="text-xl font-black">SELBU Delivery</h1><p role="status" className="mt-3 text-sm text-[#6e675d]">{message}</p><p className="mt-3 text-xs text-[#8a8175]">Invitation hii inaruhusu kazi moja tu. Haimpi mtu ruhusa ya kuona akaunti au oda nyingine.</p></section></main>;
}
