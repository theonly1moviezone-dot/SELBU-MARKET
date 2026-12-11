import type { Metadata } from "next";
import ProductDetailsClient from "@/components/products/ProductDetailsClient";
import { getPublicProductSeo } from "@/lib/seo-server";
import { absoluteSiteUrl, cleanSeoText, safeJsonLd } from "@/lib/site-config";

type ProductPageProps = { params: Promise<{ id: string }> };

function safeImageUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch { return null; }
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getPublicProductSeo(id);
  if (!product) return {
    title: "Bidhaa haipatikani",
    description: "Bidhaa hii haipatikani kwa sasa kwenye SELBU MARKET.",
    robots: { index: false, follow: true },
  };
  const title = cleanSeoText(product.name, 70);
  const description = cleanSeoText(product.description, 160) || `Nunua ${title} kupitia SELBU MARKET.`;
  const image = safeImageUrl(product.image_url);
  const canonical = `/products/${product.id}`;
  return {
    title, description, alternates: { canonical },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
    openGraph: { type: "website", title, description, url: absoluteSiteUrl(canonical), siteName: "SELBU MARKET", locale: "sw_TZ", ...(image ? { images: [{ url: image, alt: title }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image] } : {}) },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { id } = await params;
  const product = await getPublicProductSeo(id);
  const image = safeImageUrl(product?.image_url ?? null);
  const structuredData = product ? {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": product.name,
    "description": cleanSeoText(product.description, 1000),
    "sku": String(product.id),
    "category": product.category || undefined,
    "image": image ? [image] : undefined,
    "url": absoluteSiteUrl(`/products/${product.id}`),
    ...(product.customer_price ? {
      "offers": {
        "@type": "Offer",
        "url": absoluteSiteUrl(`/products/${product.id}`),
        "priceCurrency": "TZS",
        "price": product.customer_price,
        "availability": product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        "itemCondition": "https://schema.org/NewCondition"
      }
    } : {})
  } : null;
  return (
    <>
      {structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(structuredData) }} /> }
      <ProductDetailsClient productId={Number(id)} initialProduct={product ? { id: product.id, name: product.name, description: product.description, category: product.category, image_url: product.image_url, stock: product.stock, created_at: product.created_at } : null} initialCustomerPrice={product?.customer_price ?? null} />
    </>
  );
}