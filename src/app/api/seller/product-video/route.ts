import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getAccessContext } from "@/lib/access-control";

const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 30;
const VIDEO_TRANSFORMATION = "ac_none,q_auto:eco,br_900k,c_limit,w_720,h_720,vc_h264,f_mp4";

function cloudinarySignature(params: Record<string, string>, apiSecret: string) {
  const canonical = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(canonical + apiSecret).digest("hex");
}

export async function POST(request: Request) {
  let uploadedPublicId: string | null = null;
  try {
    const accessContext = await getAccessContext();
    if (!accessContext) {
      return NextResponse.json({ error: "Ingia kwenye akaunti yako kwanza." }, { status: 401 });
    }
    if (accessContext.accountStatus === "suspended") {
      return NextResponse.json({ error: "Akaunti yako imesimamishwa." }, { status: 403 });
    }
    if (accessContext.sellerStatus !== "approved" || !accessContext.sellerRoleActive) {
      return NextResponse.json({ error: "Akaunti ya muuzaji haijaidhinishwa." }, { status: 403 });
    }
    const user = accessContext.user;
    const supabase = await createSupabaseServerClient();

    const form = await request.formData();
    const file = form.get("video");
    const productId = Number(form.get("productId"));
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Chagua video ya bidhaa." }, { status: 400 });
    }
    if (!Number.isSafeInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "Namba ya bidhaa si sahihi." }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_VIDEO_BYTES) {
      return NextResponse.json({ error: "Video lazima iwe na ukubwa usiozidi MB 20." }, { status: 413 });
    }
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type)) {
      return NextResponse.json({ error: "Tumia video ya MP4, WebM au MOV pekee." }, { status: 415 });
    }

    const { data: sellerApplication, error: sellerError } = await supabase
      .from("seller_applications")
      .select("status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (sellerError || sellerApplication?.status !== "approved") {
      return NextResponse.json({ error: "Akaunti ya muuzaji haijaidhinishwa." }, { status: 403 });
    }

    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, seller_id, is_active, status, moderation_status")
      .eq("id", productId)
      .eq("seller_id", user.id)
      .maybeSingle();
    if (productError || !product || product.is_active !== false || product.status !== "pending" || product.moderation_status !== "pending") {
      return NextResponse.json({ error: "Video inaweza kuongezwa tu kwenye bidhaa yako iliyo kwenye ukaguzi." }, { status: 403 });
    }

    const { data: existingVideo, error: existingVideoError } = await supabase
      .from("product_media")
      .select("id")
      .eq("product_id", productId)
      .eq("media_type", "video")
      .limit(1)
      .maybeSingle();
    if (existingVideoError) {
      return NextResponse.json({ error: "Imeshindikana kuthibitisha video zilizopo." }, { status: 500 });
    }
    if (existingVideo) {
      return NextResponse.json({ error: "Bidhaa hii tayari ina video moja. Ondoa video ya sasa kabla ya kuongeza nyingine." }, { status: 409 });
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json({ error: "Huduma ya video haijaunganishwa bado. Jaribu tena baadaye." }, { status: 503 });
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const folder = `selbu-market/products/${user.id}/${productId}`;
    const publicId = randomUUID();
    const signedParams = {
      folder,
      public_id: publicId,
      timestamp,
      transformation: VIDEO_TRANSFORMATION,
    };
    const signature = cloudinarySignature(signedParams, apiSecret);
    const cloudinaryForm = new FormData();
    cloudinaryForm.set("file", file, file.name);
    cloudinaryForm.set("api_key", apiKey);
    cloudinaryForm.set("timestamp", timestamp);
    cloudinaryForm.set("folder", folder);
    cloudinaryForm.set("public_id", publicId);
    cloudinaryForm.set("transformation", VIDEO_TRANSFORMATION);
    cloudinaryForm.set("signature", signature);

    const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/upload`, {
      method: "POST",
      body: cloudinaryForm,
      cache: "no-store",
    });
    const uploadResult = await uploadResponse.json() as {
      secure_url?: string;
      public_id?: string;
      bytes?: number;
      duration?: number;
      format?: string;
      error?: { message?: string };
    };

    if (!uploadResponse.ok || !uploadResult.secure_url || !uploadResult.public_id) {
      console.error("SELBU CLOUDINARY VIDEO UPLOAD ERROR:", uploadResult.error?.message ?? uploadResponse.status);
      return NextResponse.json({ error: "Video haikuweza kuchakatwa. Hakikisha faili ni video halisi kisha ujaribu tena." }, { status: 502 });
    }
    uploadedPublicId = uploadResult.public_id;

    if (typeof uploadResult.duration !== "number" || uploadResult.duration <= 0 || uploadResult.duration > MAX_VIDEO_SECONDS) {
      const destroyParams = { public_id: uploadedPublicId, timestamp: Math.floor(Date.now() / 1000).toString() };
      const destroySignature = cloudinarySignature(destroyParams, apiSecret);
      const destroyForm = new FormData();
      destroyForm.set("public_id", destroyParams.public_id);
      destroyForm.set("timestamp", destroyParams.timestamp);
      destroyForm.set("api_key", apiKey);
      destroyForm.set("signature", destroySignature);
      await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/destroy`, { method: "POST", body: destroyForm, cache: "no-store" });
      return NextResponse.json({ error: "Video lazima iwe na urefu wa sekunde 30 au chini." }, { status: 400 });
    }

    const { data: savedMedia, error: mediaInsertError } = await supabase.from("product_media").insert({
      product_id: productId,
      seller_id: user.id,
      media_type: "video",
      media_url: uploadResult.secure_url,
      cloudinary_public_id: uploadResult.public_id,
      media_bytes: uploadResult.bytes ?? null,
      video_duration_seconds: uploadResult.duration,
      sort_order: 20,
    }).select("id").single();
    if (mediaInsertError) {
      const destroyParams = { public_id: uploadedPublicId, timestamp: Math.floor(Date.now() / 1000).toString() };
      const destroyForm = new FormData();
      destroyForm.set("public_id", destroyParams.public_id);
      destroyForm.set("timestamp", destroyParams.timestamp);
      destroyForm.set("api_key", apiKey);
      destroyForm.set("signature", cloudinarySignature(destroyParams, apiSecret));
      await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/destroy`, { method: "POST", body: destroyForm, cache: "no-store" });
      console.error("SELBU PRODUCT VIDEO DB INSERT ERROR:", mediaInsertError.message);
      return NextResponse.json({ error: "Video imechakatwa lakini haikuweza kuunganishwa na bidhaa. Jaribu tena." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      media_id: savedMedia.id,
      media_url: uploadResult.secure_url,
      cloudinary_public_id: uploadResult.public_id,
      media_bytes: uploadResult.bytes ?? null,
      video_duration_seconds: uploadResult.duration,
      message: "Video imechakatwa: sauti imeondolewa na ukubwa umeboreshwa.",
    });
  } catch (error) {
    console.error("SELBU PRODUCT VIDEO ERROR:", error);
    return NextResponse.json({ error: "Kuna tatizo wakati wa kuchakata video. Jaribu tena." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const accessContext = await getAccessContext();
    if (!accessContext) {
      return NextResponse.json({ error: "Ingia kwenye akaunti yako kwanza." }, { status: 401 });
    }
    if (accessContext.accountStatus === "suspended") {
      return NextResponse.json({ error: "Akaunti yako imesimamishwa." }, { status: 403 });
    }
    if (accessContext.sellerStatus !== "approved" || !accessContext.sellerRoleActive) {
      return NextResponse.json({ error: "Akaunti ya muuzaji haijaidhinishwa." }, { status: 403 });
    }
    const user = accessContext.user;
    const supabase = await createSupabaseServerClient();
    const body = await request.json() as { productId?: unknown; mediaId?: unknown };
    const productId = Number(body.productId);
    const mediaId = typeof body.mediaId === "string" ? body.mediaId : "";
    if (!Number.isSafeInteger(productId) || productId <= 0 || !mediaId) {
      return NextResponse.json({ error: "Taarifa za video si sahihi." }, { status: 400 });
    }

    const { data: media, error: mediaError } = await supabase
      .from("product_media")
      .select("id, seller_id, cloudinary_public_id")
      .eq("id", mediaId)
      .eq("product_id", productId)
      .eq("media_type", "video")
      .maybeSingle();
    if (mediaError || !media || media.seller_id !== user.id || !media.cloudinary_public_id) {
      return NextResponse.json({ error: "Video haijapatikana au huna ruhusa ya kuiondoa." }, { status: 404 });
    }

    const { error: deleteError } = await supabase
      .from("product_media")
      .delete()
      .eq("id", mediaId)
      .eq("product_id", productId);
    if (deleteError) {
      return NextResponse.json({ error: "Video haikuweza kuondolewa kwenye bidhaa." }, { status: 500 });
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      console.error("SELBU: video row deleted but Cloudinary credentials are missing; cleanup is pending.");
      return NextResponse.json({ success: true, cleanupPending: true });
    }

    const destroyParams = {
      public_id: media.cloudinary_public_id,
      timestamp: Math.floor(Date.now() / 1000).toString(),
    };
    const destroyForm = new FormData();
    destroyForm.set("public_id", destroyParams.public_id);
    destroyForm.set("timestamp", destroyParams.timestamp);
    destroyForm.set("api_key", apiKey);
    destroyForm.set("signature", cloudinarySignature(destroyParams, apiSecret));
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/destroy`, {
      method: "POST",
      body: destroyForm,
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("SELBU CLOUDINARY VIDEO CLEANUP ERROR:", response.status);
      return NextResponse.json({ success: true, cleanupPending: true });
    }
    return NextResponse.json({ success: true, cleanupPending: false });
  } catch (error) {
    console.error("SELBU PRODUCT VIDEO DELETE ERROR:", error);
    return NextResponse.json({ error: "Kuna tatizo wakati wa kuondoa video." }, { status: 500 });
  }
}
