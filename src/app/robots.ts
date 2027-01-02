import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // L'API, l'administration et les pages d'édition n'ont pas vocation à être indexées.
      disallow: ["/api/", "/admin", "/atelier/"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
