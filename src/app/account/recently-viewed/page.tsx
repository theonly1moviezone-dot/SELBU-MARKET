"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/shared/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
type Row = { product_id: number; viewed_at: string };
type Product = { id: number; name: string; category: string | null };
export default function RecentlyViewedPage() {
 const { user, loading: authLoading } = useAuth(); const { language } = useLanguage(); const sw = language === "sw";
 const [items,setItems] = useState<Array<{product:Product; viewedAt:string}>>([]); const [loading,setLoading] = useState(true); const [error,setError] = useState("");
 useEffect(() => { let active=true; async function load(){ if(authLoading)return; if(!user){setItems([]);setLoading(false);return;} setLoading(true);setError("");
  const h=await supabase.from("buyer_recently_viewed_products").select("product_id,viewed_at").eq("user_id",user.id).order("viewed_at",{ascending:false}).limit(24);
  if(h.error){if(active){setError(sw?"Imeshindikana kupakia historia yako.":"We couldn't load your history.");setLoading(false);}return;}
  const rows=(h.data??[]) as Row[]; if(!rows.length){if(active){setItems([]);setLoading(false);}return;}
  const p=await supabase.from("products").select("id,name,category").in("id",rows.map(x=>x.product_id)).eq("is_active",true).eq("status","active").eq("moderation_status","approved").gt("stock",0).is("archived_at",null);
  if(p.error){if(active){setError(sw?"Imeshindikana kupakia bidhaa.":"We couldn't load products.");setLoading(false);}return;}
  const map=new Map(((p.data??[]) as Product[]).map(x=>[x.id,x])); const ordered=rows.flatMap(x=>{const product=map.get(x.product_id);return product?[{product,viewedAt:x.viewed_at}]:[];}); if(active){setItems(ordered);setLoading(false);}
 } void load(); return ()=>{active=false;}; },[user,authLoading,sw]);
 return <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]"><div className="mx-auto max-w-5xl"><Link href="/account" className="text-sm font-bold text-[#a66a00]">← {sw?"Akaunti yangu":"My account"}</Link><h1 className="mt-5 text-3xl font-black">{sw?"Bidhaa ulizotazama":"Recently viewed"}</h1><p className="mt-2 text-sm text-[#777168]">{sw?"Historia hii ni ya akaunti yako pekee.":"This history is private to your account."}</p>
 {loading?<p className="mt-8">{sw?"Inapakia...":"Loading..."}</p>:error?<p role="alert" className="mt-8 rounded-xl bg-red-50 p-4 text-red-700">{error}</p>:!user?<p className="mt-8">{sw?"Ingia kuona historia yako.":"Sign in to view your history."} <Link href="/login" className="font-bold">{sw?"Ingia":"Sign in"}</Link></p>:!items.length?<p className="mt-8 rounded-xl border bg-white p-6">{sw?"Bado hakuna bidhaa ulizotazama.":"No recently viewed products yet."}</p>:<ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map(x=><li key={x.product.id} className="rounded-xl border border-[#e9e1d4] bg-white p-4"><Link href={`/products/${x.product.id}`} className="font-bold hover:text-[#a66a00]">{x.product.name}</Link><p className="mt-1 text-xs text-[#8a8175]">{x.product.category??"Bidhaa"} · {new Date(x.viewedAt).toLocaleString(sw?"sw-TZ":"en-TZ")}</p></li>)}</ul>}</div></main>;
}
