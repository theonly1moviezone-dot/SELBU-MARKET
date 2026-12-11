import type { MetadataRoute } from "next";
import { absoluteSiteUrl, isPublicIndexingEnabled } from "@/lib/site-config";

export default function robots(): MetadataRoute.Robots {
  if (!isPublicIndexingEnabled()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{
      userAgent: "*",
      allow: ["/", "/shop", "/products/", "/services"],
      disallow: ["/api/", "/account/", "/admin/", "/customer-care/", "/seller/", "/checkout", "/cart", "/orders/", "/auth/"],
    }],
    sitemap: absoluteSiteUrl("/sitemap.xml"),
    host: new URL(absoluteSiteUrl("/")).host,
  };
}