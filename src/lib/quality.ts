// Quality and outcomes (docs/sepsis_alert_v2.pdf, "From prototype to product", Prompt 14). Pure functions.
import type { Alert, Episode, WardId } from "./types";
import { median } from "./trends";

const MIN = 60_000;
const mins = (a: number | null, b: number | null) => (a != null && b != null ? Math.round((b - a) / MIN) : null);

export function firstCultureAt(e: Episode) {
  const ts = Object.values(e.culturesSent).filter((x): x is number => x != null);
  return ts.length ? Math.min(...ts) : null;
}

/** Process times in minutes from first flag. */
export function episodeTimes(e: Episode) {
  const cultures = firstCultureAt(e);
  const blood = e.culturesSent.blood ?? null;
  return {
    flagToReview: mins(e.firstFlagAt, e.doctorAckAt),
    flagToCultures: mins(e.firstFlagAt, cultures),
    flagToAntibiotic: mins(e.firstFlagAt, e.firstAntibioticAt),
    /** true = blood cultures before first antibiotic; false = after (warned); null = not applicable yet */
    culturesBeforeAntibiotics: e.firstAntibioticAt == null ? null : blood != null && blood <= e.firstAntibioticAt,
  };
}

export const monthKey = (t: number) => new Date(t).toISOString().slice(0, 7);

export interface QualityRow {
  ward: WardId;
  month: string;
  episodes: number;
  medianFlagToReview: number | null;
  medianFlagToCultures: number | null;
  medianFlagToAntibiotic: number | null;
  culturesBeforeAbxShare: number | null;
  culturesAfterAbx: number;
  icuTransfers: number;
  medianLosDays: number | null;
  readmissions: number;
}

export function summarise(episodes: Episode[]): QualityRow[] {
  const groups = new Map<string, Episode[]>();
  for (const e of episodes) {
    if (e.firstFlagAt == null) continue;
    const k = `${e.ward}|${monthKey(e.firstFlagAt)}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return [...groups.entries()]
    .map(([k, es]) => {
      const [ward, month] = k.split("|") as [WardId, string];
      const t = es.map(episodeTimes);
      const nn = (xs: (number | null)[]) => xs.filter((x): x is number => x != null);
      const abx = t.filter((x) => x.culturesBeforeAntibiotics != null);
      const los = nn(es.map((e) => (e.dischargeAt ?? e.deathAt) != null ? ((e.dischargeAt ?? e.deathAt)! - e.admittedAt) / 86400_000 : null));
      return {
        ward,
        month,
        episodes: es.length,
        medianFlagToReview: median(nn(t.map((x) => x.flagToReview))) ?? null,
        medianFlagToCultures: median(nn(t.map((x) => x.flagToCultures))) ?? null,
        medianFlagToAntibiotic: median(nn(t.map((x) => x.flagToAntibiotic))) ?? null,
        culturesBeforeAbxShare: abx.length ? abx.filter((x) => x.culturesBeforeAntibiotics).length / abx.length : null,
        culturesAfterAbx: abx.filter((x) => x.culturesBeforeAntibiotics === false).length,
        icuTransfers: es.filter((e) => e.icuTransferAt != null).length,
        medianLosDays: los.length ? Math.round(median(los)! * 10) / 10 : null,
        readmissions: es.filter((e) => e.readmit30d).length,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month) || a.ward.localeCompare(b.ward));
}

export function balancing(alerts: Alert[], episodes: Episode[], nurseShifts: number) {
  const shown = alerts.filter((a) => !a.silent);
  const dismissed = shown.filter((a) => a.dismissedAt != null);
  const reasons: Record<string, number> = {};
  for (const a of dismissed) reasons[a.dismissReason ?? "no reason"] = (reasons[a.dismissReason ?? "no reason"] ?? 0) + 1;
  const treated = episodes.filter((e) => e.firstAntibioticAt != null);
  return {
    alertsPerNursePerShift: nurseShifts ? shown.length / nurseShifts : 0,
    alerts: shown.length,
    silentFlags: alerts.length - shown.length,
    dismissedShare: shown.length ? dismissed.length / shown.length : 0,
    dismissReasons: reasons,
    antibioticDaysPerPatient: treated.length ? treated.reduce((s, e) => s + e.antibioticDays, 0) / treated.length : 0,
  };
}

const iso = (t: number | null | undefined) => (t == null ? "" : new Date(t).toISOString());
export function episodesCsv(es: Episode[]) {
  const head = [
    "episode_id", "ward", "bed", "admitted", "first_abnormal", "first_flag", "first_flag_grade", "doctor_ack", "bloods_requested", "bloods_sent",
    "results_entered", "culture_blood", "culture_urine", "culture_wound", "culture_sputum", "culture_drain", "culture_line", "first_antibiotic",
    "min_flag_to_review", "min_flag_to_cultures", "min_flag_to_antibiotic", "blood_cultures_before_antibiotics", "antibiotic_days", "icu_transfer",
    "discharge", "death", "readmit_30d",
  ];
  const rows = es.map((e) => {
    const t = episodeTimes(e);
    return [
      e.id, e.ward, e.bed, iso(e.admittedAt), iso(e.firstAbnormalAt), iso(e.firstFlagAt), e.firstFlagGrade ?? "", iso(e.doctorAckAt), iso(e.bloodsRequestedAt),
      iso(e.bloodsSentAt), iso(e.resultsEnteredAt), iso(e.culturesSent.blood), iso(e.culturesSent.urine), iso(e.culturesSent.wound), iso(e.culturesSent.sputum),
      iso(e.culturesSent.drain), iso(e.culturesSent.line), iso(e.firstAntibioticAt), t.flagToReview ?? "", t.flagToCultures ?? "", t.flagToAntibiotic ?? "",
      t.culturesBeforeAntibiotics == null ? "" : t.culturesBeforeAntibiotics ? "yes" : "no", e.antibioticDays, iso(e.icuTransferAt), iso(e.dischargeAt), iso(e.deathAt), e.readmit30d ?? "",
    ];
  });
  return [head, ...rows].map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n") + "\n";
}
