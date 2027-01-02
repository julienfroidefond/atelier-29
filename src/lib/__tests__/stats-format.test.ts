import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatCount,
  formatDateTime,
  formatDayLong,
  formatDayShort,
  formatDelta,
  formatIsoDate,
  formatPercent,
} from "../stats-format";

function normalizeSpaces(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, " ");
}

describe("formatage français des statistiques", () => {
  it("formate les nombres avec séparateur de milliers", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(42)).toBe("42");
    expect(normalizeSpaces(formatCount(12345))).toBe("12 345");
    expect(formatCount(Number.NaN)).toBe("0");
  });

  it("formate les pourcentages et les petits ratios", () => {
    expect(formatPercent(0)).toBe("0 %");
    expect(formatPercent(0.42)).toBe("42 %");
    expect(formatPercent(1)).toBe("100 %");
    expect(formatPercent(0.004)).toBe("< 1 %");
    expect(formatPercent(0.004, 1)).toBe("0,4 %");
    expect(formatPercent(Number.NaN)).toBe("0 %");
  });

  it("formate les octets en unités françaises", () => {
    expect(formatBytes(0)).toBe("0 o");
    expect(formatBytes(512)).toBe("512 o");
    expect(formatBytes(1024)).toBe("1 Ko");
    expect(formatBytes(1536)).toBe("1,5 Ko");
    expect(formatBytes(1024 * 1024)).toBe("1 Mo");
    expect(formatBytes(256 * 1024 * 1024)).toBe("256 Mo");
    expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe("1,5 Go");
  });

  it("calcule les variations par rapport à la période précédente", () => {
    expect(formatDelta(120, 100)).toMatchObject({ direction: "up", percent: 20, label: "+20 %" });
    expect(formatDelta(80, 100)).toMatchObject({ direction: "down", percent: -20, label: "−20 %" });
    expect(formatDelta(100, 100)).toMatchObject({ direction: "flat", percent: 0, label: "0 %" });
    expect(formatDelta(5, 0)).toMatchObject({ direction: "new", label: "Nouveau" });
    expect(formatDelta(0, 0)).toMatchObject({ direction: "flat", label: "0 %" });
    expect(formatDelta(0, 10)).toMatchObject({ direction: "down", label: "−100 %" });
  });

  it("formate les dates en français", () => {
    expect(formatDayLong("2027-01-02")).toBe("2 janvier 2027");
    expect(formatDayShort("2027-01-02")).toMatch(/^2 .*janv/);
    expect(formatIsoDate("2027-01-02T10:12:00.000Z")).toBe("2 janvier 2027");
    expect(formatIsoDate("2027-01-01T23:30:00.000Z")).toBe("2 janvier 2027");
    expect(formatDateTime("2027-01-02T10:12:00.000Z")).toMatch(/2027/);
    expect(formatDateTime("2027-01-02T10:12:00.000Z")).toMatch(/11:12/);
    expect(formatDayLong("invlalide")).toBe("invlalide");
  });
});
