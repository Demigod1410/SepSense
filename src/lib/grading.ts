// SepSense grading engine. Follows the "Patient grades" table of docs/sepsis_alert_v2.pdf exactly.
// Every threshold is from NEWS2 (RCP 2017), NICE NG253, SIRS (Bone 1992), qSOFA, Sepsis-3, KDIGO or
// the shock index (Berger 2013). Pure functions: no clock, no store.
import { news2, type News2Result } from "./news2";
import type { Acvpu, Context, Gcs, Grade, Vasopressor } from "./types";

export interface Criterion {
  text: string; // plain English, e.g. "HR 118 – NICE moderate-to-high risk"
  source: string; // id in sources.ts
  kind: "news2" | "nice-moderate" | "nice-high" | "sirs" | "qsofa" | "shock-index" | "lab" | "sofa" | "kdigo" | "trend" | "other";
}

export interface GradeInput {
  vitals: {
    rr?: number;
    hr?: number;
    sbp?: number;
    dbp?: number;
    temp?: number;
    spo2?: number;
    onOxygen?: boolean;
    acvpu?: Acvpu;
    gcs?: Gcs;
    irregular?: boolean;
  };
  urine?: { mlPerKgPerH?: number; hoursSinceUrine?: number };
  context?: Partial<Context>;
  /** Latest value and time of each lab. */
  labs?: Partial<Record<"lactate" | "wbc" | "platelets" | "creatinine" | "bilirubin" | "pf", { v: number; t: number }>>;
  /** All creatinine values this admission (for KDIGO). */
  creatinineSeries?: { t: number; v: number }[];
  /** SOFA baseline (earliest value this admission, or 0 if unknown, as Sepsis-3 recommends). */
  sofaBaseline?: number;
  /** NEWS2 totals of previous observations, oldest first. */
  news2History?: number[];
  now?: number;
}

export interface SofaOrgan {
  organ: string;
  value: string;
  score: number;
  estimated?: boolean;
}

export interface Assessment {
  grade: Grade;
  label: string;
  confirmed: boolean; // Grade 4 confirmed by Sepsis-3
  news2: News2Result;
  sirs: { count: number; signs: string[] };
  qsofa: { count: number; items: string[] };
  shockIndex: number | null;
  niceModerate: Criterion[];
  niceHigh: Criterion[];
  sofa: { total: number; baseline: number; rise: number; organs: SofaOrgan[] } | null;
  aki: string | null;
  septicShock: boolean;
  criteria: Criterion[];
  urgentReview: string | null;
  action: { title: string; detail: string };
  nextDueHours: number;
  gcsTotal: number | null;
  newConfusion: boolean;
}

export const GRADE_LABEL: Record<Grade, string> = {
  0: "Stable",
  1: "Watch",
  2: "SIRS",
  3: "Pre-sepsis",
  4: "Sepsis (likely)",
  5: "Septic shock",
};

export const ACTIONS: Record<Grade, { title: string; detail: string }> = {
  0: { title: "Routine observations", detail: "NEWS2 0: observations at least every 12 h." },
  1: { title: "Recheck observations within 4–6 h", detail: "Sooner if rising; look for a source of infection." },
  2: { title: "Doctor to decide whether infection is suspected", detail: "Tick yes or no on the patient page." },
  3: {
    title: "Send sepsis bloods now",
    detail:
      "And cultures now: at least 2 sets of blood cultures plus cultures from the suspected source, before antibiotics. Doctor review within 1 h; antibiotics within 3 h if still suspected; recheck NEWS2 hourly.",
  },
  4: {
    title: "Send bloods and cultures, then start sepsis care now",
    detail: "Urgent senior review, antibiotics within 1 h, IV fluid bolus unless contraindicated, NEWS2 every 30 min.",
  },
  5: { title: "Critical care team now", detail: "Track capillary refill time and mottling during resuscitation." },
};

/** NEWS2 observation frequency (RCP 2017 / NICE). 1–4 uses 4 h (design choice within 4–6 h). */
export function nextDueHours(news2Total: number, lowBandHours = 4) {
  if (news2Total >= 7) return 0.5;
  if (news2Total >= 5) return 1;
  if (news2Total >= 1) return lowBandHours;
  return 12;
}

export function gcsTotal(g?: Gcs | null): number | null {
  if (!g || g.notTestable || g.e == null || g.m == null || typeof g.v !== "number") return null;
  return g.e + g.v + g.m;
}

export const map = (sbp?: number, dbp?: number) => (sbp != null && dbp != null ? (sbp + 2 * dbp) / 3 : undefined);

const r0 = (n: number) => Math.round(n);

export function sofaScore(
  inp: { pf?: number; platelets?: number; bilirubin?: number; creatinine?: number; map?: number; gcs?: number | null; acvpu?: Acvpu },
  ctx: { vasopressor?: Vasopressor; vasopressorDose?: number; respiratorySupport?: boolean },
): { total: number; organs: SofaOrgan[] } {
  const organs: SofaOrgan[] = [];
  if (inp.pf != null) {
    const p = inp.pf;
    const s = p < 100 && ctx.respiratorySupport ? 4 : p < 200 && ctx.respiratorySupport ? 3 : p < 300 ? 2 : p < 400 ? 1 : 0;
    organs.push({ organ: "Respiration (PaO₂/FiO₂)", value: `${r0(p)}`, score: s });
  }
  if (inp.platelets != null) {
    const p = inp.platelets;
    organs.push({ organ: "Coagulation (platelets)", value: `${p} ×10³/µL`, score: p < 20 ? 4 : p < 50 ? 3 : p < 100 ? 2 : p < 150 ? 1 : 0 });
  }
  if (inp.bilirubin != null) {
    const b = inp.bilirubin;
    organs.push({ organ: "Liver (bilirubin)", value: `${b} mg/dL`, score: b >= 12 ? 4 : b >= 6 ? 3 : b >= 2 ? 2 : b >= 1.2 ? 1 : 0 });
  }
  {
    const vp = ctx.vasopressor ?? "none";
    const d = ctx.vasopressorDose ?? 0;
    let s = 0;
    let value = inp.map != null ? `MAP ${r0(inp.map)}` : "MAP not available";
    if (vp === "noradrenaline" || vp === "adrenaline") s = d > 0.1 ? 4 : 3;
    else if (vp === "dopamine") s = d > 15 ? 4 : d > 5 ? 3 : 2;
    else if (vp === "dobutamine") s = 2;
    else if (inp.map != null && inp.map < 70) s = 1;
    if (vp !== "none") value = `${vp}${d ? ` ${d} µg/kg/min` : ""}`;
    organs.push({ organ: "Cardiovascular", value, score: s });
  }
  if (inp.gcs != null) {
    const g = inp.gcs;
    organs.push({ organ: "CNS (GCS)", value: `GCS ${g}`, score: g < 6 ? 4 : g <= 9 ? 3 : g <= 12 ? 2 : g <= 14 ? 1 : 0 });
  } else if (inp.acvpu) {
    const est = { A: 0, C: 1, V: 2, P: 3, U: 4 }[inp.acvpu];
    organs.push({ organ: "CNS (from ACVPU)", value: inp.acvpu, score: est, estimated: inp.acvpu !== "A" });
  }
  if (inp.creatinine != null) {
    const c = inp.creatinine;
    organs.push({ organ: "Renal (creatinine)", value: `${c} mg/dL`, score: c >= 5 ? 4 : c >= 3.5 ? 3 : c >= 2 ? 2 : c >= 1.2 ? 1 : 0 });
  }
  return { total: organs.reduce((s, o) => s + o.score, 0), organs };
}

/** KDIGO AKI by creatinine: rise ≥0.3 mg/dL within 48 h, or ≥1.5× baseline (lowest value in prior 7 days). */
export function kdigoAki(series: { t: number; v: number }[] | undefined, mlPerKgPerH?: number): string | null {
  if (mlPerKgPerH != null && mlPerKgPerH < 0.5) return `Urine ${mlPerKgPerH.toFixed(2)} mL/kg/h over 6 h (<0.5)`;
  if (!series || series.length < 2) return null;
  const s = [...series].sort((a, b) => a.t - b.t);
  const last = s.at(-1)!;
  const prior = s.slice(0, -1);
  const in48 = prior.filter((x) => x.t >= last.t - 48 * 3600_000);
  if (in48.length) {
    const lo = Math.min(...in48.map((x) => x.v));
    if (last.v - lo >= 0.3 - 1e-9) return `Creatinine ${lo} → ${last.v} mg/dL in 48 h (rise ≥0.3)`;
  }
  const in7d = prior.filter((x) => x.t >= last.t - 7 * 24 * 3600_000);
  if (in7d.length) {
    const base = Math.min(...in7d.map((x) => x.v));
    if (base > 0 && last.v >= 1.5 * base) return `Creatinine ${last.v} mg/dL ≥1.5× baseline ${base}`;
  }
  return null;
}

export function assess(inp: GradeInput): Assessment {
  const v = inp.vitals;
  const c = inp.context ?? {};
  const infection = !!c.infectionSuspected;
  const criteria: Criterion[] = [];
  const add = (x: Criterion) => criteria.push(x);

  // ---- Consciousness: Fast GCS feeds ACVPU (V4 or lower and not the patient's baseline = new confusion).
  const gTot = gcsTotal(v.gcs);
  const vScore = v.gcs && typeof v.gcs.v === "number" && !v.gcs.notTestable ? v.gcs.v : null;
  const atBaseline = vScore != null && c.baselineV != null && vScore >= c.baselineV;
  const gcsNewConfusion = vScore != null && vScore <= 4 && !atBaseline;
  let acvpu: Acvpu = v.acvpu ?? "A";
  if (acvpu === "A" && gcsNewConfusion) acvpu = "C";
  const newConfusion = acvpu !== "A";
  const gcsAltered =
    gTot != null && gTot < 15 && !(atBaseline && v.gcs!.e === 4 && v.gcs!.m === 6);

  // ---- NEWS2 (scale 1)
  const n = news2({ rr: v.rr, spo2: v.spo2, onOxygen: v.onOxygen, temp: v.temp, sbp: v.sbp, hr: v.hr, consciousness: acvpu });
  if (n.total > 0) add({ text: `NEWS2 ${n.total}`, source: "news2", kind: "news2" });
  for (const p of n.parts) if (p.score === 3) add({ text: `${p.label} ${p.value} scores 3 (red parameter)`, source: "news2", kind: "news2" });
  const hist = inp.news2History ?? [];
  const prevNews2 = hist.at(-1);
  const news2Rising = prevNews2 != null && n.total > prevNews2;
  if (news2Rising) add({ text: `NEWS2 rising since last observation (${prevNews2} → ${n.total})`, source: "nice", kind: "news2" });
  const last3 = [...hist.slice(-3), n.total];
  const rising3 = last3.length >= 4 && last3.every((x, i) => i === 0 || x > last3[i - 1]);
  if (rising3) add({ text: `NEWS2 rising over 3 consecutive rounds (${last3.join(" → ")})`, source: "finnishNews", kind: "trend" });

  // ---- SIRS (vitals, plus WBC when a CBC within 24 h exists)
  const sirsSigns: string[] = [];
  if (v.temp != null && (v.temp > 38 || v.temp < 36)) sirsSigns.push(`Temperature ${v.temp} °C`);
  if (v.hr != null && v.hr > 90) sirsSigns.push(`HR ${r0(v.hr)} >90`);
  if (v.rr != null && v.rr > 20) sirsSigns.push(`RR ${r0(v.rr)} >20`);
  const wbc = inp.labs?.wbc;
  const now = inp.now ?? wbc?.t ?? 0;
  if (wbc && now - wbc.t <= 24 * 3600_000 && (wbc.v > 12 || wbc.v < 4)) sirsSigns.push(`WBC ${wbc.v} ×10³/µL`);
  if (sirsSigns.length >= 2) add({ text: `SIRS ${sirsSigns.length} signs: ${sirsSigns.join(", ")}`, source: "sirs", kind: "sirs" });

  // ---- qSOFA (supporting flag only, never alone)
  const qItems: string[] = [];
  if (v.rr != null && v.rr >= 22) qItems.push(`RR ${r0(v.rr)} ≥22`);
  if (v.sbp != null && v.sbp <= 100) qItems.push(`SBP ${r0(v.sbp)} ≤100`);
  if (newConfusion || gcsAltered) qItems.push(gcsAltered && gTot != null ? `Altered mentation (GCS ${gTot})` : "Altered mentation");
  if (qItems.length) add({ text: `qSOFA ${qItems.length}: ${qItems.join(", ")}`, source: "qsofa", kind: "qsofa" });

  // ---- Shock index (Berger 2013)
  const si = v.hr != null && v.sbp ? v.hr / v.sbp : null;
  if (si != null && si >= 0.7) add({ text: `Shock index ${si.toFixed(2)} ${si >= 1 ? "≥1.0" : "≥0.7"}`, source: "berger", kind: "shock-index" });

  // ---- NICE NG253 moderate-to-high and high risk
  const mod: Criterion[] = [];
  const high: Criterion[] = [];
  const M = (t: string, src = "nice") => mod.push({ text: `${t} – NICE moderate-to-high risk`, source: src, kind: "nice-moderate" });
  const Hh = (t: string, src = "nice") => high.push({ text: `${t} – NICE high risk`, source: src, kind: "nice-high" });
  if (v.rr != null) {
    if (v.rr >= 25) Hh(`RR ${r0(v.rr)}`);
    else if (v.rr >= 21) M(`RR ${r0(v.rr)}`);
  }
  if (v.hr != null) {
    if (v.hr > 130) Hh(`HR ${r0(v.hr)}`);
    else if (v.hr >= 91) M(`HR ${r0(v.hr)}`);
  }
  if (c.newArrhythmia || v.irregular) M("New arrhythmia");
  if (v.sbp != null) {
    if (v.sbp <= 90) Hh(`SBP ${r0(v.sbp)}`);
    else if (c.usualSbp != null && c.usualSbp - v.sbp > 40) Hh(`SBP ${r0(v.sbp)}, more than 40 below usual ${c.usualSbp}`);
    else if (v.sbp <= 100) M(`SBP ${r0(v.sbp)}`);
  }
  if (v.temp != null && v.temp < 36) Hh(`Temperature ${v.temp} °C (<36)`);
  if (newConfusion) Hh(gcsNewConfusion ? `New confusion (GCS V${vScore})` : "New altered mental state");
  if (c.newO2Fio2_40) Hh("New oxygen need (FiO₂ ≥40%) to keep SpO₂ >92%");
  const u = inp.urine;
  if (u?.hoursSinceUrine != null) {
    if (u.hoursSinceUrine >= 18) Hh(`No urine for ${r0(u.hoursSinceUrine)} h`);
    else if (u.hoursSinceUrine >= 12) M(`No urine for ${r0(u.hoursSinceUrine)} h`);
  }
  if (c.catheterised && u?.mlPerKgPerH != null) {
    if (u.mlPerKgPerH < 0.5) Hh(`Urine ${u.mlPerKgPerH.toFixed(2)} mL/kg/h (catheterised)`);
    else if (u.mlPerKgPerH <= 1) M(`Urine ${u.mlPerKgPerH.toFixed(2)} mL/kg/h (catheterised)`);
  }
  if (c.skin === "mottled") Hh("Mottled or ashen skin, or cyanosis", "nice");
  if (c.skin === "nonblanching") Hh("Non-blanching rash");
  if (c.wound === "possible") M("Wound redness, swelling, pain or warmth");
  if (c.wound === "likely") M("Wound pus, discharge or breakdown (CDC superficial SSI)", "cdcSsi");
  criteria.push(...high, ...mod);

  // ---- Labs: hypoperfusion and AKI
  const lactate = inp.labs?.lactate;
  const lactateHigh = lactate != null && lactate.v > 2;
  if (lactateHigh) add({ text: `Lactate ${lactate.v} mmol/L >2 – NICE hypoperfusion`, source: "nice", kind: "lab" });
  const aki = kdigoAki(inp.creatinineSeries, c.catheterised ? u?.mlPerKgPerH : undefined);
  if (aki) add({ text: `${aki} – KDIGO acute kidney injury`, source: "kdigo", kind: "kdigo" });

  // ---- SOFA when lab results exist
  const L = inp.labs ?? {};
  const hasSofaLab = L.platelets || L.bilirubin || L.creatinine || L.pf;
  let sofa: Assessment["sofa"] = null;
  if (hasSofaLab) {
    const s = sofaScore(
      { pf: L.pf?.v, platelets: L.platelets?.v, bilirubin: L.bilirubin?.v, creatinine: L.creatinine?.v, map: map(v.sbp, v.dbp), gcs: gTot, acvpu },
      c,
    );
    const baseline = inp.sofaBaseline ?? 0;
    sofa = { ...s, baseline, rise: s.total - baseline };
    if (sofa.rise >= 2) add({ text: `SOFA ${s.total}, rise ${sofa.rise} from baseline ${baseline}`, source: "sepsis3", kind: "sofa" });
  }

  // ---- Grade rules (highest that applies)
  const redParam = n.redParameter;
  const vasopressor = c.vasopressor && c.vasopressor !== "none" && c.vasopressor !== "dobutamine";
  const septicShock = !!vasopressor && lactateHigh;
  const confirmed = infection && !!sofa && sofa.rise >= 2;
  const g4likely = infection && (n.total >= 7 || high.length > 0 || qItems.length >= 2 || lactateHigh || !!aki);
  const g3 = infection && (sirsSigns.length >= 2 || (n.total >= 5 && n.total <= 6) || redParam || mod.length > 0);
  const g2 = sirsSigns.length >= 2;
  const g1 = n.total >= 1 || mod.length > 0 || high.length > 0 || qItems.length === 1 || (si != null && si >= 0.7) || news2Rising || rising3;

  let grade: Grade = 0;
  if (septicShock) grade = 5;
  else if (confirmed || g4likely) grade = 4;
  else if (g3) grade = 3;
  else if (g2) grade = 2;
  else if (g1) grade = 1;

  if (septicShock) add({ text: `Vasopressor (${c.vasopressor}) for MAP ≥65 and lactate ${lactate!.v} >2 – Sepsis-3 septic shock`, source: "sepsis3", kind: "sofa" });

  // ---- Urgent review (RCP NEWS2 clinical response), shown at any grade
  let urgentReview: string | null = null;
  if (n.total >= 7) urgentReview = "Emergency assessment: NEWS2 7 or more";
  else if (n.total >= 5) urgentReview = "Urgent clinician review: NEWS2 5–6";
  else if (redParam) urgentReview = "Urgent clinician review: single NEWS2 red parameter";

  let label = GRADE_LABEL[grade];
  if (grade === 4 && confirmed) label = "Sepsis (confirmed, Sepsis-3)";

  return {
    grade,
    label,
    confirmed: grade === 4 && confirmed,
    news2: n,
    sirs: { count: sirsSigns.length, signs: sirsSigns },
    qsofa: { count: qItems.length, items: qItems },
    shockIndex: si,
    niceModerate: mod,
    niceHigh: high,
    sofa,
    aki,
    septicShock,
    criteria,
    urgentReview,
    action: grade === 4 && confirmed ? { ...ACTIONS[4], detail: `${ACTIONS[4].detail} Label: confirmed (Sepsis-3).` } : ACTIONS[grade],
    nextDueHours: nextDueHours(n.total),
    gcsTotal: gTot,
    newConfusion,
  };
}
