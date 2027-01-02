import { renderSiteOgImage } from "@/lib/og";
import { DEFAULT_OG_ALT, OG_IMAGE_SIZE } from "@/lib/seo";

export const alt = DEFAULT_OG_ALT;
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderSiteOgImage();
}
