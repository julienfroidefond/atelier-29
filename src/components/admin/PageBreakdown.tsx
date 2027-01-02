import type { PageBreakdownAnalytics, PageCategoryKey } from "@/lib/analytics";
import { formatCount, formatPercent } from "@/lib/stats-format";

const CATEGORY_COLORS: Record<PageCategoryKey, string> = {
  home: "var(--accent)",
  patterns: "var(--ink)",
  atelier: "var(--green)",
  mcp: "var(--gold)",
  other: "var(--ink-faint)",
};

interface PageBreakdownProps {
  items: PageBreakdownAnalytics[];
  total: number;
}

export function PageBreakdown({ items, total }: PageBreakdownProps) {
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const gap = items.length > 1 ? 3 : 0;
  const segments = items.reduce<
    { item: PageBreakdownAnalytics; visible: number; dashOffset: number }[]
  >((accumulator, item) => {
    const length = item.share * circumference;
    const consumed = accumulator.reduce((sum, segment) => sum + segment.item.share * circumference, 0);
    accumulator.push({
      item,
      visible: Math.max(0, length - gap),
      dashOffset: -consumed,
    });
    return accumulator;
  }, []);

  return (
    <div>
      <div className="relative mx-auto w-[188px] max-w-full">
        <svg viewBox="0 0 180 180" role="img" aria-label={`Répartition des ${formatCount(total)} pages vues par espace du site`} className="h-auto w-full">
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="var(--paper-deep)"
            strokeWidth="20"
          />
          <g transform="rotate(-90 90 90)">
            {segments.map(({ item, visible, dashOffset }) => (
              <circle
                key={item.key}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={CATEGORY_COLORS[item.key]}
                strokeWidth="20"
                strokeDasharray={`${visible} ${Math.max(0, circumference - visible)}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
              />
            ))}
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-[1.85rem] font-semibold leading-none tracking-tight">
            {formatCount(total)}
          </span>
          <span className="mt-1 font-mono text-[0.58rem] uppercase tracking-[0.14em] text-ink-faint">
            {total > 1 ? "pages vues" : "page vue"}
          </span>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="mt-5 text-center text-sm leading-relaxed text-ink-faint">
          Aucune page vue sur cette période.
        </p>
      ) : (
        <ul className="mt-5 space-y-2.5">
          {items.map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: CATEGORY_COLORS[item.key] }}
                />
                <span className="truncate text-ink-soft">{item.label}</span>
              </span>
              <span className="shrink-0 font-mono text-[0.7rem] tabular-nums text-ink">
                {formatCount(item.views)}
                <span className="ml-1.5 text-ink-faint">{formatPercent(item.share, 0)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
