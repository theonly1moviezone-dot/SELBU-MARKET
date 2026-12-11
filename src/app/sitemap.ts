import type { MetadataRoute } from "next";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { absoluteSiteUrl, isPublicIndexingEnabled } from "@/lib/site-config";
import { createPublicSeoClient } from "@/lib/seo-server";

export const revalidate = 3600;
const PAGE_SIZE = 1000;
const MAX_PRODUCT_URLS = 49_990;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isPublicIndexingEnabled()) return [];
  const now = new Date();
  const routes: MetadataRoute.Sitemap = [
    { url: absoluteSiteUrl("/"), lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: absoluteSiteUrl("/shop"), lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: absoluteSiteUrl("/services"), lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    ...PRODUCT_CATEGORIES.map((category) => ({
      url: absoluteSiteUrl(`/shop?category=${encodeURIComponent(category.value)}`),
      lastModified: now, changeFrequency: "daily" as const, priority: 0.65,
    })),
  ];
  const client = createPublicSeoClient();
  if (!client) return routes;
  const productRoutes: MetadataRoute.Sitemap = [];
  for (let offset = 0; offset < MAX_PRODUCT_URLS; offset += PAGE_SIZE) {
    const end = Math.min(offset + PAGE_SIZE, MAX_PRODUCT_URLS) - 1;
    const { data, error } = await client.from("products").select("id, created_at")
      .eq("is_active", true).eq("status", "active").eq("moderation_status", "approved")
      .gt("stock", 0).is("archived_at", null).order("created_at", { ascending: false })
      .range(offset, end);
    if (error || !data?.length) break;
    for (const product of data) productRoutes.push({
      url: absoluteSiteUrl(`/products/${product.id}`),
      lastModified: product.created_at ? new Date(product.created_at) : now,
      changeFrequency: "daily", priority: 0.8,
    });
    if (data.length < PAGE_SIZE) break;
  }
  return [...routes, ...productRoutes];
}