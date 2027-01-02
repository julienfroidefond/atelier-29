/** Diamètre nominal d'une perle à repasser standard (type Hama midi), en millimètres. */
export const BEAD_DIAMETER_MM = 5;

export interface PhysicalSize {
  widthMm: number;
  heightMm: number;
  widthCm: number;
  heightCm: number;
}

/** Estime les dimensions de la pièce finie à partir de la grille et du diamètre des perles. */
export function estimatePhysicalSize(
  width: number,
  height: number,
  beadDiameterMm: number = BEAD_DIAMETER_MM,
): PhysicalSize {
  const safeWidth = Number.isFinite(width) ? Math.max(0, width) : 0;
  const safeHeight = Number.isFinite(height) ? Math.max(0, height) : 0;
  const diameter = Number.isFinite(beadDiameterMm) && beadDiameterMm > 0 ? beadDiameterMm : BEAD_DIAMETER_MM;
  const widthMm = safeWidth * diameter;
  const heightMm = safeHeight * diameter;
  return {
    widthMm,
    heightMm,
    widthCm: widthMm / 10,
    heightCm: heightMm / 10,
  };
}

function formatCentimeters(value: number): string {
  return value
    .toFixed(1)
    .replace(/\.0$/, "")
    .replace(".", ",");
}

/** Formate la taille estimée en centimètres à la française, par exemple « 14,5 × 14,5 cm ». */
export function formatPhysicalSize(
  width: number,
  height: number,
  beadDiameterMm: number = BEAD_DIAMETER_MM,
): string {
  const { widthCm, heightCm } = estimatePhysicalSize(width, height, beadDiameterMm);
  return `${formatCentimeters(widthCm)} × ${formatCentimeters(heightCm)} cm`;
}
