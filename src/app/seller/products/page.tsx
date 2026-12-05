
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { quantityUnitLabel } from "@/lib/product-quantity";

type Product = {
  id: number;
  created_at: string;
  name: string | null;
  description: string | null;
  price: number | string | null;
  category: string | null;
  image_url: string | null;
  stock: number | null;
  quantity_unit?: string;
  is_active: boolean | null;
  status: string;
  moderation_status: string;
  moderation_reason: string | null;
  moderation_checked_at: string | null;
  moderation_provider: string | null;
  archived_at: string | null;
};

export default function SellerProductsPage() {
  const router = useRouter();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [archivingId, setArchivingId] = useState<number | null>(null);

  useEffect(() => {
    async function loadProducts() {
      setLoading(true);
      setError("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        router.replace("/login");
        return;
      }

      const { data, error: productsError } = await supabase
        .from("products")
        .select(
          "id, created_at, name, description, price, category, image_url, stock, quantity_unit, is_active, status, moderation_status, moderation_reason, moderation_checked_at, moderation_provider, archived_at"
        )
        .eq("seller_id", authData.user.id)
        .order("created_at", { ascending: false });

      if (productsError) {
        setError(productsError.message);
        setProducts([]);
      } else {
        setProducts((data ?? []) as Product[]);
      }

      setLoading(false);
    }

    loadProducts();
  }, [router]);

  async function archiveProduct(product: Product) {
    if (product.archived_at) return;
    const confirmed = window.confirm(
      "Una uhakika unataka ku-archive bidhaa: " + (product.name ?? "Bidhaa") + "? Bidhaa haitauzwa tena, lakini historia ya oda na mauzo itabaki salama."
    );
    if (!confirmed) return;
    setArchivingId(product.id);
    setError("");
    setActionMessage("");
    try {
      const { data, error: archiveError } = await supabase.rpc("seller_archive_product", { p_product_id: product.id });
      if (archiveError) throw archiveError;
      if (!data || data.success !== true) throw new Error("Bidhaa haikuweza ku-archive.");
      setProducts((current) => current.map((item) => item.id === product.id ? { ...item, archived_at: new Date().toISOString(), is_active: false } : item));
      setActionMessage("Bidhaa imewekwa kwenye kumbukumbu. Historia ya oda haijafutwa.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana ku-archive bidhaa.");
    } finally {
      setArchivingId(null);
    }
  }
  function statusLabel(status: string) {
    const value = status.toLowerCase();

    if (value === "approved") return "Approved";
    if (value === "pending") return "Pending Review";
    if (value === "rejected") return "Rejected";

    return status || "Unknown";
  }

  function statusColor(status: string) {
    const value = status.toLowerCase();

    if (value === "approved") {
      return "bg-green-100 text-green-700";
    }

    if (value === "rejected") {
      return "bg-red-100 text-red-700";
    }

    return "bg-yellow-100 text-yellow-800";
  }

  const pendingCount = products.filter(
    (product) =>
      product.status.toLowerCase() === "pending" ||
      product.moderation_status.toLowerCase() === "pending"
  ).length;

  const approvedCount = products.filter(
    (product) =>
      product.status.toLowerCase() === "approved" ||
      product.moderation_status.toLowerCase() === "approved"
  ).length;

  const rejectedCount = products.filter(
    (product) =>
      product.status.toLowerCase() === "rejected" ||
      product.moderation_status.toLowerCase() === "rejected"
  ).length;

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link
          href="/seller"
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-[#8a8175] hover:text-[#e79508]"
        >
          ← Rudi kwenye Dashboard
        </Link>

        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="mb-2 text-sm font-bold uppercase tracking-widest text-[#e79508]">
              Seller Centre
            </p>

            <h1 className="text-3xl font-black sm:text-4xl">
              My Products
            </h1>

            <p className="mt-2 text-sm text-[#777168]">
              Simamia bidhaa zako zote kwenye SELBU MARKET.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link href="/seller/inventory" className="inline-flex items-center justify-center rounded-xl border border-[#e9d1aa] bg-white px-5 py-3 text-sm font-bold text-[#875500] hover:bg-[#fff7e9]">Historia ya Stock</Link>
            <Link href="/seller/products/new" className="inline-flex items-center justify-center rounded-xl bg-[#e79508] px-6 py-3 font-bold text-white shadow-sm transition hover:bg-[#cf8100]">+ Add New Product</Link>
          </div>
        </div>

        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#8a8175]">Total Products</p>
            <p className="mt-2 text-3xl font-black">
              {products.length}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#8a8175]">Pending Review</p>
            <p className="mt-2 text-3xl font-black text-yellow-600">
              {pendingCount}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#8a8175]">Approved</p>
            <p className="mt-2 text-3xl font-black text-green-600">
              {approvedCount}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-5">
            <p className="text-sm text-[#8a8175]">Rejected</p>
            <p className="mt-2 text-3xl font-black text-red-600">
              {rejectedCount}
            </p>
          </div>
        </div>

        {actionMessage && (
          <div role="status" className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{actionMessage}</div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-12 text-center">
            <p className="font-semibold text-[#777168]">
              Inapakia bidhaa zako...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            Imeshindikana kupakia bidhaa: {error}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-2xl border border-[#e9e1d4] bg-white p-12 text-center">
            <div className="mb-4 text-5xl">📦</div>

            <h2 className="text-xl font-black">
              Bado huna bidhaa
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm text-[#777168]">
              Bidhaa utakazoongeza zitaonekana hapa ili uweze kuzisimamia.
            </p>

            <Link
              href="/seller/products/new"
              className="mt-6 inline-flex rounded-xl bg-[#e79508] px-6 py-3 font-bold text-white hover:bg-[#cf8100]"
            >
              Ongeza Bidhaa Yako
            </Link>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#e9e1d4] bg-white">
            <div className="border-b border-[#e9e1d4] p-5">
              <h2 className="font-black">Your Product List</h2>

              <p className="mt-1 text-xs text-[#8a8175]">
                Bidhaa zako zimepangwa kuanzia iliyoongezwa hivi karibuni.
              </p>
            </div>

            <div className="divide-y divide-[#eee7dc]">
              {products.map((product) => (
                <div
                  key={product.id}
                  className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start"
                >
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#fffaf4]">
                    {product.image_url ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={product.image_url}
                          alt={product.name || "Product"}
                          className="h-full w-full object-cover"
                        />
                      </>
                    ) : (
                      <div className="flex h-full items-center justify-center text-3xl">
                        📦
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row">
                      <div>
                        <h3 className="font-black">
                          {product.name || "Unnamed Product"}
                        </h3>

                        <p className="mt-1 text-xs text-[#8a8175]">
                          {product.category || "No category"} · Product ID:{" "}
                          {product.id}
                        </p>
                      </div>

                      <span
                        className={`h-fit w-fit rounded-full px-3 py-1 text-xs font-bold ${product.archived_at ? "bg-gray-100 text-gray-700" : statusColor(product.status)}`}
                      >
                        {product.archived_at ? "Archived" : statusLabel(product.status)}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {!product.archived_at && (
                        <>
                          <Link href={`/seller/products/${product.id}/edit`} className="rounded-lg border border-[#e9d1aa] px-3 py-2 text-xs font-bold text-[#875500] hover:bg-[#fff7e9]">Hariri bidhaa</Link>
                          <button type="button" onClick={() => void archiveProduct(product)} disabled={archivingId === product.id} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">{archivingId === product.id ? "Ina-archive..." : "Archive bidhaa"}</button>
                        </>
                      )}
                      {product.archived_at && <p className="text-xs text-gray-600">Imehifadhiwa kwenye kumbukumbu; haiwezi kununuliwa tena.</p>}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                      <p>
                        Bei:{" "}
                        <strong>
                          TSh{" "}
                          {Number(product.price || 0).toLocaleString("en-TZ")}
                        </strong>
                      </p>

                      <p>
                        Stock: <strong>{product.stock ?? 0} {product.quantity_unit && product.quantity_unit !== "piece" ? quantityUnitLabel(product.quantity_unit) : ""}</strong>
                      </p>

                      <p>
                        Visibility:{" "}
                        <strong>
                          {product.is_active ? "Active" : "Inactive"}
                        </strong>
                      </p>
                    </div>

                    {product.moderation_status && (
                      <p className="mt-2 text-xs text-[#777168]">
                        Moderation: {product.moderation_status}
                        {product.moderation_provider
                          ? ` · Provider: ${product.moderation_provider}`
                          : ""}
                      </p>
                    )}

                    {product.moderation_reason && (
                      <p className="mt-2 rounded-lg bg-red-50 p-3 text-xs text-red-700">
                        Sababu ya moderation: {product.moderation_reason}
                      </p>
                    )}

                    <p className="mt-2 text-xs text-[#9a9185]">
                      Imeongezwa:{" "}
                      {new Date(product.created_at).toLocaleDateString("en-TZ")}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
