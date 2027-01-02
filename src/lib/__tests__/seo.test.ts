import { describe, expect, it } from "vitest";
import {
  OG_IMAGE_PATH,
  SITE_URL,
  absoluteUrl,
  breadcrumbJsonLd,
  collectionPageJsonLd,
  organizationJsonLd,
  pageMetadata,
  patternDescription,
  serializeJsonLd,
  truncateText,
  visualArtworkJsonLd,
  websiteJsonLd,
} from "../seo";
import type { Pattern } from "../types";

const PATTERN: Pattern = {
  id: 1,
  slug: "coeur-vermillon",
  name: "Cœur vermillon <test>",
  description: "Un petit cœur rouge vif, idéal pour une première plaque.",
  tags: ["classique", "coeur"],
  cells: [["10", null]],
  width: 2,
  height: 1,
  createdAt: "2026-04-01T10:00:00.000Z",
  updatedAt: "2026-04-02T11:30:00.000Z",
};

describe("SEO", () => {
  it("construit des URLs absolues à partir de l'URL du site", () => {
    expect(absoluteUrl("/modeles/test")).toBe(`${SITE_URL}/modeles/test`);
    expect(absoluteUrl("https://example.com/x")).toBe("https://example.com/x");
  });

  it("tronque proprement les descriptions", () => {
    const result = truncateText("  Un   modèle de perles\nà repasser sur grille libre  ", 30);
    expect(result.length).toBeLessThanOrEqual(30);
    expect(result.endsWith("…")).toBe(true);
    expect(result).toBe("Un modèle de perles à…");
    expect(truncateText("Court", 30)).toBe("Court");
  });

  it("fournit une description de repli pour un modèle sans description", () => {
    const description = patternDescription({ ...PATTERN, description: "" }, 160);
    expect(description).toContain("Cœur vermillon <test>");
    expect(description).toContain("2 × 1");
  });

  it("sérialise le JSON-LD sans autoriser la fermeture de script", () => {
    const raw = serializeJsonLd({ name: "</script><script>alert(1)</script>", line: "\u2028" });
    expect(raw).not.toContain("</script>");
    expect(raw).not.toContain("<");
    expect(raw).toContain("\\u003c/script>");
    expect(JSON.parse(raw)).toEqual({ name: "</script><script>alert(1)</script>", line: "\u2028" });
  });

  it("assemble canonical, Open Graph et Twitter", () => {
    const metadata = pageMetadata({
      title: "Composer un modèle",
      description: "Description",
      path: "/atelier",
    });
    expect(metadata.alternates?.canonical).toBe(`${SITE_URL}/atelier`);
    expect(metadata.openGraph?.url).toBe(`${SITE_URL}/atelier`);
    expect(metadata.openGraph?.title).toBe("Composer un modèle · Atelier 29");
    expect(JSON.stringify(metadata.twitter)).toContain("summary_large_image");
    expect(JSON.stringify(metadata.openGraph?.images)).toContain(OG_IMAGE_PATH);
    expect(JSON.stringify(metadata.twitter?.images)).toContain("/twitter-image");
  });

  it("produit les graphes WebSite, Organization, CollectionPage, VisualArtwork et Breadcrumb", () => {
    expect(websiteJsonLd()["@id"]).toBe(`${SITE_URL}/#website`);
    expect(organizationJsonLd()["@id"]).toBe(`${SITE_URL}/#organization`);

    const collection = collectionPageJsonLd([PATTERN]);
    const mainEntity = collection.mainEntity as { numberOfItems: number; itemListElement: Array<Record<string, unknown>> };
    expect(mainEntity.numberOfItems).toBe(1);
    expect(mainEntity.itemListElement[0]?.url).toBe(`${SITE_URL}/modeles/${PATTERN.slug}`);

    const artwork = visualArtworkJsonLd(PATTERN);
    expect(artwork["@type"]).toBe("VisualArtwork");
    expect(artwork.url).toBe(`${SITE_URL}/modeles/${PATTERN.slug}`);
    expect(artwork.image).toBe(`${SITE_URL}/modeles/${PATTERN.slug}/opengraph-image`);
    expect(artwork.dateModified).toBe("2026-04-02T11:30:00.000Z");

    const breadcrumb = breadcrumbJsonLd([{ name: "Accueil", path: "/" }, { name: PATTERN.name }]);
    const items = breadcrumb.itemListElement as Array<Record<string, unknown>>;
    expect(items).toHaveLength(2);
    expect(items[0]?.item).toBe(`${SITE_URL}/`);
    expect(items[1]?.item).toBeUndefined();
  });
});
