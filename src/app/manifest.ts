import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "SELBU MARKET", short_name: "SELBU",
    description: "Soko lako la mtandaoni. Nunua na uza kwa urahisi.",
    start_url: "/", scope: "/", display: "standalone", orientation: "portrait-primary",
    background_color: "#fffaf4", theme_color: "#e79508", lang: "sw-TZ",
    categories: ["shopping", "business"],
  };
}