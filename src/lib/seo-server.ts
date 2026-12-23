import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type PublicProductSeo = {
  id: number;
  name: string;
  description: string | null;
  category: string | null;
  image_url: string | null;
  stock: number;
  created_at: string | null;
  customer_price: number | null;
};

export function createPublicSeoClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** Reads only public approved listings using the publishable key. */
export const getPublicProductSeo = cache(async (rawId: string): Promise<PublicProductSeo | null> => {
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const client = createPublicSeoClient();
  if (!client) return null;
  const { data, error } = await client.from("products")
    .select("id, name, description, category, image_url, stock, created_at")
    .eq("id", id).eq("is_active", true).eq("status", "active")
    .eq("moderation_status", "approved").gt("stock", 0)
    .is("archived_at", null).maybeSingle();
  if (error || !data) return null;
  let customerPrice: number | null = null;
  const { data: prices, error: priceError } = await client.rpc("get_selbu_public_product_customer_prices", { p_product_ids: [id] });
  if (!priceError && Array.isArray(prices)) {
    const row = prices.find((item: { product_id?: number }) => Number(item.product_id) === id) as { customer_price?: number | string } | undefined;
    const parsed = Number(row?.customer_price);
    if (Number.isFinite(parsed) && parsed > 0) customerPrice = parsed;
  }
  return {
    id: Number(data.id), name: String(data.name),
    description: data.description ? String(data.description) : null,
    category: data.category ? String(data.category) : null,
    image_url: data.image_url ? String(data.image_url) : null,
    stock: Number(data.stock ?? 0),
    created_at: data.created_at ? String(data.created_at) : null,
    customer_price: customerPrice,
  };
});