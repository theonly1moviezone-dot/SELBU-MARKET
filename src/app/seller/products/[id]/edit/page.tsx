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
  quantity_unit?: string;
  image_url: string | null;
  status?: string;
  moderation_status?: string;
  is_active?: boolean;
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
  const [quantityUnit, setQuantityUnit] = useState("piece");
  const [currentImage, setCurrentImage] = useState("");
  const [newImage, setNewImage] = useState<File | null>(null);
  const [gallery, setGallery] = useState<{ id: string; media_url: string }[]>([]);
  const [additionalImages, setAdditionalImages] = useState<File[]>([]);
  const [productVideo, setProductVideo] = useState<File | null>(null);
  const [existingVideo, setExistingVideo] = useState<{ id: string; media_url: string } | null>(null);
  const [isPendingReview, setIsPendingReview] = useState(false);
  const [initialContent, setInitialContent] = useState({ name: "", description: "", price: "", category: "", image: "", quantityUnit: "piece" });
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
        .select("id, name, description, price, category, stock, quantity_unit, image_url, status, moderation_status, is_active")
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
        setQuantityUnit(item.quantity_unit ?? "piece");
        setCurrentImage(item.image_url ?? "");
        setInitialContent({ name: item.name ?? "", description: item.description ?? "", price: String(item.price ?? ""), category: item.category ?? "", image: item.image_url ?? "", quantityUnit: item.quantity_unit ?? "piece" });
        setIsPendingReview(item.status === "pending" && item.moderation_status === "pending" && item.is_active === false);
        const { data: mediaRows } = await supabase.from("product_media")
          .select("id, media_url, media_type").eq("product_id", item.id).order("sort_order", { ascending: true });
        if (active) {
          const rows = (mediaRows ?? []) as { id: string; media_url: string; media_type: string }[];
          setGallery(rows.filter((row) => row.media_type === "image"));
          const video = rows.find((row) => row.media_type === "video");
          setExistingVideo(video ? { id: video.id, media_url: video.media_url } : null);
        }
      }
      setLoading(false);
    }
    void loadProduct();
    return () => { active = false; };
  }, [productId, router]);

  function handleVideoChange(file: File | null) {
    if (!file) { setProductVideo(null); return; }
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setError("Video lazima iwe MP4, WebM au MOV na isizidi MB 20.");
      setProductVideo(null);
      return;
    }
    setError("");
    setProductVideo(file);
  }

  function handleAdditionalImagesChange(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (gallery.length + selected.length > 7) {
      setError(`Unaweza kuwa na picha za ziada zisizozidi 7. Tayari una ${gallery.length}.`);
      setAdditionalImages([]);
      return;
    }
    const invalid = selected.find((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024);
    if (invalid) {
      setError("Picha lazima ziwe JPG, PNG au WebP na kila moja isizidi MB 5.");
      setAdditionalImages([]);
      return;
    }
    setError("");
    setAdditionalImages(selected);
  }

  async function removeProductVideo() {
    if (!existingVideo) return;
    if (!window.confirm("Una uhakika unataka kuondoa video hii ya bidhaa?")) return;
    setError("");
    try {
      const response = await fetch("/api/seller/product-video", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, mediaId: existingVideo.id }),
      });
      const result = await response.json() as { error?: string; cleanupPending?: boolean };
      if (!response.ok) throw new Error(result.error || "Video haikuweza kuondolewa.");
      setExistingVideo(null);
      setMessage(result.cleanupPending
        ? "Video imeondolewa kwenye bidhaa. Usafishaji wa faili ya Cloudinary unasubiri."
        : "Video imeondolewa kwenye bidhaa na Cloudinary.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Video haikuweza kuondolewa.");
    }
  }

  async function removeGalleryImage(item: { id: string; media_url: string }) {
    if (!window.confirm("Una uhakika unataka kuondoa picha hii ya ziada?")) return;
    setError("");
    const { error: deleteError } = await supabase.from("product_media").delete().eq("id", item.id).eq("product_id", productId);
    if (deleteError) { setError(deleteError.message); return; }
    setGallery((current) => current.filter((media) => media.id !== item.id));
    const ownedPath = getOwnedProductImagePath(item.media_url, sellerId);
    if (ownedPath) {
      const { error: storageError } = await supabase.storage.from("product-images").remove([ownedPath]);
      if (storageError) console.warn("SELBU: gallery row removed but storage cleanup needs review", storageError.message);
    }
  }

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
    const listingContentChanged = name.trim() !== initialContent.name
      || description.trim() !== initialContent.description
      || numericPrice !== Number(initialContent.price)
      || category !== initialContent.category
      || quantityUnit !== initialContent.quantityUnit
      || Boolean(newImage);
    if ((additionalImages.length > 0 || productVideo) && !isPendingReview && !listingContentChanged) {
      setError("Ili kuongeza picha kwenye bidhaa iliyoidhinishwa, badilisha angalau taarifa moja ya bidhaa. Itarudi kwenye ukaguzi kabla ya kuonekana tena.");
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
            quantity_unit: quantityUnit,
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

      let galleryWarning = "";
      if (additionalImages.length > 0) {
        const uploaded: { path: string; media_url: string; sort_order: number }[] = [];
        try {
          for (const [index, file] of additionalImages.entries()) {
            if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
              throw new Error("Picha za ziada lazima ziwe JPG, PNG au WebP na kila moja isizidi MB 5.");
            }
            const ext = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
            const path = `${sellerId}/${productId}/${crypto.randomUUID()}.${ext}`;
            const { error: galleryUploadError } = await supabase.storage.from("product-images").upload(path, file, {
              cacheControl: "3600", upsert: false, contentType: file.type,
            });
            if (galleryUploadError) throw galleryUploadError;
            uploaded.push({ path, media_url: supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl, sort_order: gallery.length + index + 1 });
          }
          const { data: mediaRows, error: mediaInsertError } = await supabase.from("product_media").insert(
            uploaded.map((item) => ({ product_id: productId, seller_id: sellerId, media_type: "image", media_url: item.media_url, sort_order: item.sort_order }))
          ).select("id, media_url");
          if (mediaInsertError) throw mediaInsertError;
          setGallery((current) => [...current, ...((mediaRows ?? []) as { id: string; media_url: string }[])]);
          setAdditionalImages([]);
        } catch (galleryCause) {
          if (uploaded.length) await supabase.storage.from("product-images").remove(uploaded.map((item) => item.path));
          galleryWarning = galleryCause instanceof Error ? galleryCause.message : "Picha za ziada hazikuhifadhiwa.";
        }
      }

      setIsPendingReview(true);
      setInitialContent({ name: name.trim(), description: description.trim(), price: String(numericPrice), category, image: imageUrl, quantityUnit });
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
      setAdditionalImages([]);
      if (productVideo) {
        try {
          const videoForm = new FormData();
          videoForm.set("video", productVideo);
          videoForm.set("productId", String(productId));
          const videoResponse = await fetch("/api/seller/product-video", { method: "POST", body: videoForm });
          const videoResult = await videoResponse.json() as { error?: string; media_id?: string; media_url?: string };
          if (!videoResponse.ok) throw new Error(videoResult.error || "Video haikuweza kuhifadhiwa.");
          setProductVideo(null);
          setExistingVideo({ id: videoResult.media_id ?? "", media_url: videoResult.media_url ?? "" });
        } catch (videoError) {
          galleryWarning += videoError instanceof Error ? ` Video haikuhifadhiwa: ${videoError.message}` : " Video haikuhifadhiwa.";
        }
      }
      setMessage(`Mabadiliko yamehifadhiwa na bidhaa imerudishwa kwenye ukaguzi wa SELBU MARKET.${galleryWarning ? ` Tahadhari: ${galleryWarning}` : ""}`);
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
              <select value={category} onChange={(e) => { setCategory(e.target.value); if (e.target.value !== "Animals & Plants") setQuantityUnit("piece"); }} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 font-normal">
                <option value="">Chagua category</option>
                {PRODUCT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.swahili}</option>)}
                {category && !PRODUCT_CATEGORIES.some((item) => item.value === category) && <option value={category}>{category}</option>}
              </select>
            </label>
            {category === "Animals & Plants" && (
              <label className="block rounded-xl border border-[#e9e1d4] bg-[#fffaf4] p-4 text-sm font-bold">Kipimo cha stock / bidhaa *
                <select value={quantityUnit} onChange={(e) => setQuantityUnit(e.target.value)} required className="mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 font-normal">
                  <option value="piece">Idadi (mnyama / bidhaa moja)</option><option value="animal">Mnyama</option><option value="plant">Mmea</option><option value="pair">Jozi</option><option value="dozen">Dazeni</option><option value="kg">Kilo (kg)</option><option value="gram">Gramu (g)</option><option value="litre">Lita (L)</option><option value="bag">Mfuko</option><option value="sack">Gunia</option><option value="crate">Kreti</option><option value="bunch">Fungu</option><option value="bundle">Mafungu</option><option value="seedling">Mche</option><option value="tree">Mti</option><option value="ton">Tani</option><option value="other">Kipimo kingine</option>
                </select>
              </label>
            )}
            <div>
              <p className="text-sm font-bold">Picha ya sasa</p>
              {currentImage ? <Image src={currentImage} alt="Picha ya bidhaa" width={144} height={144} unoptimized className="mt-2 h-36 w-36 rounded-xl object-cover" /> : <p className="mt-2 text-sm text-[#8a8175]">Hakuna picha</p>}
              <label className="mt-4 block text-sm font-bold">Badilisha picha (hiari)
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setNewImage(e.target.files?.[0] ?? null)} className="mt-2 block w-full text-sm font-normal" />
              </label>
              <p className="mt-1 text-xs text-[#8a8175]">Picha kuu pamoja na picha za ziada zinaweza kuonekana kwenye ukurasa wa bidhaa.</p>
              <div className="mt-5 rounded-xl border border-[#e9e1d4] p-4">
                <p className="text-sm font-bold">Video ya bidhaa</p>
                {existingVideo?.media_url ? <video src={existingVideo.media_url} controls muted playsInline preload="metadata" className="mt-3 max-h-64 w-full rounded-xl bg-black" /> : existingVideo ? <p className="mt-2 text-xs text-green-700">Video imeongezwa na itapatikana baada ya kuidhinishwa.</p> : <p className="mt-2 text-xs text-[#8a8175]">Hakuna video iliyowekwa.</p>}
                {existingVideo && <button type="button" onClick={() => void removeProductVideo()} className="mt-3 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Ondoa video</button>}
                {!existingVideo && <label className="mt-3 block text-sm font-semibold">Ongeza video (hiari)
                  <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(event) => handleVideoChange(event.target.files?.[0] ?? null)} className="mt-2 block w-full text-sm font-normal" />
                </label>}
                {productVideo && <p className="mt-2 text-xs text-[#746b61]">Imechaguliwa: {productVideo.name} · MB 20 max · sekunde 30 max · sauti itaondolewa.</p>}
                {!isPendingReview && productVideo && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Badilisha taarifa ya bidhaa pia ili irudi kwenye ukaguzi kabla ya kuongeza video.</p>}
              </div>
              <div className="mt-5">
                <p className="text-sm font-bold">Picha za ziada zilizopo ({gallery.length})</p>
                {gallery.length > 0 ? <div className="mt-3 flex flex-wrap gap-3">{gallery.map((item) => <div key={item.id} className="relative"><Image src={item.media_url} alt="Picha ya ziada ya bidhaa" width={104} height={104} unoptimized className="h-26 w-26 rounded-xl object-cover" /><button type="button" onClick={() => void removeGalleryImage(item)} className="mt-1 block w-full rounded-lg border border-red-200 px-2 py-1 text-xs font-bold text-red-700">Ondoa</button></div>)}</div> : <p className="mt-2 text-xs text-[#8a8175]">Bado hakuna picha za ziada.</p>}
                <label className="mt-4 block text-sm font-bold">Ongeza picha zaidi (hadi 7 kwa kila hatua)
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => handleAdditionalImagesChange(event.target.files)} className="mt-2 block w-full text-sm font-normal" />
                </label>
                {additionalImages.length > 0 && <p className="mt-1 text-xs text-[#8a8175]">{additionalImages.length} picha zimechaguliwa. Kila picha lazima isizidi MB 5.</p>}
                {!isPendingReview && additionalImages.length > 0 && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Kwa usalama, kuongeza picha kwenye bidhaa iliyokwishaidhinishwa kunahitaji mabadiliko ya taarifa za bidhaa ili irudi kwenye ukaguzi kwanza.</p>}
              </div>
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
