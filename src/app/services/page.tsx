import type { Metadata } from "next";
import ServicesPageClient from "./ServicesPageClient";
import { absoluteSiteUrl, publicIndexingRobots } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Huduma mbalimbali",
  description: "Tafuta watoa huduma, linganisha maelezo na bei, na omba huduma kupitia SELBU MARKET.",
  alternates: { canonical: "/services" },
  robots: publicIndexingRobots(),
  openGraph: { type: "website", title: "Huduma mbalimbali | SELBU MARKET", description: "Tafuta watoa huduma na omba huduma kupitia SELBU MARKET.", url: absoluteSiteUrl("/services") },
};

export default function ServicesPage() { return <ServicesPageClient />; }
