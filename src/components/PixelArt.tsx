import type { CSSProperties, ReactNode } from "react";
import { getGridDimensions } from "@/lib/grid";
import { getBeadColor } from "@/lib/palette";
import type { Cells } from "@/lib/types";

interface PixelArtProps {
  cells: Cells;
  className?: string;
  style?: CSSProperties;
  /** Description accessible ; laissez vide pour un rendu décoratif. */
  label?: string;
}

/**
 * Aperçu du modèle : un carré par perle, sans grille ni codes, pour juger
 * le dessin d'un seul coup d'œil.
 */
export function PixelArt({ cells, className, style, label }: PixelArtProps) {
  const { width, height } = getGridDimensions(cells);
  const rects: ReactNode[] = [];
  for (let y = 0; y < cells.length; y++) {
    const row = cells[y];
    for (let x = 0; x < row.length; x++) {
      const code = row[x];
      if (!code) continue;
      const color = getBeadColor(code);
      if (!color) continue;
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.04} height={1.04} fill={color.hex} />);
    }
  }

  return (
    <svg
      viewBox={`0 0 ${Math.max(1, width)} ${Math.max(1, height)}`}
      className={className}
      style={style}
      shapeRendering="crispEdges"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {rects}
    </svg>
  );
}
