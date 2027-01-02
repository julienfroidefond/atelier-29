"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { DailyAnalyticsPoint } from "@/lib/analytics";
import { formatCount, formatDayLong, formatDayShort } from "@/lib/stats-format";

interface TrafficChartProps {
  data: DailyAnalyticsPoint[];
}

const CHART_HEIGHT = 252;
const MARGINS = { top: 16, right: 16, bottom: 28, left: 42 };
const PAGE_COLOR = "var(--accent)";
const VISITOR_COLOR = "var(--green)";

function niceStep(rawStep: number): number {
  if (rawStep <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(points.length - 1, index + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function TrafficChart({ data }: TrafficChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(720);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const next = Math.round(element.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    const safeWidth = Math.max(280, width);
    const plotWidth = Math.max(1, safeWidth - MARGINS.left - MARGINS.right);
    const plotHeight = CHART_HEIGHT - MARGINS.top - MARGINS.bottom;
    const peak = Math.max(
      1,
      ...data.map((point) => Math.max(point.pageViews, point.visitors)),
    );
    const step = niceStep(peak / 4);
    const yMax = Math.max(step * 4, peak);
    const ticks: number[] = [];
    for (let value = 0; value <= yMax + 1e-9; value += step) ticks.push(value);

    const count = data.length;
    const xFor = (index: number) =>
      count <= 1 ? MARGINS.left + plotWidth / 2 : MARGINS.left + (index / (count - 1)) * plotWidth;
    const yFor = (value: number) => MARGINS.top + plotHeight - (value / yMax) * plotHeight;

    const pagesPoints = data.map((point, index) => ({ x: xFor(index), y: yFor(point.pageViews) }));
    const visitorsPoints = data.map((point, index) => ({ x: xFor(index), y: yFor(point.visitors) }));

    const pagesLine = smoothPath(pagesPoints);
    const visitorsLine = smoothPath(visitorsPoints);
    const baseline = MARGINS.top + plotHeight;
    const pagesArea =
      pagesLine && pagesPoints.length > 0
        ? `${pagesLine} L ${pagesPoints[pagesPoints.length - 1].x} ${baseline} L ${pagesPoints[0].x} ${baseline} Z`
        : "";

    const tickTarget = safeWidth >= 620 ? 7 : 4;
    const tickIndices = new Set<number>();
    if (count > 0) {
      const slots = Math.min(tickTarget, count);
      for (let slot = 0; slot < slots; slot += 1) {
        tickIndices.add(Math.round((slot * (count - 1)) / Math.max(1, slots - 1)));
      }
      tickIndices.add(count - 1);
    }

    return {
      safeWidth,
      plotWidth,
      plotHeight,
      baseline,
      yMax,
      ticks,
      xFor,
      yFor,
      pagesPoints,
      visitorsPoints,
      pagesLine,
      visitorsLine,
      pagesArea,
      tickIndices: Array.from(tickIndices).sort((left, right) => left - right),
    };
  }, [data, width]);

  const handlePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (data.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const ratio = (localX - MARGINS.left) / Math.max(1, geometry.plotWidth);
    const index = Math.round(clamp(ratio, 0, 1) * (data.length - 1));
    setHoverIndex(clamp(index, 0, data.length - 1));
  };

  const hovered = hoverIndex !== null ? data[hoverIndex] : null;
  const hoverX = hoverIndex !== null ? geometry.xFor(hoverIndex) : 0;
  const hoverPagesY = hovered ? geometry.yFor(hovered.pageViews) : 0;
  const hoverVisitorsY = hovered ? geometry.yFor(hovered.visitors) : 0;
  const showDots = data.length <= 31;
  const tooltipLeft =
    hovered !== null
      ? clamp(hoverX, 92, Math.max(92, geometry.safeWidth - 92))
      : 0;

  const summary = data.length
    ? `Fréquentation sur ${data.length} jours : ${formatCount(data.reduce((sum, point) => sum + point.pageViews, 0))} pages vues, du ${formatDayLong(data[0].date)} au ${formatDayLong(data[data.length - 1].date)}.`
    : "Aucune donnée de fréquentation.";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[0.64rem] uppercase tracking-[0.1em] text-ink-soft">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-2 w-2 rounded-full bg-accent" /> Pages vues
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-2 w-2 rounded-full bg-green" /> Visiteurs uniques
        </span>
      </div>

      <div
        ref={containerRef}
        className="relative mt-4 w-full touch-pan-y select-none"
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onPointerLeave={() => setHoverIndex(null)}
        onPointerCancel={() => setHoverIndex(null)}
      >
        <svg
          role="img"
          aria-label={summary}
          width={geometry.safeWidth}
          height={CHART_HEIGHT}
          viewBox={`0 0 ${geometry.safeWidth} ${CHART_HEIGHT}`}
          className="block h-[252px] w-full overflow-visible"
        >
          <defs>
            <linearGradient id="traffic-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PAGE_COLOR} stopOpacity="0.24" />
              <stop offset="100%" stopColor={PAGE_COLOR} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Grille horizontale */}
          {geometry.ticks.map((tick) => {
            const y = geometry.yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={MARGINS.left}
                  x2={geometry.safeWidth - MARGINS.right}
                  y1={y}
                  y2={y}
                  stroke="var(--line)"
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? undefined : "3 5"}
                  opacity={tick === 0 ? 0.9 : 0.65}
                />
                <text
                  x={MARGINS.left - 9}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-ink-faint font-mono text-[10px]"
                >
                  {formatCount(tick)}
                </text>
              </g>
            );
          })}

          {/* Étiquettes de dates */}
          {geometry.tickIndices.map((index) => {
            const point = data[index];
            if (!point) return null;
            const x = geometry.xFor(index);
            const anchor =
              index === 0 ? "start" : index === data.length - 1 ? "end" : "middle";
            return (
              <text
                key={point.date}
                x={x}
                y={CHART_HEIGHT - 6}
                textAnchor={anchor}
                className="fill-ink-faint font-mono text-[10px]"
              >
                {formatDayShort(point.date)}
              </text>
            );
          })}

          <path d={geometry.pagesArea} fill="url(#traffic-area)" />
          <path
            d={geometry.pagesLine}
            fill="none"
            stroke={PAGE_COLOR}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={geometry.visitorsLine}
            fill="none"
            stroke={VISITOR_COLOR}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {showDots
            ? geometry.pagesPoints.map((point, index) => (
                <circle
                  key={`pages-${data[index]?.date ?? index}`}
                  cx={point.x}
                  cy={point.y}
                  r={hoverIndex === index ? 4 : 2.6}
                  fill="var(--card)"
                  stroke={PAGE_COLOR}
                  strokeWidth={2}
                />
              ))
            : null}
          {showDots
            ? geometry.visitorsPoints.map((point, index) => (
                <circle
                  key={`visitors-${data[index]?.date ?? index}`}
                  cx={point.x}
                  cy={point.y}
                  r={hoverIndex === index ? 3.6 : 2.2}
                  fill="var(--card)"
                  stroke={VISITOR_COLOR}
                  strokeWidth={1.8}
                />
              ))
            : null}

          {hovered ? (
            <g pointerEvents="none">
              <line
                x1={hoverX}
                x2={hoverX}
                y1={MARGINS.top}
                y2={geometry.baseline}
                stroke="var(--ink-faint)"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
              <circle cx={hoverX} cy={hoverPagesY} r={5} fill={PAGE_COLOR} stroke="var(--card)" strokeWidth={2} />
              <circle cx={hoverX} cy={hoverVisitorsY} r={4.5} fill={VISITOR_COLOR} stroke="var(--card)" strokeWidth={2} />
            </g>
          ) : null}
        </svg>

        {hovered ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-1 z-10 w-[184px] -translate-x-1/2 rounded-xl border border-line-strong bg-card/95 px-3.5 py-3 shadow-[0_18px_35px_-22px_rgba(31,28,25,0.65)] backdrop-blur-sm"
            style={{ left: tooltipLeft }}
          >
            <p className="font-mono text-[0.62rem] uppercase tracking-[0.1em] text-ink-faint">
              {formatDayLong(hovered.date)}
            </p>
            <p className="mt-1.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-ink-soft">Pages vues</span>
              <span className="font-display text-base font-semibold text-accent">
                {formatCount(hovered.pageViews)}
              </span>
            </p>
            <p className="mt-0.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-ink-soft">Visiteurs</span>
              <span className="font-display text-base font-semibold text-green">
                {formatCount(hovered.visitors)}
              </span>
            </p>
            <p className="mt-0.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-ink-soft">Vues de modèles</span>
              <span className="font-mono text-xs font-medium text-ink">
                {formatCount(hovered.patternViews)}
              </span>
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
