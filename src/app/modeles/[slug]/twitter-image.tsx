import { connection } from "next/server";
import { renderPatternOgImage } from "@/lib/og";
import { getPatternBySlug } from "@/lib/repository";
import { MODEL_OG_ALT, OG_IMAGE_SIZE } from "@/lib/seo";
import type { Pattern } from "@/lib/types";

export const alt = MODEL_OG_ALT;
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  let pattern: Pattern | null = null;
  try {
    pattern = await getPatternBySlug(slug);
  } catch {
    pattern = null;
  }
  return renderPatternOgImage(pattern);
}
