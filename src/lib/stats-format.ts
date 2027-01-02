/** Formatage français des chiffres du tableau de bord (pur, testable). */

const COUNT_FORMATTER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const BYTE_UNITS = ["o", "Ko", "Mo", "Go", "To"] as const;

export function formatCount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return COUNT_FORMATTER.format(Math.round(safe));
}

/** Part entre 0 et 1 → « 42 % », « 0,4 % » ou « < 1 % ». */
export function formatPercent(ratio: number, digits = 0): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return "0 %";
  if (ratio >= 1) return "100 %";
  const percent = ratio * 100;
  if (percent < 1 && digits === 0) return "< 1 %";
  return `${percent.toFixed(digits).replace(".", ",")} %`;
}

/** Octets → « 256 Mo », « 1,5 Ko » (base 1024, unités françaises). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 o";
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const digits = value >= 100 || unitIndex === 0 ? 0 : value >= 10 ? 1 : 2;
  const formatted = value
    .toFixed(digits)
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "")
    .replace(".", ",");
  return `${formatted} ${BYTE_UNITS[unitIndex]}`;
}

export interface DeltaSummary {
  direction: "up" | "down" | "flat" | "new";
  /** Variation relative, en pourcentage (positive, négative ou nulle). */
  percent: number;
  label: string;
}

export function formatDelta(current: number, previous: number): DeltaSummary {
  if (previous === 0) {
    if (current === 0) return { direction: "flat", percent: 0, label: "0 %" };
    return { direction: "new", percent: 100, label: "Nouveau" };
  }
  const percent = ((current - previous) / previous) * 100;
  const rounded = Math.round(percent);
  if (rounded === 0) return { direction: "flat", percent: 0, label: "0 %" };
  if (rounded > 0) {
    return { direction: "up", percent: rounded, label: `+${COUNT_FORMATTER.format(rounded)} %` };
  }
  return { direction: "down", percent: rounded, label: `−${COUNT_FORMATTER.format(Math.abs(rounded))} %` };
}

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const LONG_DATE_FORMATTER = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12));
}

/** « 2027-01-02 » → « 2 janv. » */
export function formatDayShort(dateKey: string): string {
  const date = parseDateKey(dateKey);
  if (Number.isNaN(date.getTime())) return dateKey;
  return SHORT_DATE_FORMATTER.format(date);
}

/** « 2027-01-02 » → « 2 janvier 2027 » */
export function formatDayLong(dateKey: string): string {
  const date = parseDateKey(dateKey);
  if (Number.isNaN(date.getTime())) return dateKey;
  return LONG_DATE_FORMATTER.format(date);
}

const PARIS_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return PARIS_DATE_TIME_FORMATTER.format(date);
}

/** « 2027-01-02T10:12:00.000Z » → « 2 janvier 2027 » (heure de Paris). */
export function formatIsoDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  }).format(date);
}
