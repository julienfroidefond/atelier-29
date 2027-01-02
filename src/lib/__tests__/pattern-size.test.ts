import { describe, expect, it } from "vitest";
import { BEAD_DIAMETER_MM, estimatePhysicalSize, formatPhysicalSize } from "../pattern-size";

describe("taille réelle estimée de la pièce", () => {
  it("utilise des perles de 5 mm et convertit en centimètres", () => {
    expect(BEAD_DIAMETER_MM).toBe(5);
    expect(estimatePhysicalSize(29, 29)).toEqual({
      widthMm: 145,
      heightMm: 145,
      widthCm: 14.5,
      heightCm: 14.5,
    });
  });

  it("formate les dimensions à la française", () => {
    expect(formatPhysicalSize(29, 29)).toBe("14,5 × 14,5 cm");
    expect(formatPhysicalSize(41, 50)).toBe("20,5 × 25 cm");
    expect(formatPhysicalSize(20, 20)).toBe("10 × 10 cm");
    expect(formatPhysicalSize(90, 135)).toBe("45 × 67,5 cm");
    expect(formatPhysicalSize(1, 1)).toBe("0,5 × 0,5 cm");
  });

  it("accepte un autre diamètre de perle", () => {
    expect(formatPhysicalSize(10, 20, 2.6)).toBe("2,6 × 5,2 cm");
  });
});
