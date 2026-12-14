// Input sanitisers for the API. Impossible numbers are rejected; implausible ones need explicit confirmation.
import type { Acvpu, Context, CultureSite, Gcs, LabResult, Observation, Skin, Vasopressor, WoundStatus } from "./types";

export class BadInput extends Error {
  constructor(msg: string, public status = 400, public extra?: unknown) {
    super(msg);
  }
}

const HARD: Record<string, [number, number]> = {
  hr: [0, 350], rr: [0, 120], spo2: [0, 100], temp: [20, 46], sbp: [0, 350], dbp: [0, 250], o2Lpm: [0, 60], urineMl: [0, 5000],
  lactate: [0, 40], glucose: [0, 100], wbc: [0, 500], platelets: [0, 2000], creatinine: [0, 30], bilirubin: [0, 80], pf: [20, 700], crp: [0, 1000], pct: [0, 1000],
};

/** Prompt 13: values that ask for confirmation before saving. */
export function implausible(o: Partial<Observation>): string[] {
  const out: string[] = [];
  if (o.hr != null && (o.hr < 20 || o.hr > 250)) out.push(`HR ${o.hr}`);
  if (o.rr != null && o.rr > 60) out.push(`RR ${o.rr}`);
  if (o.sbp != null && (o.sbp < 50 || o.sbp > 260)) out.push(`SBP ${o.sbp}`);
  if (o.temp != null && (o.temp < 32 || o.temp > 43)) out.push(`Temperature ${o.temp}`);
  if (o.spo2 != null && o.spo2 < 50) out.push(`SpO₂ ${o.spo2}`);
  return out;
}

function num(b: Record<string, unknown>, k: string): number | undefined {
  const v = b[k];
  if (v == null || v === "") return undefined;
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) throw new BadInput(`${k} must be a number`);
  const r = HARD[k];
  if (r && (n < r[0] || n > r[1])) throw new BadInput(`${k} ${n} is outside ${r[0]}–${r[1]}`);
  return n;
}

export function time(b: Record<string, unknown>, nowMs: number): number | undefined {
  const v = b.t ?? b.timestamp ?? b.collectedAt;
  if (v == null || v === "") return undefined;
  const t = typeof v === "number" ? v : Date.parse(String(v));
  if (!Number.isFinite(t)) throw new BadInput("time must be epoch ms or ISO time");
  if (t > nowMs + 5 * 60_000) throw new BadInput("time is in the future");
  return t;
}

const ACVPU: Acvpu[] = ["A", "C", "V", "P", "U"];

export function parseGcs(v: unknown): Gcs | undefined {
  if (v == null) return undefined;
  const g = v as Record<string, unknown>;
  const n = (x: unknown, lo: number, hi: number) => (x == null || x === "" ? null : Math.max(lo, Math.min(hi, Math.round(Number(x)))));
  return {
    e: n(g.e, 1, 4),
    v: g.v === "T" ? "T" : n(g.v, 1, 5),
    m: n(g.m, 1, 6),
    notTestable: g.notTestable ? String(g.notTestable).slice(0, 40) : undefined,
    source: g.source === "fast-gcs" ? "fast-gcs" : "nurse",
  };
}

export function parseObservation(b: Record<string, unknown>, nowMs: number) {
  const o: Partial<Observation> & { t?: number } = {};
  for (const k of ["hr", "rr", "sbp", "dbp", "spo2", "o2Lpm", "temp", "urineMl"] as const) {
    const n = num(b, k);
    if (n != null) o[k] = n;
  }
  if (b.onOxygen === true && o.o2Lpm == null) o.o2Lpm = 2;
  if (b.acvpu != null || b.consciousness != null) {
    const c = String(b.acvpu ?? b.consciousness).toUpperCase() as Acvpu;
    if (!ACVPU.includes(c)) throw new BadInput("acvpu must be one of A, C, V, P, U");
    o.acvpu = c;
  }
  const g = parseGcs(b.gcs);
  if (g) o.gcs = g;
  if (b.irregular != null) o.irregular = Boolean(b.irregular);
  const t = time(b, nowMs);
  if (t != null) o.t = t;
  if (!Object.keys(o).some((k) => k !== "t")) throw new BadInput("no observations in body");
  const bad = implausible(o);
  if (bad.length && b.confirmImplausible !== true) throw new BadInput(`Implausible value: ${bad.join(", ")}. Confirm to save.`, 422, { implausible: bad });
  return o;
}

export function parseLab(b: Record<string, unknown>, nowMs: number): Omit<LabResult, "id" | "by" | "t"> & { t?: number } {
  const o: Record<string, number> = {};
  for (const k of ["lactate", "glucose", "wbc", "platelets", "creatinine", "bilirubin", "pf", "crp", "pct"]) {
    const n = num(b, k);
    if (n != null) o[k] = n;
  }
  if (!Object.keys(o).length) throw new BadInput("no lab values in body");
  const t = time(b, nowMs);
  return { ...o, ...(t != null ? { t } : {}) };
}

const SKIN: Skin[] = ["normal", "mottled", "nonblanching"];
const WOUND: WoundStatus[] = ["none", "healing", "possible", "likely"];
const PRESSORS: Vasopressor[] = ["none", "dopamine", "dobutamine", "noradrenaline", "adrenaline"];
export const SITES: CultureSite[] = ["blood", "urine", "wound", "sputum", "drain", "line"];

export function parseContext(b: Record<string, unknown>, nowMs: number): Partial<Context> {
  const o: Partial<Context> = {};
  for (const k of ["infectionSuspected", "newArrhythmia", "newO2Fio2_40", "catheterised", "respiratorySupport", "betaBlocker", "pregnant"] as const)
    if (k in b) o[k] = Boolean(b[k]);
  if ("skin" in b) {
    if (!SKIN.includes(b.skin as Skin)) throw new BadInput(`skin must be one of ${SKIN.join(", ")}`);
    o.skin = b.skin as Skin;
  }
  if ("wound" in b) {
    if (!WOUND.includes(b.wound as WoundStatus)) throw new BadInput(`wound must be one of ${WOUND.join(", ")}`);
    o.wound = b.wound as WoundStatus;
  }
  if ("vasopressor" in b) {
    if (!PRESSORS.includes(b.vasopressor as Vasopressor)) throw new BadInput(`vasopressor must be one of ${PRESSORS.join(", ")}`);
    o.vasopressor = b.vasopressor as Vasopressor;
  }
  if ("vasopressorDose" in b) {
    const d = Number(b.vasopressorDose || 0);
    if (!(d >= 0 && d <= 50)) throw new BadInput("vasopressorDose must be 0–50");
    o.vasopressorDose = d;
  }
  if ("antipyreticAt" in b) o.antipyreticAt = b.antipyreticAt == null || b.antipyreticAt === "" ? null : b.antipyreticAt === "now" ? nowMs : (time({ t: b.antipyreticAt }, nowMs) ?? null);
  if ("usualSbp" in b) o.usualSbp = b.usualSbp == null || b.usualSbp === "" ? null : Math.round(Number(b.usualSbp));
  if ("baselineV" in b) o.baselineV = b.baselineV == null || b.baselineV === "" ? null : Math.max(1, Math.min(5, Math.round(Number(b.baselineV))));
  if ("suspectedSources" in b) {
    const arr = Array.isArray(b.suspectedSources) ? b.suspectedSources : [];
    o.suspectedSources = arr.filter((x): x is CultureSite => SITES.includes(x as CultureSite));
  }
  return o;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
  } catch {}
  throw new BadInput("body must be a JSON object");
}

export function errorResponse(e: unknown) {
  if (e instanceof BadInput) return Response.json({ error: e.message, ...(e.extra ? { details: e.extra } : {}) }, { status: e.status });
  console.error(e);
  return Response.json({ error: "internal error" }, { status: 500 });
}
