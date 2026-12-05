"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type PendingService = { id: string; provider_id: string; title: string; service_category: string; description: string; location: string; price: number; advance_amount: number; duration_minutes: number; created_at: string };

export default function AdminServicesPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [rows, setRows] = useState<PendingService[]>([]);
  const [mediaByService, setMediaByService] = useState<Record<string, string[]>>({});
  const [reasons, setReasons] = useState<Record<string,string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadRows = useCallback(async () => {
    const { data, error: queryError } = await supabase.from("marketplace_services")
      .select("id, provider_id, title, service_category, description, location, price, advance_amount, duration_minutes, created_at")
      .eq("status", "pending").eq("is_active", false).order("created_at", { ascending: true }).limit(100);
    if (queryError) throw queryError;
    const nextRows = (data ?? []) as PendingService[];
    setRows(nextRows);
    if (nextRows.length) {
      const { data: mediaRows } = await supabase.from("marketplace_service_media")
        .select("service_id, media_url").in("service_id", nextRows.map(row => row.id)).order("sort_order", { ascending: true });
      const grouped: Record<string, string[]> = {};
      for (const item of mediaRows ?? []) grouped[item.service_id] = [...(grouped[item.service_id] ?? []), item.media_url];
      setMediaByService(grouped);
    } else setMediaByService({});
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth.user) { router.replace("/login"); return; }
        const { data: admin, error: adminError } = await supabase.from("marketplace_admins").select("user_id").eq("user_id", auth.user.id).maybeSingle();
        if (adminError) throw adminError;
        if (!active) return;
        setAuthorized(Boolean(admin));
        if (admin) await loadRows();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kufungua service review.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, [loadRows, router]);

  async function decide(id: string, decision: "approve" | "reject") {
    const reason = reasons[id]?.trim() ?? "";
    if (decision === "reject" && (reason.length < 5 || reason.length > 1000)) { setError("Andika sababu ya kukataa yenye herufi 5 hadi 1,000."); return; }
    setSavingId(id); setError(""); setMessage("");
    const { data, error: rpcError } = await supabase.rpc("admin_review_service_v1", { p_service_id: id, p_decision: decision, p_reason: reason || null });
    if (rpcError || !data) setError(rpcError?.message ?? "Huduma haikupitiwa. Inawezekana tayari imebadilishwa.");
    else { setMessage(decision === "approve" ? "Huduma imeidhinishwa na sasa inaweza kuonekana sokoni." : "Huduma imekataliwa."); await loadRows(); }
    setSavingId("");
  }

  return (
    <main className="min-h-screen bg-[#faf8f4] px-4 py-8 text-[#292622] sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin/products" className="text-sm font-bold text-[#8a8175]">← Admin Center</Link>
        <h1 className="mt-5 text-3xl font-black">Service Moderation</h1>
        <p className="mt-2 text-sm text-[#777168]">Kagua huduma, maelezo, eneo na advance kabla ya kuziweka sokoni.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
        {loading ? <p className="py-12 text-center text-sm text-[#777168]">Inapakia...</p> : !authorized ? <p className="mt-6 rounded-xl bg-white p-6 text-sm font-bold text-red-700">Huna ruhusa ya kufungua ukurasa huu.</p> : rows.length === 0 ? <p className="mt-6 rounded-xl border border-dashed border-[#d8cbb8] bg-white p-10 text-center text-sm text-[#777168]">Hakuna huduma zinazosubiri ukaguzi.</p> : <div className="mt-6 space-y-4">{rows.map(row=><article key={row.id} className="rounded-2xl border border-[#e9e1d4] bg-white p-5"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-[10px] font-black uppercase text-[#a66c09]">{row.service_category}</p><h2 className="mt-1 text-xl font-black">{row.title}</h2><p className="mt-1 text-xs text-[#777168]">{row.location} · Provider {row.provider_id.slice(0,8)}</p></div><p className="text-xs text-[#8a8175]">{new Date(row.created_at).toLocaleString("sw-TZ")}</p></div><p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#625b53]">{row.description}</p>{mediaByService[row.id]?.length ? <div className="mt-4 flex flex-wrap gap-2">{mediaByService[row.id].map(url=><Image key={url} src={url} alt={row.title} width={120} height={90} unoptimized className="h-20 w-28 rounded-lg object-cover" />)}</div> : null}<div className="mt-4 flex flex-wrap gap-4 text-xs"><span>Bei: <strong>TSh {Number(row.price).toLocaleString("en-TZ")}</strong></span><span>Advance: <strong>TSh {Number(row.advance_amount).toLocaleString("en-TZ")}</strong></span><span>Muda: <strong>{row.duration_minutes} min</strong></span></div><label className="mt-4 block text-xs font-bold">Sababu ya kukataa (inahitajika ukikataa)<textarea value={reasons[row.id] ?? ""} onChange={e=>setReasons(current=>({...current,[row.id]:e.target.value}))} maxLength={1000} rows={2} className="mt-2 w-full rounded-xl border border-[#e9e1d4] p-3 font-normal" /></label><div className="mt-4 flex justify-end gap-2"><button type="button" disabled={savingId===row.id} onClick={()=>void decide(row.id,"reject")} className="rounded-lg border border-red-200 px-4 py-2.5 text-xs font-black text-red-700 disabled:opacity-50">Kataa</button><button type="button" disabled={savingId===row.id} onClick={()=>void decide(row.id,"approve")} className="rounded-lg bg-[#e79508] px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">{savingId===row.id?"Inahifadhi...":"Idhinisha huduma"}</button></div></article>)}</div>}
      </div>
    </main>
  );
}
