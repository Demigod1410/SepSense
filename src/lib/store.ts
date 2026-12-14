// In-memory store for the prototype, kept on globalThis so it survives dev hot reloads.
// All times use a simulated clock (real time + offset) so "Demo mode" can advance one round.
// Grades are always recalculated from the stored data by grading.ts; trends by trends.ts.
import { assess, gcsTotal, nextDueHours, sofaScore, type Assessment } from "./grading";
import {
  callProvider,
  callScript,
  evaluateHome,
  sendSms,
  southamptonCategory,
  southamptonLevel,
  woundFromAnswers,
  type CallLog,
  type HomeAnswers,
  type HomeFlag,
  type HomePatient,
  type HomeReading,
  type WoundCategory,
} from "./home";
import { hrScore, news2, rrScore, sbpScore, spo2Scale1, tempScore } from "./news2";
import { seedInto } from "./seed";
import { DEFAULT_SETTINGS, type Settings } from "./settings";
import { analyzeTrends } from "./trends";
import type {
  Acvpu,
  Alert,
  Context,
  Culture,
  CultureSite,
  Episode,
  Gcs,
  Grade,
  LabKey,
  LabResult,
  Observation,
  Patient,
  Role,
  VitalKey,
  WardId,
} from "./types";

export const H = 3600_000;
export const MIN = 60_000;

export interface User {
  id: string;
  name: string;
  role: Role;
}
export const USERS: User[] = [
  { id: "asha", name: "Nurse Asha Patil", role: "nurse" },
  { id: "joseph", name: "Nurse Joseph D'Souza", role: "nurse" },
  { id: "rao", name: "Dr Vikram Rao", role: "doctor" },
  { id: "admin", name: "Kavya Iyer (admin)", role: "admin" },
];
export const SYSTEM: User = { id: "system", name: "System", role: "admin" };

export interface AuditEntry {
  t: number;
  user: string;
  role: Role;
  action: string;
  patientId?: string;
  detail: string;
}

export interface Ward {
  id: WardId;
  name: string;
  silent: boolean;
  nursesPerShift: number;
}

interface BloodsState {
  flagAt: number;
  requestedAt: number | null;
  sentAt: number | null;
  resultsAt: number | null;
}

interface GradeState {
  grade: Grade;
  reachedAt: Partial<Record<Grade, number>>;
}

export interface Store {
  offset: number;
  settings: Settings;
  wards: Record<WardId, Ward>;
  patients: Map<string, Patient>;
  obs: Map<string, Observation[]>;
  labs: Map<string, LabResult[]>;
  cultures: Culture[];
  bloods: Map<string, BloodsState>;
  antibiotics: Map<string, number[]>;
  alerts: Alert[];
  episodes: Map<string, Episode>;
  historical: Episode[];
  gradeState: Map<string, GradeState>;
  home: Map<string, HomePatient>;
  calls: CallLog[];
  audit: AuditEntry[];
  live: Map<string, { t: number; values: Partial<Observation> }>;
  trainingSet: { photoId: string; homeId: string; grade: string; category: WoundCategory; t: number; postOpDay: number; by: string }[];
  seq: number;
}

const g = globalThis as unknown as { __sepsisV2?: Store };

export function store(): Store {
  if (!g.__sepsisV2) {
    g.__sepsisV2 = blank();
    seedInto(g.__sepsisV2);
  }
  return g.__sepsisV2;
}

function blank(): Store {
  return {
    offset: 0,
    settings: structuredClone(DEFAULT_SETTINGS),
    wards: {
      medical: { id: "medical", name: "Medical ward", silent: false, nursesPerShift: 3 },
      surgical: { id: "surgical", name: "Surgical ward", silent: false, nursesPerShift: 2 },
      icu: { id: "icu", name: "ICU", silent: false, nursesPerShift: 2 },
    },
    patients: new Map(),
    obs: new Map(),
    labs: new Map(),
    cultures: [],
    bloods: new Map(),
    antibiotics: new Map(),
    alerts: [],
    episodes: new Map(),
    historical: [],
    gradeState: new Map(),
    home: new Map(),
    calls: [],
    audit: [],
    live: new Map(),
    trainingSet: [],
    seq: 1,
  };
}

export function resetStore() {
  g.__sepsisV2 = blank();
  seedInto(g.__sepsisV2);
}

export const now = (s: Store = store()) => Date.now() + s.offset;
export const nid = (s: Store, p: string) => `${p}${s.seq++}`;

export function audit(s: Store, u: User, action: string, detail: string, patientId?: string) {
  s.audit.push({ t: now(s), user: u.name, role: u.role, action, detail, patientId });
  if (s.audit.length > 2000) s.audit.splice(0, s.audit.length - 2000);
}

// ============================================================================ derived state

const VFIELDS = ["hr", "rr", "sbp", "dbp", "spo2", "o2Lpm", "temp", "acvpu", "gcs", "irregular"] as const;
type Current = Partial<Pick<Observation, (typeof VFIELDS)[number]>> & { at: Partial<Record<(typeof VFIELDS)[number], number>> };

/** Latest value of each field (carried forward up to 24 h). Optionally ignores unconfirmed monitor values. */
export function currentVitals(list: Observation[], at: number, excludeUnconfirmed = false): Current {
  const out: Current = { at: {} };
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    if (o.t > at) continue;
    if (o.t < at - 24 * H) break;
    for (const k of VFIELDS) {
      if (out[k] !== undefined || o[k] === undefined) continue;
      if (excludeUnconfirmed && o.unconfirmed?.includes(k)) continue;
      (out as Record<string, unknown>)[k] = o[k];
      out.at[k] = o.t;
    }
  }
  return out;
}

const vitalsFor = (c: Current) => ({
  hr: c.hr,
  rr: c.rr,
  sbp: c.sbp,
  dbp: c.dbp,
  temp: c.temp,
  spo2: c.spo2,
  onOxygen: (c.o2Lpm ?? 0) > 0,
  acvpu: c.acvpu as Acvpu | undefined,
  gcs: c.gcs as Gcs | undefined,
  irregular: c.irregular,
});

/** NEWS2 at each observation, carrying forward fields from earlier observations. */
export function news2Series(list: Observation[], at: number) {
  const run: Partial<Observation> = {};
  const out: { t: number; news2: number; newsParts: Partial<Record<VitalKey, number>>; hr?: number; rr?: number; sbp?: number; spo2?: number; temp?: number; id: string; source: string; masked?: string; unconfirmed?: string[] }[] = [];
  for (const o of list) {
    if (o.t > at) break;
    for (const k of VFIELDS) if (o[k] !== undefined) (run as Record<string, unknown>)[k] = o[k];
    const n = news2({ ...vitalsFor(run as Current), consciousness: (run.acvpu as Acvpu) ?? "A" });
    const parts: Partial<Record<VitalKey, number>> = {};
    for (const p of n.parts) if (p.key === "hr" || p.key === "rr" || p.key === "sbp" || p.key === "spo2" || p.key === "temp") parts[p.key] = p.score;
    out.push({ t: o.t, news2: n.total, newsParts: parts, hr: o.hr, rr: o.rr, sbp: o.sbp, spo2: o.spo2, temp: o.temp, id: o.id, source: o.source, unconfirmed: o.unconfirmed as string[] | undefined });
  }
  return out;
}

function latestLabs(list: LabResult[], at: number) {
  const out: Partial<Record<LabKey, { v: number; t: number }>> = {};
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i];
    if (l.t > at) continue;
    for (const k of ["lactate", "glucose", "wbc", "platelets", "creatinine", "bilirubin", "pf", "crp", "pct"] as LabKey[]) {
      if (out[k] === undefined && l[k] != null) out[k] = { v: l[k] as number, t: l.t };
    }
  }
  return out;
}

/** SOFA baseline: earliest value this admission for each lab (if a later value exists), else assumed 0 (Sepsis-3). */
function sofaBaseline(p: Patient, labs: LabResult[], at: number) {
  if (p.sofaBaselineOverride) return { value: p.sofaBaselineOverride.value, how: `set by ${p.sofaBaselineOverride.by}: ${p.sofaBaselineOverride.reason}` };
  const L = labs.filter((l) => l.t <= at && l.t >= p.admittedAt);
  const first = (k: "platelets" | "bilirubin" | "creatinine" | "pf") => {
    const xs = L.filter((l) => l[k] != null);
    return xs.length >= 2 ? (xs[0][k] as number) : undefined;
  };
  const b = { platelets: first("platelets"), bilirubin: first("bilirubin"), creatinine: first("creatinine"), pf: first("pf") };
  if (Object.values(b).every((x) => x == null)) return { value: 0, how: "assumed 0 (no earlier value this admission)" };
  const s = sofaScore(b, {});
  return { value: s.total, how: "earliest values this admission" };
}

function urineFor(p: Patient, list: Observation[], at: number) {
  const u = list.filter((o) => o.urineMl != null && o.t <= at);
  if (!u.length) return undefined;
  const lastPos = [...u].reverse().find((o) => (o.urineMl ?? 0) > 0);
  const hoursSinceUrine = (at - (lastPos?.t ?? Math.max(p.admittedAt, u[0].t))) / H;
  let mlPerKgPerH: number | undefined;
  if (u[0].t <= at - 6 * H) {
    const ml = u.filter((o) => o.t > at - 6 * H).reduce((a, o) => a + (o.urineMl ?? 0), 0);
    mlPerKgPerH = ml / p.weightKg / 6;
  }
  return { hoursSinceUrine, mlPerKgPerH };
}

export function assessAt(s: Store, p: Patient, at: number, excludeUnconfirmed = false) {
  const list = s.obs.get(p.id) ?? [];
  const labs = s.labs.get(p.id) ?? [];
  const cur = currentVitals(list, at, excludeUnconfirmed);
  const series = news2Series(list, at);
  const ll = latestLabs(labs, at);
  const base = sofaBaseline(p, labs, at);
  const a = assess({
    vitals: vitalsFor(cur),
    urine: urineFor(p, list, at),
    context: p.context,
    labs: ll,
    creatinineSeries: labs.filter((l) => l.creatinine != null && l.t <= at).map((l) => ({ t: l.t, v: l.creatinine! })),
    sofaBaseline: base.value,
    news2History: series.slice(0, -1).map((x) => x.news2),
    now: at,
  });
  return { a, cur, series, ll, base };
}

const SUB: Record<VitalKey, (v: number) => number> = { hr: hrScore, rr: rrScore, sbp: sbpScore, spo2: spo2Scale1, temp: tempScore };

export function snapshot(id: string, at = now()) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return null;
  const list = s.obs.get(id) ?? [];
  const { a, cur, series, ll, base } = assessAt(s, p, at);
  const confirmedA = list.some((o) => o.unconfirmed?.length) ? assessAt(s, p, at, true).a : a;
  const lastRound = [...list].reverse().find((o) => o.t <= at) ?? null;
  const lastNews = series.at(-1)?.news2 ?? 0;
  const dueH = nextDueHours(lastNews, s.settings.lowBandRoundHours);
  const nextDueAt = lastRound ? lastRound.t + dueH * H : p.admittedAt;
  const trends = analyzeTrends({
    obs: series,
    labs: (s.labs.get(id) ?? []).filter((l) => l.t <= at),
    now: at,
    nextDueAt,
    admittedAt: p.admittedAt,
    surgeryAt: p.surgery?.at ?? null,
    context: p.context,
    overrides: p.baselineOverrides,
    settings: s.settings,
  });
  const lastManual = [...list].reverse().find((o) => o.source !== "monitor" && o.t <= at);
  const unconfirmed = list.filter((o) => o.unconfirmed?.length).map((o) => ({ obsId: o.id, t: o.t, params: o.unconfirmed!.map((k) => ({ key: k, value: o[k] as number })) }));
  return {
    patient: p,
    ward: s.wards[p.ward],
    assessment: a,
    confirmedGrade: confirmedA.grade,
    current: cur,
    obs: list.filter((o) => o.t <= at),
    series,
    trends,
    labs: ll,
    labHistory: s.labs.get(id) ?? [],
    sofaBaseline: base,
    lastRoundAt: lastRound?.t ?? null,
    lastManualAt: lastManual?.t ?? null,
    nextDueAt,
    overdue: at > nextDueAt,
    unconfirmed,
    live: s.live.get(id) ?? null,
    bloods: s.bloods.get(id) ?? null,
    cultures: s.cultures.filter((c) => c.patientId === id),
    antibiotic: antibioticStatus(s, p, a, at),
    alerts: s.alerts.filter((x) => x.patientId === id).sort((x, y) => y.createdAt - x.createdAt),
    gradeState: s.gradeState.get(id) ?? null,
    episode: s.episodes.get(id) ?? null,
    now: at,
  };
}
export type Snapshot = NonNullable<ReturnType<typeof snapshot>>;

/** NICE antibiotic countdown: 1 h at Sepsis/Septic shock, 3 h at Pre-sepsis, 6 h for lower risk with suspected infection. */
function antibioticStatus(s: Store, p: Patient, a: Assessment, at: number) {
  const gs = s.gradeState.get(p.id);
  const doses = s.antibiotics.get(p.id) ?? [];
  const firstDose = doses.length ? Math.min(...doses) : null;
  let hours: number | null = null;
  let from: number | null = null;
  const r = gs?.reachedAt ?? {};
  const g45 = [r[4], r[5]].filter((x): x is number => x != null);
  if (g45.length) {
    hours = 1;
    from = Math.min(...g45);
  } else if (r[3] != null) {
    hours = 3;
    from = r[3];
  } else if (p.context.infectionSuspected && a.grade >= 1) {
    hours = 6;
    from = r[1] ?? r[2] ?? at;
  }
  const bloodCultures = s.cultures.filter((c) => c.patientId === p.id && c.site === "blood").map((c) => c.collectedAt);
  const firstBlood = bloodCultures.length ? Math.min(...bloodCultures) : null;
  const cultureWarning = firstDose != null && (firstBlood == null || firstDose < firstBlood) ? "Antibiotics given before blood cultures were collected" : null;
  return { hours, from, dueAt: from != null && hours != null ? from + hours * H : null, firstDose, doses, cultureWarning };
}

// ============================================================================ side effects (alerts, episodes)

function episodeFor(s: Store, p: Patient): Episode {
  let e = s.episodes.get(p.id);
  if (!e) {
    e = {
      id: `E-${p.id}`,
      patientId: p.id,
      ward: p.ward,
      bed: p.bed,
      admittedAt: p.admittedAt,
      firstAbnormalAt: null,
      firstFlagAt: null,
      firstFlagGrade: null,
      doctorAckAt: null,
      bloodsRequestedAt: null,
      bloodsSentAt: null,
      resultsEnteredAt: null,
      culturesSent: {},
      firstAntibioticAt: null,
      antibioticDays: 0,
      icuTransferAt: null,
      dischargeAt: null,
      deathAt: null,
      readmit30d: null,
    };
    s.episodes.set(p.id, e);
  }
  return e;
}

/** Recalculate a patient's grade and record flags, alerts and episode time stamps. Alerts never use unconfirmed monitor values. */
export function reassess(id: string, at = now()) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return;
  const { a } = assessAt(s, p, at, true);
  const g0 = a.grade;
  const gs = s.gradeState.get(id) ?? { grade: 0 as Grade, reachedAt: {} };
  const e = episodeFor(s, p);
  for (let k = 1; k <= g0; k++) if (gs.reachedAt[k as Grade] == null) gs.reachedAt[k as Grade] = at;
  if (g0 >= 1 && e.firstAbnormalAt == null) e.firstAbnormalAt = at;
  if (g0 >= 2 && g0 > gs.grade) {
    const silent = s.wards[p.ward].silent;
    s.alerts.push({
      id: nid(s, "A"),
      patientId: id,
      ward: p.ward,
      grade: g0,
      fromGrade: gs.grade,
      createdAt: at,
      reasons: a.criteria.map((c) => c.text).slice(0, 4),
      silent,
      ackedAt: null,
      ackedBy: null,
      dismissedAt: null,
      dismissReason: null,
    });
    if (e.firstFlagAt == null) {
      e.firstFlagAt = at;
      e.firstFlagGrade = g0;
    }
  }
  if (g0 >= 3 && !s.bloods.has(id)) s.bloods.set(id, { flagAt: at, requestedAt: null, sentAt: null, resultsAt: null });
  gs.grade = g0;
  s.gradeState.set(id, gs);
}

/** Replay a patient's history so flags and time stamps carry their historical times (used by the seed). */
export function replay(id: string) {
  const s = store();
  const times = [...(s.obs.get(id) ?? []).map((o) => o.t), ...(s.labs.get(id) ?? []).map((l) => l.t)].sort((a, b) => a - b);
  for (const t of times) reassess(id, t);
}

// ============================================================================ writes

export function addObservation(id: string, o: Omit<Observation, "id" | "t" | "by"> & { t?: number }, u: User) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return null;
  const ob: Observation = { ...o, id: nid(s, "O"), t: o.t ?? now(s), by: u.name };
  const list = s.obs.get(id) ?? [];
  list.push(ob);
  list.sort((x, y) => x.t - y.t);
  s.obs.set(id, list);
  audit(s, u, "observation", describeObs(ob), id);
  reassess(id);
  return ob;
}

function describeObs(o: Observation) {
  const parts = [
    o.hr != null && `HR ${o.hr}`,
    o.rr != null && `RR ${o.rr}`,
    o.sbp != null && `BP ${o.sbp}/${o.dbp ?? "–"}`,
    o.spo2 != null && `SpO₂ ${o.spo2}${o.o2Lpm ? ` on ${o.o2Lpm} L/min` : " air"}`,
    o.temp != null && `T ${o.temp}`,
    o.acvpu && `ACVPU ${o.acvpu}`,
    o.gcs && `GCS E${o.gcs.e ?? "–"}V${o.gcs.v ?? "–"}M${o.gcs.m ?? "–"}`,
    o.urineMl != null && `urine ${o.urineMl} mL`,
  ].filter(Boolean);
  return `${o.source}: ${parts.join(", ")}`;
}

/** Monitor feed: one stored value per interval; a value that would raise a flag is stored at once, marked unconfirmed. */
export function ingestMonitor(deviceId: string, values: Partial<Observation> & { t?: number }) {
  const s = store();
  const p = [...s.patients.values()].find((x) => x.deviceId === deviceId);
  if (!p) return null;
  const t = values.t ?? now(s);
  const list = s.obs.get(p.id) ?? [];
  const prev = currentVitals(list, t, true);
  const unconfirmed: VitalKey[] = [];
  for (const k of ["hr", "rr", "sbp", "spo2", "temp"] as VitalKey[]) {
    const v = values[k];
    if (v == null) continue;
    const sub = SUB[k](v);
    const was = prev[k] != null ? SUB[k](prev[k] as number) : 0;
    if (sub >= 2 && sub > was) unconfirmed.push(k);
  }
  const lastStored = [...list].reverse().find((o) => o.source === "monitor");
  const due = !lastStored || t - lastStored.t >= s.settings.monitorStoreMinutes * MIN;
  const clean = Object.fromEntries(Object.entries(values).filter(([k, v]) => v != null && k !== "t")) as Partial<Observation>;
  s.live.set(p.id, { t, values: clean });
  if (!due && !unconfirmed.length) return { patientId: p.id, stored: false, unconfirmed: [] };
  const ob = addObservation(p.id, { ...clean, source: "monitor", t, unconfirmed: unconfirmed.length ? unconfirmed : undefined }, { id: deviceId, name: `Monitor ${deviceId}`, role: "nurse" });
  return { patientId: p.id, stored: true, obsId: ob?.id, unconfirmed };
}

export function confirmMonitor(id: string, obsId: string, accept: boolean, u: User) {
  const s = store();
  const o = (s.obs.get(id) ?? []).find((x) => x.id === obsId);
  if (!o || !o.unconfirmed) return false;
  if (accept) {
    o.confirmedBy = u.name;
    audit(s, u, "confirm monitor value", o.unconfirmed.map((k) => `${k} ${o[k]}`).join(", "), id);
  } else {
    audit(s, u, "reject monitor value", o.unconfirmed.map((k) => `${k} ${o[k]}`).join(", "), id);
    for (const k of o.unconfirmed) delete (o as unknown as Record<string, unknown>)[k];
  }
  o.unconfirmed = undefined;
  reassess(id);
  return true;
}

export function addLab(id: string, l: Omit<LabResult, "id" | "by" | "t"> & { t?: number }, u: User) {
  const s = store();
  if (!s.patients.has(id)) return null;
  const lab: LabResult = { ...l, id: nid(s, "L"), t: l.t ?? now(s), by: u.name };
  const list = s.labs.get(id) ?? [];
  list.push(lab);
  list.sort((a, b) => a.t - b.t);
  s.labs.set(id, list);
  audit(s, u, "lab result", Object.entries(l).filter(([k]) => k !== "t").map(([k, v]) => `${k} ${v}`).join(", "), id);
  const b = s.bloods.get(id);
  if (b && !b.resultsAt) bloodsAction(id, "results", u, lab.t);
  reassess(id);
  return lab;
}

export function updateContext(id: string, c: Partial<Context>, u: User) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return null;
  p.context = { ...p.context, ...c };
  audit(s, u, "context", Object.entries(c).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("+") : v}`).join(", "), id);
  reassess(id);
  return p;
}

export function setBaseline(id: string, key: VitalKey | "sofa", value: number | null, reason: string, u: User) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return null;
  if (key === "sofa") p.sofaBaselineOverride = value == null ? null : { value, reason, by: u.name };
  else if (value == null) delete p.baselineOverrides[key];
  else p.baselineOverrides[key] = { value, reason, by: u.name, at: now(s) };
  audit(s, u, "baseline", `${key} = ${value ?? "auto"} (${reason})`, id);
  reassess(id);
  return p;
}

export function bloodsAction(id: string, action: "requested" | "sent" | "results", u: User, at = now()) {
  const s = store();
  const b = s.bloods.get(id);
  const p = s.patients.get(id);
  if (!b || !p) return null;
  const e = episodeFor(s, p);
  if (action === "requested") b.requestedAt = b.requestedAt ?? at;
  if (action === "sent") {
    b.requestedAt = b.requestedAt ?? at;
    b.sentAt = b.sentAt ?? at;
  }
  if (action === "results") b.resultsAt = b.resultsAt ?? at;
  e.bloodsRequestedAt = b.requestedAt;
  e.bloodsSentAt = b.sentAt;
  e.resultsEnteredAt = b.resultsAt;
  audit(s, u, `bloods ${action}`, "", id);
  return b;
}

export function addCulture(id: string, c: { site: CultureSite; collectedAt?: number }, u: User) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return null;
  const cu: Culture = { id: nid(s, "C"), patientId: id, site: c.site, collectedAt: c.collectedAt ?? now(s), status: "pending", by: u.name };
  s.cultures.push(cu);
  const e = episodeFor(s, p);
  e.culturesSent[c.site] = Math.min(e.culturesSent[c.site] ?? Infinity, cu.collectedAt);
  audit(s, u, "culture collected", c.site, id);
  return cu;
}

export function updateCulture(cid: string, c: Partial<Pick<Culture, "status" | "organism" | "sensitivities">>, u: User) {
  const s = store();
  const cu = s.cultures.find((x) => x.id === cid);
  if (!cu) return null;
  Object.assign(cu, c);
  audit(s, u, "culture result", `${cu.site}: ${cu.status}${cu.organism ? ` ${cu.organism}` : ""}`, cu.patientId);
  reassess(cu.patientId); // a negative culture never lowers the grade: grading does not read cultures at all
  return cu;
}

export function giveAntibiotic(id: string, u: User, at = now()) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return null;
  const doses = s.antibiotics.get(id) ?? [];
  doses.push(at);
  s.antibiotics.set(id, doses);
  const e = episodeFor(s, p);
  e.firstAntibioticAt = e.firstAntibioticAt ?? at;
  e.antibioticDays = Math.max(1, Math.ceil((now(s) - e.firstAntibioticAt) / (24 * H)));
  audit(s, u, "antibiotic given", "", id);
  return doses;
}

export function patientEvent(id: string, ev: "icu-transfer" | "discharge" | "death", u: User) {
  const s = store();
  const p = s.patients.get(id);
  if (!p) return null;
  const e = episodeFor(s, p);
  const t = now(s);
  if (ev === "icu-transfer") e.icuTransferAt = e.icuTransferAt ?? t;
  if (ev === "discharge") e.dischargeAt = t;
  if (ev === "death") e.deathAt = t;
  audit(s, u, ev, "", id);
  return e;
}

export function ackAlert(aid: string, u: User) {
  const s = store();
  const a = s.alerts.find((x) => x.id === aid);
  if (!a || a.ackedAt || a.dismissedAt) return null;
  a.ackedAt = now(s);
  a.ackedBy = u.name;
  const p = s.patients.get(a.patientId);
  if (p) {
    const e = episodeFor(s, p);
    e.doctorAckAt = e.doctorAckAt ?? a.ackedAt;
  }
  audit(s, u, "acknowledge alert", `G${a.grade}`, a.patientId);
  return a;
}

export function dismissAlert(aid: string, reason: string, u: User) {
  const s = store();
  const a = s.alerts.find((x) => x.id === aid);
  if (!a || a.ackedAt || a.dismissedAt) return null;
  a.dismissedAt = now(s);
  a.dismissReason = reason || "no reason given";
  audit(s, u, "dismiss alert", `G${a.grade}: ${a.dismissReason}`, a.patientId);
  return a;
}

export function setSilent(ward: WardId, silent: boolean, u: User) {
  const s = store();
  s.wards[ward].silent = silent;
  audit(s, u, "silent mode", `${s.wards[ward].name}: ${silent ? "on" : "off"}`);
  return s.wards[ward];
}

export function updateSettings(patch: Partial<Settings>, u: User) {
  const s = store();
  s.settings = { ...s.settings, ...patch, cusumSigma: { ...s.settings.cusumSigma, ...(patch.cusumSigma ?? {}) } };
  audit(s, u, "settings", JSON.stringify(patch));
  return s.settings;
}

export function admit(
  d: Pick<Patient, "ward" | "bed" | "name" | "age" | "sex" | "weightKg" | "diagnosis" | "deviceId" | "surgery"> & { context?: Partial<Context> },
  u: User,
) {
  const s = store();
  if ([...s.patients.values()].some((p) => p.ward === d.ward && p.bed === d.bed)) return null;
  const p: Patient = { ...d, id: nid(s, "p"), admittedAt: now(s), context: { ...defaultContext(), ...d.context }, baselineOverrides: {}, sofaBaselineOverride: null };
  s.patients.set(p.id, p);
  s.obs.set(p.id, []);
  s.labs.set(p.id, []);
  audit(s, u, "admit", `${p.bed} ${p.name}`, p.id);
  return p;
}

export function defaultContext(): Context {
  return {
    infectionSuspected: false,
    skin: "normal",
    wound: "none",
    newArrhythmia: false,
    newO2Fio2_40: false,
    catheterised: false,
    vasopressor: "none",
    vasopressorDose: 0,
    respiratorySupport: false,
    betaBlocker: false,
    antipyreticAt: null,
    pregnant: false,
    usualSbp: null,
    baselineV: null,
    suspectedSources: [],
  };
}

/** Demo mode: advance simulated time by one round and record that round for every inpatient. */
export function advanceRound(u: User) {
  const s = store();
  s.offset += s.settings.demoRoundHours * H;
  const t = now(s);
  for (const p of s.patients.values()) {
    const list = s.obs.get(p.id) ?? [];
    const last = currentVitals(list, t);
    const step = p.demoScript?.[p.demoStep ?? 0];
    const base = { hr: last.hr, rr: last.rr, sbp: last.sbp, dbp: last.dbp, spo2: last.spo2, o2Lpm: last.o2Lpm, temp: last.temp, acvpu: last.acvpu };
    if (step) p.demoStep = (p.demoStep ?? 0) + 1;
    const clean = Object.fromEntries(Object.entries({ ...base, ...step }).filter(([, v]) => v !== undefined));
    addObservation(p.id, { ...clean, source: p.ward === "icu" ? "monitor" : "nurse", t }, p.ward === "icu" ? { id: "sim", name: "Monitor simulator", role: "nurse" } : { id: "demo", name: "Demo round", role: "nurse" });
  }
  for (const h of s.home.values()) evaluateHomePatient(h.id);
  audit(s, u, "demo advance", `+${s.settings.demoRoundHours} h`);
  return t;
}

// ============================================================================ home

const FLAG_RANK: Record<HomeFlag, number> = { none: 0, watch: 1, "visit-today": 2, "come-now": 3 };

export function evaluateHomePatient(hid: string, at = now()) {
  const s = store();
  const h = s.home.get(hid);
  if (!h) return null;
  const r = evaluateHome(h, at, s.settings);
  if ((r.flag === "visit-today" || r.flag === "come-now") && FLAG_RANK[r.flag] > FLAG_RANK[h.lastFlag]) placeCall(h, r.flag, at);
  h.lastFlag = r.flag;
  return r;
}

function placeCall(h: HomePatient, flag: "visit-today" | "come-now", at: number) {
  const s = store();
  const provider = callProvider();
  const script = callScript(flag, h.language, h.name.split(" ")[0], s.settings.hospitalName);
  const call: CallLog = { id: nid(s, "CALL"), homeId: h.id, t: at, flag, language: h.language, script, provider: provider.name, status: "ringing", confirmedAt: null, sms: null };
  s.calls.push(call);
  audit(s, SYSTEM, "automated call", `${h.name}: ${flag} (${h.language}) via ${provider.name}`);
  void provider.call(h.phone, script, h.language);
  void sendSms(h.phone, script).then((note) => (call.sms = note));
}

export function confirmCall(cid: string) {
  const s = store();
  const c = s.calls.find((x) => x.id === cid);
  if (!c || c.status === "confirmed") return null;
  c.status = "confirmed";
  c.confirmedAt = now(s);
  audit(s, SYSTEM, "call confirmed", `pressed 1 (${c.id})`);
  return c;
}

export const callbackNeeded = (c: CallLog, at = now()) => c.status === "ringing" && at - c.t >= store().settings.callbackMinutes * MIN;

export function addHomeReading(wristbandId: string, r: Omit<HomeReading, "t"> & { t?: number }) {
  const s = store();
  const h = [...s.home.values()].find((x) => x.wristbandId === wristbandId);
  if (!h) return null;
  h.readings.push({ ...r, t: r.t ?? now(s) });
  h.readings.sort((a, b) => a.t - b.t);
  evaluateHomePatient(h.id);
  return h;
}

export function addHomeAnswers(hid: string, a: Omit<HomeAnswers, "t">) {
  const s = store();
  const h = s.home.get(hid);
  if (!h) return null;
  h.answers.push({ ...a, t: now(s) });
  audit(s, { id: hid, name: h.name, role: "nurse" }, "home answers", JSON.stringify(a));
  evaluateHomePatient(hid);
  return h;
}

export function addHomePhoto(hid: string, dataUrl: string, consent: boolean) {
  const s = store();
  const h = s.home.get(hid);
  if (!h) return null;
  h.photos.push({ id: nid(s, "W"), t: now(s), dataUrl, consent, fromAnswers: woundFromAnswers(h.answers.at(-1)), review: null, redness: null });
  evaluateHomePatient(hid);
  return h;
}

export function reviewPhoto(photoId: string, r: { category?: WoundCategory; southampton?: string; rednessCm?: number }, u: User) {
  const s = store();
  for (const h of s.home.values()) {
    const ph = h.photos.find((x) => x.id === photoId);
    if (!ph) continue;
    const category = r.southampton ? southamptonCategory(r.southampton) : (r.category ?? ph.review?.category ?? "healing");
    ph.review = { category, southampton: r.southampton ?? ph.review?.southampton, by: u.name, at: now(s) };
    if (r.rednessCm != null) ph.redness = { cm: r.rednessCm, by: u.name };
    if (r.southampton && ph.consent) {
      s.trainingSet = s.trainingSet.filter((x) => x.photoId !== photoId);
      s.trainingSet.push({ photoId, homeId: h.id, grade: r.southampton, category, t: ph.t, postOpDay: Math.floor((ph.t - h.surgeryAt) / (24 * H)), by: u.name });
    }
    audit(s, u, "wound review", `${h.name}: ${r.southampton ? `Southampton ${r.southampton} → ` : ""}${category}`);
    evaluateHomePatient(h.id);
    return { photo: ph, worsening: worsening(h.photos, ph) };
  }
  return null;
}

export function worsening(photos: HomePatient["photos"], ph: HomePatient["photos"][number]) {
  const prev = photos.filter((x) => x.t < ph.t && x.review?.southampton).at(-1);
  return !!(prev && ph.review?.southampton && southamptonLevel(ph.review.southampton) > southamptonLevel(prev.review!.southampton!));
}

export function homeSnapshot(hid: string) {
  const s = store();
  const h = s.home.get(hid);
  if (!h) return null;
  const at = now(s);
  const r = evaluateHome(h, at, s.settings);
  const calls = s.calls.filter((c) => c.homeId === hid).sort((a, b) => b.t - a.t);
  return { patient: h, ...r, calls: calls.map((c) => ({ ...c, callbackNeeded: callbackNeeded(c, at) })), now: at, settings: s.settings };
}

export { gcsTotal };
