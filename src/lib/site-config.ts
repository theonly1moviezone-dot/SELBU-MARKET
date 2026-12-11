import type { Metadata } from "next";

const LOCAL_SITE_URL = "http://localhost:3000";

/**
 * The canonical domain is deliberately environment-driven. SELBU's final
 * public domain has not been confirmed, so production indexing stays disabled
 * until NEXT_PUBLIC_SITE_URL is supplied by the owner.
 */
export function getSiteUrl(): URL {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const candidate = configured || LOCAL_SITE_URL;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return new URL(LOCAL_SITE_URL);
    return new URL(url.toString().replace(/\/$/, ""));
  } catch { return new URL(LOCAL_SITE_URL); }
}

export function isPublicIndexingEnabled(): boolean {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configured) return false;
  try {
    const url = new URL(configured);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname !== "localhost" && url.hostname !== "127.0.0.1";
  } catch { return false; }
}

/** Public pages may be indexed only after the owner configures the real domain. */
export function publicIndexingRobots(): NonNullable<Metadata["robots"]> {
  if (!isPublicIndexingEnabled()) return { index: false, follow: true };
  return {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  };
}

export function absoluteSiteUrl(path = "/"): string { return new URL(path, getSiteUrl()).toString(); }

export function cleanSeoText(value: string | null | undefined, maxLength = 300): string {
  const normalized = (value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return normalized.slice(0, maxLength - 1).trimEnd() + "…";
}

export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export const defaultSiteMetadata: Metadata = {
  title: { default: "SELBU MARKET | Soko lako la mtandaoni", template: "%s | SELBU MARKET" },
  description: "Nunua na uza bidhaa kwa urahisi kupitia SELBU MARKET. Gundua bidhaa, maduka na huduma kutoka kwa wauzaji mbalimbali.",
  applicationName: "SELBU MARKET",
  category: "shopping",
  robots: { index: false, follow: true },
  metadataBase: getSiteUrl(),
  openGraph: { type: "website", siteName: "SELBU MARKET", title: "SELBU MARKET | Soko lako la mtandaoni", description: "Gundua bidhaa na maduka mbalimbali, nunua kwa urahisi kupitia SELBU MARKET.", locale: "sw_TZ" },
  twitter: { card: "summary_large_image", title: "SELBU MARKET | Soko lako la mtandaoni", description: "Gundua bidhaa na maduka mbalimbali kupitia SELBU MARKET." },
};
