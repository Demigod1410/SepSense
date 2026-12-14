// Shared types for SepSense (docs/sepsis_alert_v2.pdf).

export type Grade = 0 | 1 | 2 | 3 | 4 | 5;
export type Acvpu = "A" | "C" | "V" | "P" | "U"; // C = new confusion
export type Skin = "normal" | "mottled" | "nonblanching";
export type WoundStatus = "none" | "healing" | "possible" | "likely";
export type Vasopressor = "none" | "dopamine" | "dobutamine" | "noradrenaline" | "adrenaline";
export type Role = "nurse" | "doctor" | "admin";

/** Glasgow Coma Scale; V may be "T" (intubated) or null when not testable. */
export interface Gcs {
  e: number | null;
  v: number | "T" | null;
  m: number | null;
  notTestable?: string; // reason, e.g. "intubated", "deaf", "aphasic", "language"
  source?: "fast-gcs" | "nurse";
}

/** One set of observations: a nurse round, a monitor sample or a bedside device post. */
export interface Observation {
  id: string;
  t: number; // epoch ms (simulated clock)
  source: "nurse" | "monitor" | "device";
  by: string;
  hr?: number;
  rr?: number;
  sbp?: number;
  dbp?: number;
  spo2?: number;
  o2Lpm?: number; // 0 or undefined = air
  temp?: number;
  acvpu?: Acvpu;
  gcs?: Gcs;
  urineMl?: number; // since previous observation
  irregular?: boolean; // new irregular rhythm
  /** Monitor parameters that would raise a flag and await nurse confirmation. */
  unconfirmed?: (keyof Observation)[];
  confirmedBy?: string;
  syncedLate?: boolean;
}

export interface LabResult {
  id: string;
  t: number;
  lactate?: number; // mmol/L
  glucose?: number; // mmol/L
  wbc?: number; // ×10³/µL
  platelets?: number; // ×10³/µL
  creatinine?: number; // mg/dL
  bilirubin?: number; // mg/dL
  pf?: number; // PaO₂/FiO₂ mmHg
  crp?: number; // mg/L (shown, not graded)
  pct?: number; // ng/mL (shown, not graded)
  by: string;
}
export type LabKey = Exclude<keyof LabResult, "id" | "t" | "by">;

export type CultureSite = "blood" | "urine" | "wound" | "sputum" | "drain" | "line";
export interface Culture {
  id: string;
  patientId: string;
  site: CultureSite;
  collectedAt: number;
  status: "pending" | "positive" | "negative";
  organism?: string;
  sensitivities?: string;
  by: string;
}

export interface Context {
  infectionSuspected: boolean;
  skin: Skin;
  wound: WoundStatus;
  newArrhythmia: boolean;
  newO2Fio2_40: boolean; // NICE: new oxygen need (FiO₂ ≥40%) to keep SpO₂ >92%
  catheterised: boolean;
  vasopressor: Vasopressor;
  vasopressorDose: number; // µg/kg/min
  respiratorySupport: boolean;
  betaBlocker: boolean;
  antipyreticAt: number | null;
  pregnant: boolean;
  usualSbp: number | null; // person's normal BP (NICE "more than 40 below normal")
  baselineV: number | null; // known baseline verbal score (e.g. dementia V4)
  suspectedSources: CultureSite[];
}

export type WardId = "medical" | "surgical" | "icu";

export interface Patient {
  id: string;
  ward: WardId;
  bed: string;
  name: string; // fictional
  age: number;
  sex: "M" | "F";
  weightKg: number;
  diagnosis: string;
  admittedAt: number;
  surgery: { procedure: string; at: number } | null;
  deviceId: string | null; // monitor / bedside unit linked to this bed
  context: Context;
  baselineOverrides: Partial<Record<VitalKey, { value: number; reason: string; by: string; at: number }>>;
  sofaBaselineOverride: { value: number; reason: string; by: string } | null;
  demoScript?: Partial<Observation>[];
  demoStep?: number;
}

export type VitalKey = "hr" | "rr" | "sbp" | "spo2" | "temp";

/** Time stamps for one sepsis episode (Prompt 14). */
export interface Episode {
  id: string;
  patientId: string;
  ward: WardId;
  bed: string;
  admittedAt: number;
  firstAbnormalAt: number | null;
  firstFlagAt: number | null;
  firstFlagGrade: Grade | null;
  doctorAckAt: number | null;
  bloodsRequestedAt: number | null;
  bloodsSentAt: number | null;
  resultsEnteredAt: number | null;
  culturesSent: Partial<Record<CultureSite, number>>;
  firstAntibioticAt: number | null;
  antibioticDays: number;
  icuTransferAt: number | null;
  dischargeAt: number | null;
  deathAt: number | null;
  readmit30d: "ssi" | "sepsis" | null;
  historical?: boolean;
}

export interface Alert {
  id: string;
  patientId: string;
  ward: WardId;
  grade: Grade;
  fromGrade: Grade;
  createdAt: number;
  reasons: string[];
  silent: boolean;
  ackedAt: number | null;
  ackedBy: string | null;
  dismissedAt: number | null;
  dismissReason: string | null;
}
