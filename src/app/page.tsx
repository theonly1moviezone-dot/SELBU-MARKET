import type { Metadata } from "next";
import { defaultSiteMetadata, safeJsonLd, absoluteSiteUrl, publicIndexingRobots } from "@/lib/site-config";
import HomePageClient from "./HomePageClient";

export const metadata: Metadata = {
  ...defaultSiteMetadata,
  alternates: { canonical: "/" },
  robots: publicIndexingRobots(),
  openGraph: {
    ...defaultSiteMetadata.openGraph,
    title: "SELBU MARKET | Soko lako la mtandaoni",
    description: "Nunua na uza bidhaa kwa urahisi. Gundua maduka na bidhaa kutoka kwa wauzaji mbalimbali Tanzania.",
    url: absoluteSiteUrl("/"),
  },
};

export default function HomePage() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "name": "SELBU MARKET", "url": absoluteSiteUrl("/") },
      {
        "@type": "WebSite", "name": "SELBU MARKET", "url": absoluteSiteUrl("/"),
        "inLanguage": ["sw-TZ", "en"],
        "potentialAction": {
          "@type": "SearchAction",
          "target": absoluteSiteUrl("/shop?search={search_term_string}"),
          "query-input": "required name=search_term_string"
        }
      }
    ]
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(structuredData) }} />
      <HomePageClient />
    </>
  );
}
