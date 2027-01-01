import type { ReactNode } from "react";
import { getGridDimensions } from "@/lib/grid";
import { getBeadColor, contrastText } from "@/lib/palette";
import type { Cells } from "@/lib/types";

interface BeadGridProps {
  cells: Cells;
  /** Affiche le code de perle dans chaque case (par défaut true). */
  showCodes?: boolean;
  className?: string;
}

/**
 * Grille de pose de dimensions libres avec numéros de lignes et de colonnes,
 * codes de couleurs et repères renforcés tous les 5 rangs. Utilisable à
 * l'écran comme à l'impression (dimensionnée par son conteneur).
 */
export function BeadGrid({ cells, showCodes = true, className }: BeadGridProps) {
  const { width, height } = getGridDimensions(cells);
  const items: ReactNode[] = [];

  // En-têtes de colonnes.
  items.push(<div key="corner" className="bead-cell bead-corner" aria-hidden />);
  for (let x = 0; x < width; x++) {
    items.push(
      <div key={`col-${x}`} className="bead-cell bead-head" aria-hidden>
        {x + 1}
      </div>,
    );
  }

  for (let y = 0; y < height; y++) {
    const row = cells[y] ?? [];
    items.push(
      <div key={`row-${y}`} className="bead-cell bead-head" aria-hidden>
        {y + 1}
      </div>,
    );
    for (let x = 0; x < width; x++) {
      const code = row[x] ?? null;
      const color = code ? getBeadColor(code) : undefined;
      const style = color ? { backgroundColor: color.hex, color: contrastText(color.hex) } : undefined;
      const classes = [
        "bead-cell",
        (x + 1) % 5 === 0 ? "bead-major-r" : "",
        (y + 1) % 5 === 0 ? "bead-major-b" : "",
      ]
        .filter(Boolean)
        .join(" ");

      items.push(
        <div
          key={`${x}-${y}`}
          className={classes}
          style={style}
          data-code={code ?? undefined}
          aria-label={color ? `Ligne ${y + 1}, colonne ${x + 1} : perle ${color.code} ${color.name}` : undefined}
        >
          {showCodes && color ? <span className="bead-code">{color.code}</span> : null}
        </div>,
      );
    }
  }

  return (
    <div className={`bead-grid-wrap ${className ?? ""}`}>
      <div
        className="bead-grid"
        role="grid"
        aria-label={`Grille de pose ${width} par ${height}`}
        style={{
          gridTemplateColumns: `1.9em repeat(${Math.max(1, width)}, minmax(0, 1fr))`,
          fontSize: `${(33.6 / Math.max(1, width)).toFixed(3)}cqw`,
        }}
      >
        {items}
      </div>
    </div>
  );
}
