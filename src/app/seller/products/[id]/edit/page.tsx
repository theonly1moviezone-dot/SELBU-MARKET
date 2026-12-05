"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { PRODUCT_TRUTHFULNESS_POLICY_VERSION, validateProductListingText } from "@/lib/policy-enforcement";

type Product = {
  id: number;
  name: string;
  description: string | null;
  price: number;
  category: string;
  stock: number;
  image_url: string | null;
};

function getOwnedProductImagePath(imageUrl: string, sellerId: string): string | null {
  const marker = "/storage/v1/object/public/product-images/";
  const markerIndex = imageUrl.indexOf(marker);
  if (markerIndex < 0) return null;

  try {
    const rawPath = imageUrl.slice(markerIndex + marker.length).split("?")[0];
    const path = decodeURIComponent(rawPath);
    return path.startsWith(`${sellerId}/`) ? path : null;
  } catch {
    return null;
  }
}

export default function EditSellerProductPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const productId = Number(params.id);
  const [sellerId, setSellerId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [stock, setStock] = useState("1");
  const [currentImage, setCurrentImage] = useState("");
  const [newImage, setNewImage] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [truthfulnessConfirmed, setTruthfulnessConfirmed] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadProduct() {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        router.replace("/login");
        return;
      }
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        setError("Namba ya bidhaa si sahihi.");
        setLoading(false);
        return;
      }
      const { data, error: queryError } = await supabase
        .from("products")
        .select("id, name, description, price, category, stock, image_url")
        .eq("id", productId)
        .eq("seller_id", auth.user.id)
        .maybeSingle();
      if (!active) return;
      if (queryError || !data) {
        setError("Bidhaa haijapatikana au si yako. Huwezi kuihariri.");
      } else {
        const item = data as Product;
        setSellerId(auth.user.id);
        setName(item.name ?? "");
        setDescription(item.description ?? "");
        setPrice(String(item.price ?? ""));
        setCategory(item.category ?? "");
        setStock(String(item.stock ?? 0));
        setCurrentImage(item.image_url ?? "");
      }
      setLoading(false);
    }
    void loadProduct();
    return () => { active = false; };
  }, [productId, router]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const numericPrice = Number(price);
    const numericStock = Number(stock);
    if (!name.trim() || !description.trim() || !category) {
      setError("Jaza jina, maelezo na category ya bidhaa.");
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setError("Weka bei sahihi inayozidi sifuri.");
      return;
    }
    if (!Number.isInteger(numericStock) || numericStock < 0) {
      setError("Stock lazima iwe namba kamili isiyopungua sifuri.");
      return;
    }
    const policyFindings = validateProductListingText(name, description);
    if (policyFindings.length > 0) {
      setError(policyFindings.map((finding) => finding.message).join(" "));
      return;
    }
    if (!truthfulnessConfirmed) {
      setError("Thibitisha kwanza kuwa taarifa za bidhaa ni za kweli kabla ya kuhifadhi.");
      return;
    }
    setSaving(true);
    try {
      let imageUrl = currentImage;
      let uploadedImagePath: string | null = null;

      if (newImage) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(newImage.type) || newImage.size > 5 * 1024 * 1024) {
          throw new Error("Chagua picha ya JPG, PNG au WebP isiyozidi MB 5.");
        }

        const extension = newImage.type === "image/jpeg" ? "jpg" : newImage.type.split("/")[1];
        uploadedImagePath = `${sellerId}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("product-images").upload(uploadedImagePath, newImage, {
          cacheControl: "3600",
          upsert: false,
          contentType: newImage.type,
        });
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from("product-images").getPublicUrl(uploadedImagePath).data.publicUrl;
      }

      try {
        const { data: updatedProduct, error: updateError } = await supabase
          .from("products")
          .update({
            name: name.trim(),
            description: description.trim(),
            price: numericPrice,
            category,
            stock: numericStock,
            image_url: imageUrl,
            truthfulness_confirmed: true,
            truthfulness_policy_version: PRODUCT_TRUTHFULNESS_POLICY_VERSION,
          })
          .eq("id", productId)
          .eq("seller_id", sellerId)
          .select("id")
          .maybeSingle();

        if (updateError) throw updateError;
        if (!updatedProduct) {
          throw new Error("Hakuna bidhaa iliyosasishwa. Huenda huna ruhusa ya kuihariri au bidhaa haipo tena.");
        }
      } catch (updateCause) {
        if (uploadedImagePath) {
          const { error: cleanupError } = await supabase.storage
            .from("product-images")
            .remove([uploadedImagePath]);
          if (cleanupError) console.error("SELBU: failed to clean up newly uploaded product image", cleanupError.message);
        }
        throw updateCause;
      }

      // Only remove the old image after the database confirms the new URL.
      // Never remove files outside this seller's own storage folder.
      if (uploadedImagePath && currentImage) {
        const oldImagePath = getOwnedProductImagePath(currentImage, sellerId);
        if (oldImagePath && oldImagePath !== uploadedImagePath) {
          const { error: cleanupError } = await supabase.storage
            .from("product-images")
            .remove([oldImagePath]);
          if (cleanupError) {
            console.warn("SELBU: product updated, but old image cleanup needs review", cleanupError.message);
          }
        }
      }

      setCurrentImage(imageUrl);
      setNewImage(null);
      setMessage("Mabadiliko yamehifadhiwa na bidhaa imerudishwa kwenye ukaguzi wa SELBU MARKET.");
      window.setTimeout(() => router.push("/seller/products"), 1400);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imeshindikana kuhifadhi mabadiliko.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#fffaf4] text-[#746b61]">Inapakia bidhaa...</main>;

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/seller/products" className="text-sm font-semibold text-[#8a8175] hover:text-[#e79508]">← Rudi kwenye bidhaa zangu</Link>
        <h1 className="mt-5 text-3xl font-black">Hariri bidhaa</h1>
        <p className="mt-2 text-sm text-[#746b61]">Unaweza kuhariri bidhaa zako tu. Mabadiliko yatahitaji ukaguzi tena kabla bidhaa haijaonekana sokoni.</p>
        {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {message && <div role="status" className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{message}</div>}
        {sellerId && (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5 rounded-2xl border border-[#e9e1d4] bg-white p-5 sm:p-8">
            <label className="block text-sm font-bold">Jina la bidhaa
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" />
            </label>
            <label className="block text-sm font-bold">Maelezo
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} minLength={20} maxLength={2000} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold">Bei ya muuzaji (TSh)
                <input type="number" min="1" step="1" value={price} onChange={(e) => setPrice(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" />
              </label>
              <label className="block text-sm font-bold">Stock
                <input type="number" min="0" step="1" value={stock} onChange={(e) => setStock(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] px-4 py-3 font-normal" />
              </label>
            </div>
            <label className="block text-sm font-bold">Category
              <select value={category} onChange={(e) => setCategory(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 font-normal">
                <option value="">Chagua category</option>
                {PRODUCT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.swahili}</option>)}
                {category && !PRODUCT_CATEGORIES.some((item) => item.value === category) && <option value={category}>{category}</option>}
              </select>
            </label>
            <div>
              <p className="text-sm font-bold">Picha ya sasa</p>
              {currentImage ? <Image src={currentImage} alt="Picha ya bidhaa" width={144} height={144} unoptimized className="mt-2 h-36 w-36 rounded-xl object-cover" /> : <p className="mt-2 text-sm text-[#8a8175]">Hakuna picha</p>}
              <label className="mt-4 block text-sm font-bold">Badilisha picha (hiari)
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setNewImage(e.target.files?.[0] ?? null)} className="mt-2 block w-full text-sm font-normal" />
              </label>
              <p className="mt-1 text-xs text-[#8a8175]">Picha moja ndiyo inayoungwa mkono na muundo wa sasa wa products.</p>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-[#e9e1d4] bg-white p-4 text-sm leading-6 text-[#51463a]">
              <input
                type="checkbox"
                checked={truthfulnessConfirmed}
                onChange={(event) => setTruthfulnessConfirmed(event.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-[#e79508]"
                required
              />
              <span>
                <strong>Uthibitisho wa ukweli wa bidhaa:</strong> Ninathibitisha kuwa taarifa, picha, bei, hali, upatikanaji na sifa nilizoweka ni sahihi na za kweli kadiri ya ufahamu wangu. Ninaelewa kuwa taarifa za kupotosha, bidhaa bandia, stock isiyo ya kweli na maelezo ya uongo vinakiuka sera za SELBU MARKET na vinaweza kusababisha akaunti yangu kuzuiwa.
              </span>
            </label>
            <button type="submit" disabled={saving} className="w-full rounded-xl bg-[#e79508] px-6 py-4 font-black text-white disabled:opacity-60">{saving ? "Inahifadhi..." : "Hifadhi mabadiliko"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
