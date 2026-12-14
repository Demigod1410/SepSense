"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface Pt {
  t: number;
  v: number | undefined;
  /** Hollow, greyed point with a reason (e.g. "after antipyretic"). */
  mark?: string;
}

/** Horizontal band coloured by NEWS2 points (0 none, 1 yellow, 2 orange, 3 red). */
export interface Zone {
  lo: number;
  hi: number;
  score: 0 | 1 | 2 | 3;
}

interface Props {
  title: string;
  unit: string;
  points: Pt[];
  from: number;
  to: number;
  /** Hard limits for the y-axis (e.g. SpO₂ never above 100). */
  clamp?: [number, number];
  /** Smallest y-range shown, so small wobbles do not look dramatic. */
  minSpan?: number;
  zones?: Zone[];
  /** Dashed reference lines with labels (labels never overlap). */
  refs?: { y: number; label: string }[];
  /** Stretch the y-axis to show every reference line (labs). */
  includeRefs?: boolean;
  decimals?: number;
  height?: number;
  /** Personal baseline: dashed line with a light band of ± half. */
  baseline?: { v: number; half: number; label: string } | null;
  slope?: number | null;
  masked?: string | null;
  flag?: string | null;
  emptyText?: string;
}

const PAD = { l: 40, r: 14, t: 10, b: 34 };
const ZONE_FILL = ["transparent", "var(--g1)", "var(--g3)", "var(--g4)"];
const ZONE_OPACITY = [0, 0.13, 0.13, 0.12];

function niceStep(span: number, count: number) {
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
}

const fmtTime = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export function TrendChart({ title, unit, points, from, to, clamp, minSpan = 1, zones, refs, includeRefs, decimals = 0, height = 170, baseline, slope, masked, flag, emptyText = "no data" }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const gid = useId().replace(/:/g, "");
  const [w, setW] = useState(480);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(220, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = useMemo(() => points.filter((p): p is { t: number; v: number; mark?: string } => p.v != null && Number.isFinite(p.v)).sort((a, b) => a.t - b.t), [points]);

  // ---- y domain: fit the data (and baseline), pad it, keep a minimum span, round to nice ticks
  const { lo, hi, ticksY } = useMemo(() => {
    const vals = pts.map((p) => p.v);
    if (baseline) vals.push(baseline.v - baseline.half, baseline.v + baseline.half);
    if (includeRefs && refs) vals.push(...refs.map((r) => r.y));
    let a = vals.length ? Math.min(...vals) : 0;
    let b = vals.length ? Math.max(...vals) : 1;
    const span = Math.max(b - a, minSpan);
    const mid = (a + b) / 2;
    a = mid - span / 2 - span * 0.12;
    b = mid + span / 2 + span * 0.12;
    if (clamp) {
      if (a < clamp[0]) [a, b] = [clamp[0], Math.min(clamp[1], b + (clamp[0] - a))];
      if (b > clamp[1]) [a, b] = [Math.max(clamp[0], a - (b - clamp[1])), clamp[1]];
    }
    const step = niceStep(b - a, 4);
    const lo = Math.max(clamp?.[0] ?? -Infinity, Math.floor(a / step) * step);
    const hi = Math.min(clamp?.[1] ?? Infinity, Math.ceil(b / step) * step);
    const ticksY: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticksY.push(+v.toFixed(6));
    return { lo, hi, ticksY };
  }, [pts, baseline, refs, includeRefs, minSpan, clamp]);

  const iw = w - PAD.l - PAD.r;
  const ih = height - PAD.t - PAD.b;
  const x = (t: number) => PAD.l + ((t - from) / (to - from || 1)) * iw;
  const y = (v: number) => PAD.t + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo || 1)) * ih;

  // ---- x ticks: a step that leaves ~80 px per label; the date is shown when it changes
  const ticksX = useMemo(() => {
    const spanH = (to - from) / 3600_000;
    const maxTicks = Math.max(2, Math.floor(iw / 80));
    const step = [1, 2, 3, 4, 6, 8, 12, 24, 48, 72].find((s) => spanH / s <= maxTicks) ?? 96;
    const out: number[] = [];
    const d = new Date(from);
    d.setMinutes(0, 0, 0);
    if (step >= 24) d.setHours(0);
    else d.setHours(Math.ceil(d.getHours() / step) * step);
    for (let t = d.getTime(); t <= to; t += step * 3600_000) if (t >= from) out.push(t);
    return { ticks: out, daily: step >= 24 };
  }, [from, to, iw]);

  // ---- reference labels: spread so they never overlap (≥12 px apart), drawn on the left inside the plot
  const refLabels = useMemo(() => {
    const inRange = (refs ?? []).filter((r) => r.y >= lo && r.y <= hi).map((r) => ({ ...r, py: y(r.y), ly: y(r.y) - 3 }));
    inRange.sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < inRange.length; i++) if (inRange[i].ly - inRange[i - 1].ly < 12) inRange[i].ly = inRange[i - 1].ly + 12;
    return inRange;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refs, lo, hi, height, w]);

  const path = useMemo(() => pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(""), [pts, w, lo, hi, from, to, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const showDots = pts.length <= 60;
  const last = pts.at(-1);
  const hp = hover != null ? pts[hover] : null;
  const zoneOf = (v: number) => zones?.find((z) => v >= z.lo && v < z.hi)?.score ?? 0;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!pts.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const t = from + ((e.clientX - r.left - PAD.l) / iw) * (to - from);
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].t - t) < Math.abs(pts[best].t - t)) best = i;
    setHover(best);
  }

  const fmt = (v: number) => v.toFixed(decimals);

  return (
    <figure className={`rounded-2xl border bg-surface p-3.5 shadow-card ${flag ? "border-[var(--g1)]" : "border-line"} ${masked ? "opacity-60 grayscale" : ""}`}>
      <figcaption className="mb-1 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[13px] font-semibold text-ink">{title}</span>
            {slope != null && Number.isFinite(slope) && pts.length >= 2 && Math.abs(slope) >= 0.05 && (
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular ${flag ? "bg-[var(--g1-bg)] text-[var(--g1-ink)]" : "bg-surface-3 text-ink-2"}`}>
                {slope > 0 ? "↗ +" : slope < 0 ? "↘ −" : "→ ±"}
                {Math.abs(slope).toFixed(Math.abs(slope) < 10 ? 1 : 0)} {unit}/day
              </span>
            )}
          </div>
          {baseline && (
            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-3">
              <svg width="18" height="6" aria-hidden>
                <line x1="0" x2="18" y1="3" y2="3" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="4 3" />
              </svg>
              {baseline.label}
            </span>
          )}
        </div>
        <span className="shrink-0 text-right tabular text-sm text-ink-2">
          {last ? (
            <>
              <span key={fmt(last.v)} className="tick text-xl font-semibold text-ink">
                {fmt(last.v)}
              </span>{" "}
              {unit}
            </>
          ) : (
            emptyText
          )}
        </span>
      </figcaption>
      {(masked || flag) && <p className={`mb-1 text-[11px] font-medium ${masked ? "text-ink-3" : "text-[var(--g1-ink)]"}`}>{masked ? `Masked: ${masked}` : `⚑ ${flag}`}</p>}
      <div ref={wrap} className="relative">
        <svg width={w} height={height} className="block touch-none select-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`${title} over time`}>
          <defs>
            <clipPath id={`c${gid}`}>
              <rect x={PAD.l} y={PAD.t} width={iw} height={ih} />
            </clipPath>
          </defs>
          {/* NEWS2 score zones */}
          <g clipPath={`url(#c${gid})`}>
            {zones?.map((z, i) =>
              z.score === 0 ? null : (
                <rect key={i} x={PAD.l} width={iw} y={y(Math.min(hi, z.hi))} height={Math.max(0, y(Math.max(lo, z.lo)) - y(Math.min(hi, z.hi)))} fill={ZONE_FILL[z.score]} fillOpacity={ZONE_OPACITY[z.score]} />
              ),
            )}
            {baseline && (
              <>
                <rect x={PAD.l} width={iw} y={y(baseline.v + baseline.half)} height={Math.max(0, y(baseline.v - baseline.half) - y(baseline.v + baseline.half))} fill="var(--accent)" fillOpacity={0.07} />
                <line x1={PAD.l} x2={PAD.l + iw} y1={y(baseline.v)} y2={y(baseline.v)} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 4" opacity={0.8} />
              </>
            )}
          </g>
          {/* grid */}
          {ticksY.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={PAD.l + iw} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
              <text x={PAD.l - 7} y={y(v) + 3.5} textAnchor="end" fontSize="10.5" fill="var(--ink-3)" className="tabular">
                {Number.isInteger(v) ? v : v.toFixed(1)}
              </text>
            </g>
          ))}
          <line x1={PAD.l} x2={PAD.l + iw} y1={PAD.t + ih} y2={PAD.t + ih} stroke="var(--line-strong)" />
          {ticksX.ticks.map((t, i) => {
            const newDay = i === 0 || new Date(t).getDate() !== new Date(ticksX.ticks[i - 1]).getDate();
            if (ticksX.daily)
              return (
                <g key={t}>
                  <line x1={x(t)} x2={x(t)} y1={PAD.t + ih} y2={PAD.t + ih + 4} stroke="var(--line-strong)" />
                  <text x={x(t)} y={height - 19} textAnchor="middle" fontSize="10.5" fontWeight={600} fill="var(--ink-2)">
                    {fmtDate(t)}
                  </text>
                </g>
              );
            return (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={PAD.t + ih} y2={PAD.t + ih + 4} stroke="var(--line-strong)" />
                <text x={x(t)} y={height - 19} textAnchor="middle" fontSize="10.5" fill="var(--ink-3)" className="tabular">
                  {fmtTime(t)}
                </text>
                {newDay && (
                  <text x={x(t)} y={height - 6} textAnchor="middle" fontSize="10" fontWeight={600} fill="var(--ink-2)">
                    {fmtDate(t)}
                  </text>
                )}
              </g>
            );
          })}
          {/* reference lines */}
          {refLabels.map((r) => (
            <g key={`${r.y}-${r.label}`}>
              <line x1={PAD.l} x2={PAD.l + iw} y1={r.py} y2={r.py} stroke="var(--ink-3)" strokeDasharray="3 4" strokeWidth={1} />
              <text x={PAD.l + 5} y={r.ly} fontSize="10" fill="var(--ink-2)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">
                {r.label}
              </text>
            </g>
          ))}
          {/* data */}
          {pts.length > 1 && <path d={path} pathLength={1} fill="none" stroke="var(--series)" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" className="draw" />}
          {pts.map((p, i) => {
            const isLast = i === pts.length - 1;
            if (!showDots && !isLast && !p.mark) return null;
            return p.mark ? (
              <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r={4} fill="var(--surface)" stroke="var(--ink-3)" strokeWidth={2} />
            ) : (
              <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r={isLast ? 4.5 : 3.25} fill="var(--series)" stroke="var(--surface)" strokeWidth={isLast ? 2 : 1.5} />
            );
          })}
          {pts.length === 0 && (
            <text x={PAD.l + iw / 2} y={PAD.t + ih / 2} textAnchor="middle" fontSize="12" fill="var(--ink-3)">
              {emptyText}
            </text>
          )}
          {hp && (
            <g pointerEvents="none">
              <line x1={x(hp.t)} x2={x(hp.t)} y1={PAD.t} y2={PAD.t + ih} stroke="var(--ink-3)" strokeDasharray="2 3" />
              <circle cx={x(hp.t)} cy={y(hp.v)} r={5.5} fill="var(--series)" stroke="var(--surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hp && (
          <div
            className="pointer-events-none absolute z-10 rounded-lg border border-line bg-surface/95 px-2.5 py-1.5 text-xs shadow-float backdrop-blur tabular"
            style={{ left: Math.min(Math.max(x(hp.t) + 10, 0), w - 150), top: Math.max(0, y(hp.v) - 54) }}
          >
            <div className="text-ink-3">
              {fmtDate(hp.t)}, {fmtTime(hp.t)}
            </div>
            <div className="font-semibold text-ink">
              {fmt(hp.v)} <span className="font-normal text-ink-2">{unit}</span>
              {zones && zoneOf(hp.v) > 0 && <span className="ml-1.5 rounded bg-[var(--g3-bg)] px-1 text-[10px] text-[var(--g3-ink)]">NEWS2 +{zoneOf(hp.v)}</span>}
            </div>
            {hp.mark && <div className="text-ink-3">{hp.mark}</div>}
          </div>
        )}
      </div>
    </figure>
  );
}

/** Legend shown once above a group of vital-sign charts. */
export function ChartLegend() {
  const sw = (fill: string, op: number) => <span className="inline-block h-3 w-4 rounded-sm border border-line" style={{ background: fill, opacity: op * 4 }} />;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-2">
      <span className="flex items-center gap-1.5">{sw("var(--g1)", ZONE_OPACITY[1])} NEWS2 +1</span>
      <span className="flex items-center gap-1.5">{sw("var(--g3)", ZONE_OPACITY[2])} NEWS2 +2</span>
      <span className="flex items-center gap-1.5">{sw("var(--g4)", ZONE_OPACITY[3])} NEWS2 +3</span>
      <span className="flex items-center gap-1.5">
        <svg width="18" height="6" aria-hidden>
          <line x1="0" x2="18" y1="3" y2="3" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="4 3" />
        </svg>
        personal baseline
      </span>
      <span className="flex items-center gap-1.5">
        <svg width="18" height="6" aria-hidden>
          <line x1="0" x2="18" y1="3" y2="3" stroke="var(--ink-3)" strokeDasharray="3 4" />
        </svg>
        other published threshold
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-ink-3" /> masked reading
      </span>
    </div>
  );
}
