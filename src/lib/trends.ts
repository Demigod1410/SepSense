// Trends and personal baselines (docs/sepsis_alert_v2.pdf, "Trends and personal baselines", Prompt 12).
// Published thresholds stay unchanged; a trend only makes a flag come earlier. It never sets or lowers a grade.
import type { Settings } from "./settings";
import type { VitalKey } from "./types";

export interface Pt {
  t: number;
  v: number;
}
const DAY = 24 * 3600_000;
const H = 3600_000;

export function median(xs: number[]) {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Least-squares line through the last `window` points. Slope in units per day. */
export function fitLine(pts: Pt[], window: number) {
  const p = pts.slice(-window);
  if (p.length < 2) return null;
  const t0 = p[0].t;
  const xs = p.map((x) => (x.t - t0) / DAY);
  const ys = p.map((x) => x.v);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  const icpt = my - slope * mx;
  return { slope, at: (t: number) => icpt + slope * ((t - t0) / DAY), n: p.length };
}

export interface Threshold {
  v: number;
  dir: "up" | "down";
  label: string;
  source: string;
  strict?: boolean; // crossed only when strictly beyond v
}

/** Published thresholds each vital may be heading for (table "Danger direction and baseline"). */
export const THRESHOLDS: Record<VitalKey, Threshold[]> = {
  hr: [
    { v: 91, dir: "up", label: "91 (NEWS2 +1, NICE moderate-to-high, SIRS >90)", source: "news2" },
    { v: 111, dir: "up", label: "111 (NEWS2 +2)", source: "news2" },
    { v: 131, dir: "up", label: "131 (NEWS2 +3, NICE high risk >130)", source: "nice" },
    { v: 50, dir: "down", label: "50 (NEWS2 +1)", source: "news2" },
  ],
  rr: [
    { v: 21, dir: "up", label: "21 (NEWS2 +2, SIRS >20)", source: "news2" },
    { v: 22, dir: "up", label: "22 (qSOFA)", source: "qsofa" },
    { v: 25, dir: "up", label: "25 (NEWS2 +3, NICE high risk)", source: "nice" },
    { v: 8, dir: "down", label: "8 (NEWS2 +3)", source: "news2" },
  ],
  sbp: [
    { v: 110, dir: "down", label: "110 (NEWS2 +1)", source: "news2" },
    { v: 100, dir: "down", label: "100 (NEWS2 +2, qSOFA)", source: "news2" },
    { v: 90, dir: "down", label: "90 (NEWS2 +3, NICE high risk)", source: "nice" },
    { v: 220, dir: "up", label: "220 (NEWS2 +3)", source: "news2" },
  ],
  spo2: [
    { v: 95, dir: "down", label: "95 (NEWS2 +1)", source: "news2" },
    { v: 93, dir: "down", label: "93 (NEWS2 +2)", source: "news2" },
    { v: 91, dir: "down", label: "91 (NEWS2 +3)", source: "news2" },
  ],
  temp: [
    { v: 38.1, dir: "up", label: "38.1 °C (NEWS2 +1, SIRS >38)", source: "news2" },
    { v: 36.0, dir: "down", label: "36.0 °C (NEWS2 +1, SIRS <36)", source: "news2" },
  ],
};

export const VITAL_NAME: Record<VitalKey | "news2", string> = { hr: "HR", rr: "RR", sbp: "SBP", spo2: "SpO₂", temp: "Temperature", news2: "NEWS2" };

const crossed = (x: number, th: Threshold) =>
  th.dir === "up" ? (th.strict ? x > th.v : x >= th.v) : th.strict ? x < th.v : x <= th.v;

export interface Approach {
  threshold: Threshold;
  etaHours: number;
}

/** Extend the fitted line; flag if it reaches the next uncrossed threshold before the next due round. */
export function approaching(pts: Pt[], thresholds: Threshold[], now: number, nextDueAt: number, window: number): Approach | null {
  const line = fitLine(pts, window);
  if (!line || Math.abs(line.slope) < 1e-9) return null;
  const last = pts.at(-1)!.v;
  const dir = line.slope > 0 ? "up" : "down";
  const ahead = thresholds
    .filter((th) => th.dir === dir && !crossed(last, th))
    .sort((a, b) => (dir === "up" ? a.v - b.v : b.v - a.v) || (a.strict ? -1 : 1));
  const th = ahead[0];
  if (!th) return null;
  const horizon = Math.max(nextDueAt, now);
  if (!crossed(line.at(horizon), th)) return null;
  // Time at which the line reaches the threshold (from now).
  const tHit = pts.at(-1)!.t + ((th.v - last) / line.slope) * DAY;
  return { threshold: th, etaHours: Math.max(0, (tHit - now) / H) };
}

/** Two-sided CUSUM against the personal baseline (standardised by sigma). */
export function cusum(pts: Pt[], baseline: number, sigma: number, k: number, h: number) {
  let hi = 0;
  let lo = 0;
  for (const p of pts) {
    const z = (p.v - baseline) / sigma;
    hi = Math.max(0, hi + z - k);
    lo = Math.max(0, lo - z - k);
  }
  return { hi, lo, shift: hi > h ? ("up" as const) : lo > h ? ("down" as const) : null };
}

/** Personal baseline: median of stable readings (NEWS2 0–2) in the first 24 h, or pre-op readings. */
export function personalBaseline(
  obs: ({ t: number; news2: number } & Partial<Record<VitalKey, number>>)[],
  key: VitalKey,
  admittedAt: number,
  surgeryAt: number | null,
) {
  const preop = surgeryAt != null ? obs.filter((o) => o.t < surgeryAt && o[key] != null) : [];
  const pool = preop.length ? preop : obs.filter((o) => o.t < admittedAt + DAY && o.news2 <= 2 && o[key] != null);
  return median(pool.map((o) => o[key]!));
}

/** Post-op CRP: expected to peak day 2–3 then fall. Flag failure to fall after day 3 or a second rise. */
export function crpPattern(pts: Pt[], surgeryAt: number | null) {
  if (surgeryAt == null || pts.length < 2) return null;
  const s = [...pts].filter((p) => p.t >= surgeryAt).sort((a, b) => a.t - b.t);
  if (s.length < 2) return null;
  let peakI = 0;
  s.forEach((p, i) => p.v > s[peakI].v && (peakI = i));
  const peak = s[peakI];
  let nadir = peak.v;
  for (let i = peakI + 1; i < s.length; i++) {
    if (s[i].v > nadir) return { abnormal: true, reason: `Second rise after falling (nadir ${nadir} → ${s[i].v} mg/L)`, peak: peak.v, nadir };
    nadir = Math.min(nadir, s[i].v);
  }
  const last = s.at(-1)!;
  const day = (last.t - surgeryAt) / DAY;
  if (day > 3 && peakI === s.length - 1) return { abnormal: true, reason: `Not falling after post-op day 3 (${last.v} mg/L on day ${Math.floor(day)})`, peak: peak.v, nadir };
  return { abnormal: false, reason: "Expected post-op curve", peak: peak.v, nadir: peakI < s.length - 1 ? nadir : null };
}

/** PCT: flag a rise after falling; report the fall from peak (≥80% supports stopping antibiotics, SAPS). */
export function pctPattern(pts: Pt[]) {
  if (pts.length < 2) return null;
  const s = [...pts].sort((a, b) => a.t - b.t);
  let peakI = 0;
  s.forEach((p, i) => p.v > s[peakI].v && (peakI = i));
  let nadir = s[peakI].v;
  let reRise: string | null = null;
  for (let i = peakI + 1; i < s.length; i++) {
    if (s[i].v > nadir) reRise = `PCT rising again (${nadir} → ${s[i].v} ng/mL)`;
    nadir = Math.min(nadir, s[i].v);
  }
  const fall = s[peakI].v > 0 ? (s[peakI].v - s.at(-1)!.v) / s[peakI].v : 0;
  return { reRise, fallFromPeak: fall, peak: s[peakI].v, supportsStopping: fall >= 0.8 };
}

export interface TrendFlag {
  param: VitalKey | "news2" | "crp" | "pct";
  kind: "approaching" | "cusum" | "expected-postop" | "fever-postop" | "crp" | "pct" | "news2-rising";
  text: string;
  source: string;
}

export interface VitalTrend {
  key: VitalKey;
  points: (Pt & { masked?: string })[];
  slopePerDay: number | null;
  baseline: number | null;
  baselineSource: "override" | "pre-op" | "first 24 h" | null;
  masked: string | null;
  approach: Approach | null;
  cusum: "up" | "down" | null;
  thresholds: Threshold[];
}

export interface TrendInput {
  obs: ({ t: number; news2: number; newsParts: Partial<Record<VitalKey, number>> } & Partial<Record<VitalKey, number>>)[];
  labs: { t: number; crp?: number; pct?: number }[];
  now: number;
  nextDueAt: number;
  admittedAt: number;
  surgeryAt: number | null;
  context: { betaBlocker?: boolean; antipyreticAt?: number | null; pregnant?: boolean; usualSbp?: number | null };
  overrides?: Partial<Record<VitalKey, { value: number }>>;
  settings: Pick<Settings, "slopeWindow" | "cusumK" | "cusumH" | "cusumSigma" | "antipyreticHours">;
}

export function analyzeTrends(inp: TrendInput) {
  const { obs, settings: S, context: c, now } = inp;
  const flags: TrendFlag[] = [];
  const vitals: Record<VitalKey, VitalTrend> = {} as never;
  const keys: VitalKey[] = ["hr", "rr", "sbp", "spo2", "temp"];
  const anti = c.antipyreticAt ?? null;
  const inAnti = (t: number) => anti != null && t >= anti && t <= anti + S.antipyreticHours * H;

  for (const k of keys) {
    const points = obs
      .filter((o) => o[k] != null)
      .map((o) => ({ t: o.t, v: o[k]!, masked: k === "temp" && inAnti(o.t) ? "after antipyretic" : undefined }));
    const ov = inp.overrides?.[k];
    const pb = personalBaseline(obs, k, inp.admittedAt, inp.surgeryAt);
    const baseline = ov ? ov.value : (pb ?? null);
    const baselineSource = ov ? "override" : pb == null ? null : inp.surgeryAt != null && obs.some((o) => o.t < inp.surgeryAt! && o[k] != null) ? "pre-op" : "first 24 h";
    let masked: string | null = null;
    if (k === "hr" && c.betaBlocker) masked = "Beta-blocker: heart rate may not rise (NICE NG253 1.4)";
    if (k === "temp" && points.length && points.at(-1)!.masked) masked = "Within 6 h of an antipyretic: temperature may be lowered";
    const ths = [...THRESHOLDS[k]];
    // Personal baseline can only make a flag earlier: NICE "more than 40 mmHg below the person's normal".
    if (k === "sbp") {
      const usual = c.usualSbp ?? baseline;
      if (usual != null && usual - 40 > 90) ths.push({ v: usual - 40, dir: "down", strict: true, label: `${usual - 40} (NICE: more than 40 below usual ${usual})`, source: "nice" });
    }
    const line = fitLine(points, S.slopeWindow);
    const approach = masked ? null : approaching(points, ths, now, inp.nextDueAt, S.slopeWindow);
    const sigma = S.cusumSigma[k];
    const after = baseline != null ? points.filter((p) => p.t >= inp.admittedAt + 24 * H || (inp.surgeryAt != null && p.t >= inp.surgeryAt)) : [];
    const cs = !masked && baseline != null && after.length >= 2 ? cusum(after, baseline, sigma, S.cusumK, S.cusumH).shift : null;
    vitals[k] = { key: k, points, slopePerDay: line?.slope ?? null, baseline, baselineSource, masked, approach, cusum: cs, thresholds: ths };
    if (approach) flags.push({ param: k, kind: "approaching", text: `Approaching threshold: ${VITAL_NAME[k]} heading for ${approach.threshold.label}`, source: approach.threshold.source });
    if (cs) flags.push({ param: k, kind: "cusum", text: `Sustained shift ${cs} from personal baseline: ${VITAL_NAME[k]} (CUSUM)`, source: "cusum" });
  }

  // NEWS2 total trend
  const newsPts = obs.map((o) => ({ t: o.t, v: o.news2 }));
  const newsLine = fitLine(newsPts, S.slopeWindow);
  const last4 = newsPts.slice(-4).map((p) => p.v);
  if (last4.length === 4 && last4.every((x, i) => i === 0 || x > last4[i - 1]))
    flags.push({ param: "news2", kind: "news2-rising", text: `NEWS2 rising over 3 consecutive rounds (${last4.join(" → ")})`, source: "finnishNews" });

  // Post-op window: temperature-only rise in the first 48 h is labelled "Expected post-op".
  const lastObs = obs.at(-1);
  if (inp.surgeryAt != null && lastObs?.temp != null) {
    const hrsPostOp = (lastObs.t - inp.surgeryAt) / H;
    const tempIssue = lastObs.temp > 38 || flags.some((f) => f.param === "temp");
    const others = keys.filter((k) => k !== "temp").some((k) => (lastObs.newsParts[k] ?? 0) > 0) || flags.some((f) => f.param !== "temp" && f.param !== "news2");
    if (tempIssue && hrsPostOp < 48 && !others) {
      for (let i = flags.length - 1; i >= 0; i--) if (flags[i].param === "temp") flags.splice(i, 1);
      flags.push({ param: "temp", kind: "expected-postop", text: `Expected post-op: temperature ${lastObs.temp} °C within 48 h of surgery (NEWS2 still scored)`, source: "galicier" });
    } else if (lastObs.temp > 38 && hrsPostOp >= 48) {
      flags.push({ param: "temp", kind: "fever-postop", text: `New fever after 48 h post-op (${lastObs.temp} °C)`, source: "galicier" });
    }
  }

  // Labs after surgery
  const crpPts = inp.labs.filter((l) => l.crp != null).map((l) => ({ t: l.t, v: l.crp! }));
  const pctPts = inp.labs.filter((l) => l.pct != null).map((l) => ({ t: l.t, v: l.pct! }));
  const crp = crpPattern(crpPts, inp.surgeryAt);
  if (crp?.abnormal) flags.push({ param: "crp", kind: "crp", text: `CRP pattern abnormal: ${crp.reason}`, source: "crpSpine" });
  const pct = pctPattern(pctPts);
  if (pct?.reRise) flags.push({ param: "pct", kind: "pct", text: pct.reRise, source: "saps" });

  // Fastest-moving parameter for the ward card arrow (slope relative to its CUSUM sigma).
  let fastest: { key: VitalKey; dir: "up" | "down"; perDay: number; towardsThreshold: boolean } | null = null;
  let best = 0;
  for (const k of keys) {
    const t = vitals[k];
    if (t.slopePerDay == null || t.masked) continue;
    const z = Math.abs(t.slopePerDay) / S.cusumSigma[k];
    if (z > best && z > 0.5) {
      best = z;
      fastest = { key: k, dir: t.slopePerDay > 0 ? "up" : "down", perDay: t.slopePerDay, towardsThreshold: !!t.approach };
    }
  }

  const notes: string[] = [];
  if (c.pregnant) notes.push("Pregnancy: baseline HR 10–15 bpm higher (NICE); personal baseline used");
  return { vitals, news2: { points: newsPts, slopePerDay: newsLine?.slope ?? null }, flags, crp, pct, fastest, notes };
}
export type Trends = ReturnType<typeof analyzeTrends>;
