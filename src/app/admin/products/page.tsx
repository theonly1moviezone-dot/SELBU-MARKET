"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { quantityUnitLabel } from "@/lib/product-quantity";

type PendingProduct = {
  id: number;
  name: string;
  description: string | null;
  price: number;
  category: string | null;
  stock: number;
  quantity_unit?: string;
  image_url: string | null;
  seller_id: string | null;
  created_at: string;
  moderation_status: string | null;
  truthfulness_confirmed: boolean;
};

function money(value: number) {
  return new Intl.NumberFormat("sw-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function AdminProductsPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<PendingProduct[]>([]);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadRows = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from("products")
      .select("id, name, description, price, category, stock, quantity_unit, image_url, seller_id, created_at, moderation_status, truthfulness_confirmed")
      .eq("status", "pending")
      .eq("is_active", false)
      .eq("moderation_status", "pending")
      .order("created_at", { ascending: true })
      .limit(100);

    if (queryError) throw queryError;
    setRows((data ?? []) as PendingProduct[]);
  }, []);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth.user) {
          router.replace("/login");
          return;
        }

        const { data: admin, error: adminError } = await supabase
          .from("marketplace_admins")
          .select("user_id")
          .eq("user_id", auth.user.id)
          .maybeSingle();

        if (adminError) throw adminError;
        if (!active) return;
        setAuthorized(Boolean(admin));

        if (admin) await loadRows();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Imeshindikana kufungua product review.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();
    return () => { active = false; };
  }, [loadRows, router]);

  async function decide(productId: number, decision: "approve" | "reject") {
    const reason = reasons[productId]?.trim() ?? "";
    if (decision === "reject" && (reason.length < 5 || reason.length > 1000)) {
      setError("Andika sababu ya kukataa yenye herufi 5 hadi 1,000.");
      return;
    }

    setSavingId(productId);
    setError("");
    setMessage("");

    try {
      const { data, error: rpcError } = await supabase.rpc("admin_review_product_v1", {
        p_product_id: productId,
        p_decision: decision,
        p_reason: reason || null,
      });
      if (rpcError) throw rpcError;
      if (!data || data.success !== true) throw new Error("Uamuzi haukuthibitishwa na database.");

      setMessage(decision === "approve"
        ? "Bidhaa imeidhinishwa na sasa inaweza kuonekana sokoni ikiwa ina stock."
        : "Bidhaa imekataliwa na sababu imehifadhiwa.");
      await loadRows();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kuhifadhi uamuzi.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="text-sm font-bold text-[#777168]">← SELBU MARKET</Link> <Link href="/admin/services" className="ml-4 text-sm font-bold text-[#a66c09]">Service Moderation →</Link>
        <header className="my-7">
          <p className="text-xs font-black tracking-widest text-[#e79508]">ADMIN CENTER</p>
          <h1 className="mt-2 text-3xl font-black">Product Approval & Moderation</h1>
          <p className="mt-2 text-sm text-[#777168]">Kagua taarifa, picha, bei na uthibitisho wa muuzaji kabla ya kuidhinisha bidhaa.</p>
        </header>

        {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</p>}

        {loading ? <p className="py-12 text-sm text-[#777168]">Inapakia bidhaa zinazosubiri ukaguzi...</p>
          : !authorized ? (
            <div className="rounded-2xl border border-red-200 bg-white p-6">
              <h2 className="font-black">Access denied</h2>
              <p className="mt-2 text-sm text-[#777168]">Akaunti hii haijaongezwa kwenye marketplace administrator allow-list.</p>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-[#777168]">{rows.length} bidhaa zinasubiri ukaguzi (hadi 100 kwa ukurasa).</p>
              <div className="space-y-4">
                {rows.map((product) => (
                  <article key={product.id} className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-black">{product.name}</h2>
                        <p className="mt-1 text-xs text-[#827b72]">Product #{product.id} · {product.category ?? "No category"} · {new Date(product.created_at).toLocaleString("sw-TZ")}</p>
                      </div>
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">PENDING REVIEW</span>
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
                      <div>
                        <p className="whitespace-pre-wrap text-sm leading-6">{product.description || "Hakuna maelezo."}</p>
                        <div className="mt-3 flex flex-wrap gap-4 text-sm">
                          <span><strong>Bei:</strong> {money(Number(product.price))}</span>
                          <span><strong>Stock:</strong> {product.stock} {product.quantity_unit && product.quantity_unit !== "piece" ? quantityUnitLabel(product.quantity_unit) : ""}</span>
                          <span><strong>Truthfulness:</strong> {product.truthfulness_confirmed ? "Confirmed" : "Missing"}</span>
                        </div>
                        <p className="mt-2 break-all text-xs text-[#827b72]">Seller ID: {product.seller_id ?? "Missing seller"}</p>
                        {product.image_url && <a href={product.image_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-bold text-[#9a6200] underline">Fungua picha ya bidhaa</a>}
                      </div>
                    </div>
                    <div className="mt-5 border-t border-[#eee8df] pt-4">
                      <label className="block text-sm font-bold" htmlFor={`reason-${product.id}`}>Sababu ya kukataa (inahitajika ukikataa)</label>
                      <textarea id={`reason-${product.id}`} value={reasons[product.id] ?? ""} onChange={(event) => setReasons((current) => ({ ...current, [product.id]: event.target.value }))} rows={2} maxLength={1000} placeholder="Eleza tatizo la bidhaa ikiwa inahitaji kukataliwa..." className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-3 py-2 text-sm" />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" disabled={savingId === product.id || !product.seller_id || !product.truthfulness_confirmed || product.stock < 1 || !product.image_url} onClick={() => void decide(product.id, "approve")} className="rounded-lg bg-[#e79508] px-4 py-2.5 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50">APPROVE PRODUCT</button>
                        <button type="button" disabled={savingId === product.id} onClick={() => void decide(product.id, "reject")} className="rounded-lg border border-red-200 px-4 py-2.5 text-xs font-black text-red-700 disabled:opacity-50">REJECT WITH REASON</button>
                      </div>
                    </div>
                  </article>
                ))}
                {rows.length === 0 && <div className="rounded-2xl border border-[#e9e1d4] bg-white p-10 text-center text-sm text-[#777168]">Hakuna bidhaa zinazosubiri ukaguzi.</div>}
              </div>
            </>
          )}
      </div>
    </main>
  );
}
