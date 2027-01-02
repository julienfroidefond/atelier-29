import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { listPatterns } from "@/lib/repository";
import { absoluteUrl } from "@/lib/seo";

function validDate(value: string): Date | undefined {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();

  let patterns: Awaited<ReturnType<typeof listPatterns>> = [];
  try {
    patterns = await listPatterns();
  } catch {
    patterns = [];
  }

  const latest = patterns
    .map((pattern) => validDate(pattern.updatedAt))
    .filter((date): date is Date => date instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  const entries: MetadataRoute.Sitemap = [
    {
      url: absoluteUrl("/"),
      ...(latest ? { lastModified: latest } : {}),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: absoluteUrl("/atelier"),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: absoluteUrl("/mcp"),
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  for (const pattern of patterns) {
    const lastModified = validDate(pattern.updatedAt);
    entries.push({
      url: absoluteUrl(`/modeles/${pattern.slug}`),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: "weekly",
      priority: 0.8,
    });
  }

  return entries;
}
