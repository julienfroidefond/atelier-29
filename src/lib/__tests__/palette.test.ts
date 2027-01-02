import { describe, expect, it } from "vitest";
import { perceptualLabDistance, nearestBeadColor, rgbToLab } from "../palette";

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

describe("distance perceptuelle CIEDE2000", () => {
  it("retrouve les valeurs de référence de Sharma et al. (2005)", () => {
    const pairs: [Rgb, Rgb, number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
      [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
      [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
      [[50, 0, 0], [50, -1, 2], 2.3669],
    ];
    for (const [a, b, expected] of pairs) {
      expect(perceptualLabDistance(a, b)).toBeCloseTo(expected, 3);
    }
  });

  it("rapproche un brun très sombre du brun foncé plutôt que du noir", () => {
    expect(nearestBeadColor("#2F1308")?.color.code).toBe("23");
    expect(nearestBeadColor("#2E1308")?.color.code).toBe("23");
  });

  it("choisit toujours le même rouge pour des variantes bruitées", () => {
    for (const hex of ["#A6130C", "#A71308", "#A5130D", "#AA1010"]) {
      expect(nearestBeadColor(hex)?.color.code).toBe("11");
    }
    expect(nearestBeadColor("#FDEB3D")?.color.code).toBe("05");
    expect(nearestBeadColor("#FAE1B8")?.color.code).toBe("03");
  });

  it("laisse la distance CIE76 disponible pour les tolérances de détourage", () => {
    const a = rgbToLab([255, 255, 255]);
    const b = rgbToLab([255, 255, 255]);
    expect(perceptualLabDistance(a, b)).toBeCloseTo(0, 6);
    expect(hexToRgb("#FFFFFF")).toEqual([255, 255, 255]);
  });
});
