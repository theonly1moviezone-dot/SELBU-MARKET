import type { Metadata } from "next";
import ShopPageClient from "./ShopPageClient";
import { absoluteSiteUrl, publicIndexingRobots } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Nunua bidhaa mtandaoni",
  description: "Gundua na linganisha bidhaa kutoka kwa wauzaji mbalimbali kwenye SELBU MARKET. Tafuta bidhaa kwa category na bei.",
  alternates: { canonical: "/shop" },
  robots: publicIndexingRobots(),
  openGraph: { type: "website", title: "Nunua bidhaa mtandaoni | SELBU MARKET", description: "Gundua bidhaa na wauzaji mbalimbali kwenye SELBU MARKET.", url: absoluteSiteUrl("/shop") },
};

export default function ShopPage() { return <ShopPageClient />; }
