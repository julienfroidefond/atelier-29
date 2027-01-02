import { BeadGrid } from "@/components/BeadGrid";
import { analyzeCells, getGridDimensions } from "@/lib/grid";
import { contrastText } from "@/lib/palette";
import { BEAD_DIAMETER_MM, formatPhysicalSize } from "@/lib/pattern-size";
import type { Pattern } from "@/lib/types";

interface PrintSheetProps {
  pattern: Pattern;
}

/**
 * Fiche de pose A4, masquée à l'écran et affichée uniquement à l'impression.
 */
export function PrintSheet({ pattern }: PrintSheetProps) {
  const analysis = analyzeCells(pattern.cells);
  const { width, height } = getGridDimensions(pattern.cells);
  const physicalSize = formatPhysicalSize(width, height);

  // A4 utile : 190 × 277 mm (marges de 10 mm). La grille est dimensionnée
  // pour tenir sur une seule page avec l'en-tête, la légende et le pied.
  const legendRows = Math.ceil(analysis.usage.length / 4);
  const descriptionLines = pattern.description ? Math.ceil(pattern.description.length / 70) : 0;
  const headerMm = 21 + descriptionLines * 4;
  const legendMm = 16 + legendRows * 5.5;
  const gridBudgetMm = Math.max(100, Math.min(165, 277 - headerMm - legendMm - 12));
  const maxGridWidthMm = Math.min(
    170,
    gridBudgetMm * ((width + 0.7) / (height + 1.05)),
  );

  return (
    <section className="print-sheet print-only" aria-label={`Fiche de pose de ${pattern.name}`}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: "8mm",
          borderBottom: "1.5pt solid #000",
          paddingBottom: "3mm",
        }}
      >
        <div>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: "7pt", letterSpacing: "0.14em", textTransform: "uppercase" }}>
            Atelier 29 · fiche de pose
          </p>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "22pt", fontWeight: 600, lineHeight: 1.05, marginTop: "1.5mm" }}>
            {pattern.name}
          </h1>
          {pattern.description ? (
            <p style={{ fontSize: "8.5pt", lineHeight: 1.35, marginTop: "1.5mm", maxWidth: "115mm" }}>
              {pattern.description}
            </p>
          ) : null}
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "7.5pt", textAlign: "right", lineHeight: 1.6, whiteSpace: "nowrap" }}>
          <p>{analysis.beads} perles</p>
          <p>{analysis.colors} teintes</p>
          <p>Grille {width} × {height}</p>
          <p>Taille estimée {physicalSize}</p>
          <p>perles de {BEAD_DIAMETER_MM} mm</p>
        </div>
      </header>

      <div style={{ marginTop: "4mm", maxWidth: `${maxGridWidthMm.toFixed(1)}mm`, marginInline: "auto" }}>
        <BeadGrid cells={pattern.cells} />
      </div>

      <div style={{ marginTop: "4mm", breakInside: "avoid" }}>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: "7pt", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: "2mm" }}>
          Légende et comptage
        </p>
        <ul
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: "1.2mm 4mm",
            listStyle: "none",
            margin: 0,
            padding: 0,
          }}
        >
          {analysis.usage.map((bead) => (
            <li key={bead.code} style={{ display: "flex", alignItems: "center", gap: "2.5mm", fontSize: "8.5pt" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "8mm",
                  height: "6mm",
                  borderRadius: "1mm",
                  border: "0.5pt solid rgba(0, 0, 0, 0.3)",
                  backgroundColor: bead.hex,
                  color: contrastText(bead.hex),
                  fontFamily: "var(--font-mono)",
                  fontSize: "6.5pt",
                  fontWeight: 600,
                }}
              >
                {bead.code}
              </span>
              <span style={{ flex: 1 }}>{bead.name}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "7.5pt", fontWeight: 600 }}>× {bead.count}</span>
            </li>
          ))}
        </ul>
        <p style={{ marginTop: "4mm", fontFamily: "var(--font-mono)", fontSize: "6.5pt", letterSpacing: "0.06em", color: "#444" }}>
          Atelier 29 — /modeles/{pattern.slug} — repères renforcés tous les 5 rangs et toutes les 5 colonnes.
        </p>
      </div>
    </section>
  );
}
