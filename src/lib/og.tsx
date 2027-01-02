import { ImageResponse } from "next/og";
import sharp from "sharp";
import { analyzeCells } from "./grid";
import { renderCellsRgba } from "./image-conversion";
import {
  OG_IMAGE_SIZE,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_URL,
  collapseWhitespace,
  patternDescription,
  truncateText,
} from "./seo";
import type { Pattern } from "./types";

/**
 * Images Open Graph / Twitter générées à la volée (1200 × 630).
 * Le rendu utilise satori + police Geist embarquée par next/og ; les accents
 * français sont couverts par la police par défaut.
 */

const COLORS = {
  paper: "#f4eee2",
  paperDeep: "#e9dfcc",
  card: "#fbf7ef",
  ink: "#1f1c19",
  inkSoft: "#6a6157",
  inkFaint: "#918678",
  line: "#d7cbb6",
  accent: "#cf3a2b",
  accentSoft: "#e9513b",
} as const;

const HEART = [
  ".RR...RR.",
  "RRRr.RRR.",
  "RRrRRRRR.",
  "RRRRRRRR.",
  ".RRRRRR..",
  "..RRRR...",
  "...RR....",
  "....R....",
];

function HeartArt({ cell = 30 }: { cell?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {HEART.map((row, y) => (
        <div key={y} style={{ display: "flex", flexDirection: "row" }}>
          {Array.from(row).map((char, x) => (
            <div
              key={x}
              style={{
                width: cell,
                height: cell,
                display: "flex",
                backgroundColor:
                  char === "R" ? COLORS.accent : char === "r" ? COLORS.accentSoft : "transparent",
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      <div
        style={{
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: COLORS.accent,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ width: size * 0.36, height: size * 0.36, borderRadius: size, backgroundColor: COLORS.paper }} />
      </div>
    </div>
  );
}

function SiteOg() {
  const host = SITE_URL.replace(/^https?:\/\//, "");
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: COLORS.paper,
        color: COLORS.ink,
        padding: "58px 72px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <BrandMark size={40} />
          <div style={{ display: "flex", marginLeft: 16, fontSize: 32, fontWeight: 400 }}>
            Atelier <span style={{ color: COLORS.accent, marginLeft: 8 }}>29</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 20,
            letterSpacing: 3,
            color: COLORS.inkSoft,
            border: `2px solid ${COLORS.line}`,
            borderRadius: 999,
            padding: "10px 22px",
            backgroundColor: COLORS.card,
          }}
        >
          PERLES À REPASSER · PIXEL ART
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 660 }}>
          <div style={{ display: "flex", fontSize: 21, letterSpacing: 4, color: COLORS.accent, marginBottom: 18 }}>
            GALERIE DE MODÈLES
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 68,
              lineHeight: 1.04,
              letterSpacing: -2,
            }}
          >
            <span>Des perles, une grille,</span>
            <span style={{ color: COLORS.accent }}>tout un bestiaire.</span>
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 26,
              fontSize: 24,
              lineHeight: 1.45,
              color: COLORS.inkSoft,
              maxWidth: 620,
            }}
          >
            {truncateText(SITE_DESCRIPTION, 132)}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 340,
            height: 340,
            borderRadius: 36,
            backgroundColor: COLORS.card,
            border: `2px solid ${COLORS.line}`,
          }}
        >
          <HeartArt cell={30} />
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: `2px solid ${COLORS.line}`,
          paddingTop: 22,
          fontSize: 20,
          color: COLORS.inkFaint,
          letterSpacing: 1,
        }}
      >
        <span>Grilles libres · 40 teintes · Impression A4 · Serveur MCP</span>
        <span>{host}</span>
      </div>
    </div>
  );
}

async function patternPreviewDataUri(pattern: Pattern): Promise<string | null> {
  try {
    const largest = Math.max(1, pattern.width, pattern.height);
    const scale = Math.max(1, Math.floor(420 / largest));
    const image = renderCellsRgba(pattern.cells, scale);
    if (image.width > 1024 || image.height > 1024) return null;
    const png = await sharp(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength), {
      raw: { width: image.width, height: image.height, channels: 4 },
    })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

function PatternOg({ pattern, preview }: { pattern: Pattern; preview: string | null }) {
  const host = SITE_URL.replace(/^https?:\/\//, "");
  const name = collapseWhitespace(pattern.name);
  const displayName = truncateText(name, 52);
  const description = patternDescription(pattern, 108);
  const analysis = analyzeCells(pattern.cells);
  const titleSize = displayName.length <= 20 ? 76 : displayName.length <= 34 ? 64 : 54;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: COLORS.paper,
        color: COLORS.ink,
        padding: "54px 72px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <BrandMark size={34} />
          <div style={{ display: "flex", marginLeft: 14, fontSize: 27, fontWeight: 400 }}>
            Atelier <span style={{ color: COLORS.accent, marginLeft: 7 }}>29</span>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 19, letterSpacing: 3, color: COLORS.inkSoft }}>
          MODÈLE · GRILLE {pattern.width} × {pattern.height}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 640 }}>
          <div
            style={{
              display: "flex",
              fontSize: titleSize,
              lineHeight: 1.04,
              letterSpacing: -1.5,
              marginBottom: 22,
            }}
          >
            {displayName}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 24,
              lineHeight: 1.45,
              color: COLORS.inkSoft,
              maxWidth: 600,
            }}
          >
            {description}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 26,
              fontSize: 20,
              letterSpacing: 1.5,
              color: COLORS.accent,
            }}
          >
            {analysis.beads} PERLES · {analysis.colors} TEINTES · GRILLE {pattern.width} × {pattern.height}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 392,
            height: 392,
            borderRadius: 34,
            backgroundColor: COLORS.card,
            border: `2px solid ${COLORS.line}`,
            padding: 22,
          }}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt=""
              width={348}
              height={348}
              style={{ width: 348, height: 348, objectFit: "contain" }}
            />
          ) : (
            <HeartArt cell={32} />
          )}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: `2px solid ${COLORS.line}`,
          paddingTop: 20,
          fontSize: 19,
          color: COLORS.inkFaint,
          letterSpacing: 1,
        }}
      >
        <span>{SITE_NAME} — modèles de perles à repasser</span>
        <span>{host}/modeles/{pattern.slug}</span>
      </div>
    </div>
  );
}

export function renderSiteOgImage(): ImageResponse {
  return new ImageResponse(<SiteOg />, { ...OG_IMAGE_SIZE });
}

export async function renderPatternOgImage(pattern: Pattern | null): Promise<ImageResponse> {
  if (!pattern) return renderSiteOgImage();
  const preview = await patternPreviewDataUri(pattern);
  return new ImageResponse(<PatternOg pattern={pattern} preview={preview} />, { ...OG_IMAGE_SIZE });
}
