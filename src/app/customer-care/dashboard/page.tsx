"use client";
import { useCallback,useEffect,useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw,ShieldCheck,LogOut,Headset } from "lucide-react";
import { supabase } from "@/lib/supabase";
type Ticket={id:string;reference_number:string;full_name:string;email_masked:string;phone_masked:string;category:string;order_number:string|null;subject:string;description:string;status:"Open"|"In Progress"|"Awaiting Customer Response"|"Resolved"|"Closed";created_at:string;updated_at:string};
const statuses:Ticket["status"][]=["Open","In Progress","Awaiting Customer Response","Resolved","Closed"];
export default function CustomerCareDashboardPage(){
 const router=useRouter(); const [rows,setRows]=useState<Ticket[]>([]); const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState<string|null>(null); const [error,setError]=useState(""); const [filter,setFilter]=useState("All");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const {data:userData,error:authError}=await supabase.auth.getUser();
  if(authError||!userData.user){router.replace("/customer-care/login");setLoading(false);return;}
  const {data:staff,error:staffError}=await supabase.from("support_staff_memberships").select("user_id,is_active")
   .eq("user_id",userData.user.id).eq("is_active",true).maybeSingle();
  if(staffError||!staff){await supabase.auth.signOut();router.replace("/customer-care/login");setLoading(false);return;}
  const {data,error:listError}=await supabase.rpc("customer_care_staff_list_requests");
  if(listError)setError(listError.message.includes("does not exist")?"Customer Care migration haijawekwa Supabase bado.":"Imeshindikana kupakia maombi. Hakikisha migration imewekwa na staff ameidhinishwa.");
  else setRows((data??[]) as Ticket[]);
  setLoading(false);
 },[router]);
 useEffect(()=>{void load();},[load]);
 async function updateStatus(id:string,status:Ticket["status"]){
  setSaving(id);setError("");
  const {error:updateError}=await supabase.rpc("customer_care_staff_update_request_status",{p_request_id:id,p_status:status});
  if(updateError)setError("Imeshindikana kubadilisha hali ya ombi: "+updateError.message);else await load();
  setSaving(null);
 }
 async function signOut(){await supabase.auth.signOut();router.replace("/customer-care/login");router.refresh();}
 const visible=filter==="All"?rows:rows.filter(row=>row.status===filter);
 const pending=rows.filter(row=>row.status==="Open"||row.status==="In Progress").length;
 return <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]"><div className="mx-auto max-w-6xl">
  <div className="flex flex-wrap items-center justify-between gap-4"><Link href="/" className="text-sm font-bold text-[#8a6a3d]">← SELBU MARKET</Link><button onClick={()=>void signOut()} className="inline-flex items-center gap-2 rounded-xl border border-[#e9e1d4] bg-white px-4 py-2 text-sm font-bold"><LogOut size={16}/> Toka</button></div>
  <header className="my-7 rounded-3xl bg-[#292622] p-7 text-white sm:p-9"><div className="flex items-center gap-3 text-[#f5b942]"><Headset size={28}/><span className="text-xs font-black tracking-widest">SELBU MARKET · STAFF WORKSPACE</span></div><h1 className="mt-3 text-3xl font-black">Customer Care Dashboard</h1><p className="mt-2 text-sm text-white/70">Simamia maombi ya wateja kwa ruhusa maalumu. Mawasiliano yamefichwa kwa sehemu.</p><div className="mt-5 flex flex-wrap gap-5 text-sm"><span><strong className="text-[#f5b942]">{rows.length}</strong> Maombi yote</span><span><strong className="text-[#f5b942]">{pending}</strong> Yanayohitaji hatua</span><span className="inline-flex items-center gap-1"><ShieldCheck size={15}/> Staff access</span></div></header>
  <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">Maombi ya Wateja</h2><p className="text-sm text-[#777168]">Orodha ya hivi karibuni (hadi 200).</p></div><div className="flex items-center gap-2"><select value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-xl border border-[#e9e1d4] bg-white px-3 py-2.5 text-sm"><option value="All">Hali zote</option>{statuses.map(s=><option key={s}>{s}</option>)}</select><button onClick={()=>void load()} disabled={loading} aria-label="Refresh" className="rounded-xl border border-[#e9e1d4] bg-white p-3 disabled:opacity-50"><RefreshCw size={17} className={loading?"animate-spin":""}/></button></div></div>
  {error&&<p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {loading?<p className="py-10 text-center text-sm text-[#777168]">Inapakia maombi...</p>:visible.length===0?<div className="rounded-2xl border border-[#eee5d8] bg-white p-8 text-center text-sm text-[#777168]">Hakuna maombi kwenye kundi hili.</div>:<div className="space-y-4">{visible.map(row=><article key={row.id} className="rounded-2xl border border-[#eee5d8] bg-white p-5 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-black tracking-wide text-[#bd7900]">{row.reference_number} · {row.category}</p><h3 className="mt-1 text-lg font-black">{row.subject}</h3><p className="mt-1 text-sm text-[#777168]">{row.full_name} · {row.email_masked} · {row.phone_masked}</p></div><span className="rounded-full bg-[#fff3dc] px-3 py-1 text-xs font-bold">{row.status}</span></div>
   <p className="mt-4 whitespace-pre-wrap text-sm leading-6">{row.description}</p><div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#f0ebe3] pt-4"><p className="text-xs text-[#777168]">Oda: {row.order_number||"Haikutajwa"} · {new Date(row.created_at).toLocaleString("sw-TZ")}</p><label className="flex items-center gap-2 text-xs font-bold">Badilisha hali<select disabled={saving===row.id} value={row.status} onChange={e=>void updateStatus(row.id,e.target.value as Ticket["status"])} className="rounded-lg border border-[#e9e1d4] bg-white px-3 py-2 text-xs">{statuses.map(s=><option key={s}>{s}</option>)}</select></label></div>
  </article>)}</div>}
 </div></main>;
}
