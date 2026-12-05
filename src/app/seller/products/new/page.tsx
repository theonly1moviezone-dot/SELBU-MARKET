
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { supabase } from "@/lib/supabase";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { quantityUnitLabel } from "@/lib/product-quantity";
import { PRODUCT_TRUTHFULNESS_POLICY_VERSION, validateProductListingText } from "@/lib/policy-enforcement";

const money = (amount: number) =>
  new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 0,
  }).format(amount);


export default function NewProductPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [quantityUnit, setQuantityUnit] = useState("piece");
  const [stock, setStock] = useState("1");
  const [image, setImage] = useState<File | null>(null);
  const [additionalImages, setAdditionalImages] = useState<File[]>([]);
  const [productVideo, setProductVideo] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [truthfulnessConfirmed, setTruthfulnessConfirmed] = useState(false);
  const [commissionQuote, setCommissionQuote] = useState<{ commission_rate: number; commission_amount: number; customer_price: number } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  useEffect(() => {
    return () => {
      if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const numericPrice = Number(price) || 0;

  useEffect(() => {
    let active = true;

    async function loadCommissionQuote() {
      if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
        if (active) {
          setCommissionQuote(null);
          setQuoteLoading(false);
        }
        return;
      }

      setQuoteLoading(true);
      setCommissionQuote(null);

      try {
        const { data, error: quoteError } = await supabase.rpc(
          "get_selbu_commission_quote_v1",
          { p_seller_price: numericPrice }
        );

        if (!active) return;
        if (quoteError) {
          console.error("SELBU COMMISSION QUOTE ERROR:", quoteError.message);
          setCommissionQuote(null);
          return;
        }

        const row = Array.isArray(data) ? data[0] : data;
        if (!row) {
          setCommissionQuote(null);
          return;
        }

        setCommissionQuote({
          commission_rate: Number(row.commission_rate),
          commission_amount: Number(row.commission_amount),
          customer_price: Number(row.customer_price),
        });
      } catch (quoteError) {
        if (!active) return;
        console.error("SELBU COMMISSION QUOTE REQUEST FAILED:", quoteError);
        setCommissionQuote(null);
      } finally {
        if (active) setQuoteLoading(false);
      }
    }

    void Promise.resolve().then(loadCommissionQuote);
    return () => { active = false; };
  }, [numericPrice]);

  const commissionRate = commissionQuote?.commission_rate ?? 0;
  const commissionAmount = commissionQuote?.commission_amount ?? 0;
  const finalPrice = commissionQuote?.customer_price ?? 0;

  function handleAdditionalImagesChange(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (selected.length > 7) {
      setError("Unaweza kuweka hadi picha 7 za ziada (pamoja na picha kuu jumla 8).");
      setAdditionalImages([]);
      return;
    }
    const invalid = selected.find((file) =>
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024
    );
    if (invalid) {
      setError("Picha za ziada lazima ziwe JPG, PNG au WebP na kila moja isizidi MB 5.");
      setAdditionalImages([]);
      return;
    }
    setError("");
    setAdditionalImages(selected);
  }

  function handleVideoChange(file: File | null) {
    if (!file) { setProductVideo(null); return; }
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type)) {
      setError("Video lazima iwe MP4, WebM au MOV.");
      setProductVideo(null);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("Video isizidi MB 20 kabla ya kuchakatwa.");
      setProductVideo(null);
      return;
    }
    setError("");
    setProductVideo(file);
  }

  function handleImageChange(file: File | null) {
    setImage(file);
    setPreview("");

    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Tafadhali chagua picha pekee.");
      setImage(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Picha isizidi MB 5.");
      setImage(null);
      return;
    }

    setError("");
    setPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    const numericPrice = Number(price);
    const numericStock = Number(stock);

    if (!name.trim() || !description.trim() || !category.trim()) {
      setError("Jaza taarifa zote zinazohitajika.");
      return;
    }

    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setError("Weka bei sahihi ya bidhaa.");
      return;
    }

    if (!Number.isInteger(numericStock) || numericStock < 1) {
      setError("Weka idadi sahihi ya bidhaa.");
      return;
    }

    if (!image) {
      setError("Tafadhali chagua picha ya bidhaa.");
      return;
    }

    const policyFindings = validateProductListingText(name, description);
    if (policyFindings.length > 0) {
      setError(policyFindings.map((finding) => finding.message).join(" "));
      return;
    }

    if (!commissionQuote || quoteLoading) {
      setError("Bei ya mnunuzi haijaweza kuthibitishwa kutoka commission tiers za database.");
      return;
    }

    if (!truthfulnessConfirmed) {
      setError("Thibitisha kwanza kuwa taarifa za bidhaa ni za kweli kabla ya kutuma.");
      return;
    }

    setLoading(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        setError("Tafadhali ingia kwenye akaunti yako kwanza.");
        return;
      }

      const user = authData.user;
      const extension = image.type === "image/jpeg" ? "jpg" : image.type.split("/")[1];
      const imagePath = `${user.id}/${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(imagePath, image, {
          cacheControl: "3600",
          upsert: false,
          contentType: image.type,
        });

      if (uploadError) {
        throw new Error(`Picha haikupakiwa: ${uploadError.message}`);
      }

      const { data: imageData } = supabase.storage
        .from("product-images")
        .getPublicUrl(imagePath);

      const { data: createdProduct, error: insertError } = await supabase
        .from("products")
        .insert({
          seller_id: user.id,
          name: name.trim(),
          description: description.trim(),
          price: numericPrice,
          category: category.trim(),
          stock: numericStock,
          quantity_unit: quantityUnit,
          image_url: imageData.publicUrl,
          is_active: false,
          status: "pending",
          truthfulness_confirmed: true,
          truthfulness_policy_version: PRODUCT_TRUTHFULNESS_POLICY_VERSION,
        })
        .select("id")
        .single();

      if (insertError || !createdProduct) {
        await supabase.storage
          .from("product-images")
          .remove([imagePath]);

        throw new Error(`Bidhaa haikuhifadhiwa: ${insertError?.message ?? "Hakuna taarifa ya bidhaa iliyorudishwa na database."}`);
      }

      let galleryWarning = "";
      if (additionalImages.length > 0) {
        const uploaded: { path: string; media_url: string; sort_order: number }[] = [];
        try {
          for (const [index, file] of additionalImages.entries()) {
            const ext = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
            const path = `${user.id}/${createdProduct.id}/${crypto.randomUUID()}.${ext}`;
            const { error: galleryUploadError } = await supabase.storage
              .from("product-images")
              .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
            if (galleryUploadError) throw galleryUploadError;
            const publicUrl = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
            uploaded.push({ path, media_url: publicUrl, sort_order: index + 1 });
          }
          const { error: galleryInsertError } = await supabase.from("product_media").insert(
            uploaded.map((item) => ({
              product_id: createdProduct.id,
              seller_id: user.id,
              media_type: "image",
              media_url: item.media_url,
              sort_order: item.sort_order,
            }))
          );
          if (galleryInsertError) throw galleryInsertError;
        } catch (galleryError) {
          const paths = uploaded.map((item) => item.path);
          if (paths.length) {
            await supabase.storage.from("product-images").remove(paths);
          }
          galleryWarning = galleryError instanceof Error
            ? ` Bidhaa imetumwa, lakini picha za ziada hazikuhifadhiwa: ${galleryError.message}`
            : " Bidhaa imetumwa, lakini picha za ziada hazikuhifadhiwa.";
        }
      }

      if (productVideo) {
        try {
          const videoForm = new FormData();
          videoForm.set("video", productVideo);
          videoForm.set("productId", String(createdProduct.id));
          const videoResponse = await fetch("/api/seller/product-video", { method: "POST", body: videoForm });
          const videoResult = await videoResponse.json() as { error?: string; message?: string };
          if (!videoResponse.ok) throw new Error(videoResult.error || "Video haikuweza kuhifadhiwa.");
        } catch (videoError) {
          galleryWarning += videoError instanceof Error ? ` Video haikuhifadhiwa: ${videoError.message}` : " Video haikuhifadhiwa.";
        }
      }

      setMessage(`Bidhaa yako imetumwa kwa ajili ya ukaguzi!${galleryWarning}`);
      setName("");
      setDescription("");
      setPrice("");
      setCategory("");
      setStock("1");
      setTruthfulnessConfirmed(false);
      setImage(null);
      setAdditionalImages([]);
      setPreview("");

      setTimeout(() => {
        router.push("/seller");
      }, 1800);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Kuna tatizo limetokea. Jaribu tena."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/seller"
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-[#8a8175] hover:text-[#e79508]"
        >
          ← Rudi kwenye Dashboard
        </Link>

        <div className="mb-8">
          <p className="mb-2 text-sm font-bold uppercase tracking-widest text-[#e79508]">
            Seller Centre
          </p>
          <h1 className="text-3xl font-black sm:text-4xl">
            Post New Product
          </h1>
          <p className="mt-2 text-sm text-[#777168]">
            Jaza taarifa za bidhaa yako ili iweze kuwasilishwa sokoni.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-3xl border border-[#e9e1d4] bg-white p-5 shadow-sm sm:p-8"
        >
          <div>
            <label className="mb-2 block text-sm font-bold">
              Jina la bidhaa *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              placeholder="Mfano: Samsung Galaxy S24"
              className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none focus:border-[#e79508]"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-bold">
              Maelezo ya bidhaa *
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              minLength={20}
              maxLength={2000}
              rows={5}
              placeholder="Elezea hali na sifa za bidhaa yako..."
              className="w-full resize-y rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none focus:border-[#e79508]"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-bold">
                Bei yako (TSh) *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
                placeholder="Mfano: 150000"
                className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none focus:border-[#e79508]"
              />

              {numericPrice > 0 && Number.isFinite(numericPrice) && (
                <div className="mt-3 rounded-xl border border-[#f0dfc1] bg-[#fff7e9] p-4">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-[#777168]">Bei yako</span>
                    <strong>{money(numericPrice)}</strong>
                  </div>

                  <div className="mt-2 flex justify-between gap-3 text-sm">
                    <span className="text-[#777168]">
                      Commission ({commissionRate}%)
                    </span>
                    <strong>{money(commissionAmount)}</strong>
                  </div>

                  <div className="mt-3 border-t border-[#ead9bb] pt-3">
                    <p className="text-xs font-semibold text-[#755b30]">
                      BEI ITAKAYOONEKANA SOKONI
                    </p>
                    <p className="mt-1 text-xl font-black text-[#292622]">
                      {commissionQuote ? money(finalPrice) : quoteLoading ? "Inathibitisha..." : "Bei haijathibitishwa"}
                    </p>
                  </div>

                  <p className="mt-2 text-xs leading-5 text-[#8a8175]">
                    Hii ni bei ya mwisho ambayo mnunuzi ataiona.
                    Wewe utapokea bei yako uliyoingiza.
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">
                {category === "Animals & Plants" ? `Kiasi kilichopo (${quantityUnitLabel(quantityUnit)}) *` : "Idadi ya bidhaa *"}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                required
                className="w-full rounded-xl border border-[#e9e1d4] px-4 py-3 outline-none focus:border-[#e79508]"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-bold">
              Category *
            </label>
            <select
              value={category}
              onChange={(e) => { setCategory(e.target.value); if (e.target.value !== "Animals & Plants") setQuantityUnit("piece"); }}
              required
              className="w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 outline-none focus:border-[#e79508]"
            >
              <option value="">Chagua category</option>
              {PRODUCT_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>{item.swahili}</option>
              ))}
            </select>
          </div>

          {category === "Animals & Plants" && (
            <div className="rounded-xl border border-[#e9e1d4] bg-[#fffaf4] p-4">
              <label className="mb-2 block text-sm font-bold">Kipimo cha stock / bidhaa *</label>
              <select value={quantityUnit} onChange={(e) => setQuantityUnit(e.target.value)} required className="w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 outline-none focus:border-[#e79508]">
                <option value="piece">Idadi (mnyama / bidhaa moja)</option>
                <option value="animal">Mnyama</option>
                <option value="plant">Mmea</option>
                <option value="pair">Jozi</option>
                <option value="dozen">Dazeni</option>
                <option value="kg">Kilo (kg)</option>
                <option value="gram">Gramu (g)</option>
                <option value="litre">Lita (L)</option>
                <option value="bag">Mfuko</option>
                <option value="sack">Gunia</option>
                <option value="crate">Kreti</option>
                <option value="bunch">Fungu</option>
                <option value="bundle">Mafungu</option>
                <option value="seedling">Mche</option>
                <option value="tree">Mti</option>
                <option value="ton">Tani</option>
                <option value="other">Kipimo kingine</option>
              </select>
              <p className="mt-2 text-xs leading-5 text-[#8a8175]">Weka idadi ya wanyama au vipimo vya mazao/mimea vilivyopo. Mfumo utaonyesha kipimo hiki kwenye bidhaa.</p>
            </div>
          )}

          <div>
            <label className="mb-2 block text-sm font-bold">
              Picha kuu ya bidhaa *
            </label>

            <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-[#e9e1d4] bg-[#fffaf4] p-4 text-center hover:border-[#e79508]">
              {preview ? (
                <Image
                  src={preview}
                  alt="Product preview"
                  width={1200}
                  height={800}
                  unoptimized
                  className="max-h-64 w-full rounded-xl object-contain"
                />
              ) : (
                <>
                  <span className="mb-3 text-4xl">📷</span>
                  <span className="font-bold">
                    Bonyeza hapa kuchagua picha
                  </span>
                  <span className="mt-2 text-xs text-[#8a8175]">
                    JPG, PNG au WebP · Maximum 5MB
                  </span>
                </>
              )}

              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) =>
                  handleImageChange(e.target.files?.[0] || null)
                }
              />
            </label>

            {image && (
              <p className="mt-2 text-xs text-[#777168]">
                Picha iliyochaguliwa: {image.name}
              </p>
            )}
          </div>

          <div>
            <label className="mb-2 block text-sm font-bold">Video ya bidhaa (hiari · video 1)</label>
            <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(event) => handleVideoChange(event.target.files?.[0] ?? null)} className="block w-full rounded-xl border border-[#e9e1d4] bg-white p-3 text-sm" />
            <p className="mt-2 text-xs leading-5 text-[#8a8175]">MP4, WebM au MOV · hadi MB 20 kabla ya kuchakatwa · sekunde 30 au chini. SELBU itaondoa sauti na kubana video kiotomatiki. Video isiyo na captions au maandishi yaliyowekwa juu yake inapendekezwa.</p>
            {productVideo && <p className="mt-2 text-sm font-semibold text-[#5f574d]">Video imechaguliwa: {productVideo.name}</p>}
          </div>

          <div>
            <label className="mb-2 block text-sm font-bold">Picha za ziada (hiari)</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => handleAdditionalImagesChange(event.target.files)}
              className="block w-full rounded-xl border border-[#e9e1d4] bg-white p-3 text-sm"
            />
            <p className="mt-2 text-xs text-[#8a8175]">Ongeza hadi picha 7 za ziada. JPG, PNG au WebP; kila picha isizidi MB 5. Picha kuu pamoja na hizi zitakuwa jumla ya picha 8.</p>
            {additionalImages.length > 0 && (
              <p className="mt-2 text-sm font-semibold text-[#5f574d]">{additionalImages.length} picha za ziada zimechaguliwa.</p>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 p-4 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {message && (
            <div className="rounded-xl bg-green-50 p-4 text-sm font-medium text-green-700">
              {message}
            </div>
          )}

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

          <div className="rounded-xl bg-[#fff7e9] p-4 text-sm leading-6 text-[#755b30]">
            <strong>Ukaguzi wa bidhaa:</strong> Baada ya kutuma, bidhaa yako
            itaingia kwenye Pending Review. Itaonekana kwa wanunuzi baada ya
            kuidhinishwa na SELBU MARKET.
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#e79508] px-6 py-4 font-black text-white shadow-md transition hover:bg-[#cf8100] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Inatuma bidhaa..." : "Submit for Review →"}
          </button>
        </form>
      </div>
    </main>
  );
}
