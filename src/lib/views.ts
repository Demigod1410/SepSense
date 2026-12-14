// Shapes store state into what each page needs. Silent-mode wards have their flags hidden here (still stored).
import { evaluateHome } from "./home";
import { balancing, episodeTimes, summarise } from "./quality";
import { callbackNeeded, H, now, reassess, snapshot, store, type Snapshot } from "./store";
import type { WardId } from "./types";

function bedSummary(sn: Snapshot) {
  const a = sn.assessment;
  const p = sn.patient;
  const silent = sn.ward.silent;
  const cultPos = sn.cultures.filter((c) => c.status === "positive");
  return {
    id: p.id,
    bed: p.bed,
    ward: p.ward,
    name: p.name,
    age: p.age,
    sex: p.sex,
    diagnosis: p.diagnosis,
    postOpDay: p.surgery ? Math.floor((sn.now - p.surgery.at) / (24 * H)) : null,
    silent,
    grade: silent ? null : a.grade,
    label: silent ? null : a.label,
    confirmedGrade: silent ? null : sn.confirmedGrade,
    news2: a.news2.total,
    redParameter: a.news2.redParameter,
    urgentReview: silent ? null : a.urgentReview,
    criteria: silent ? [] : a.criteria.slice(0, 4),
    action: silent ? null : a.action,
    vitals: { hr: sn.current.hr, rr: sn.current.rr, sbp: sn.current.sbp, dbp: sn.current.dbp, spo2: sn.current.spo2, o2Lpm: sn.current.o2Lpm, temp: sn.current.temp, acvpu: sn.current.acvpu },
    masked: { hr: sn.trends.vitals.hr.masked, temp: sn.trends.vitals.temp.masked },
    flags: silent ? [] : sn.trends.flags,
    fastest: sn.trends.fastest,
    labs: sn.labs,
    lastRoundAt: sn.lastRoundAt,
    nextDueAt: sn.nextDueAt,
    overdue: sn.overdue,
    unconfirmed: sn.unconfirmed,
    live: sn.live,
    deviceId: p.deviceId,
    bloods: silent ? null : sn.bloods && a.grade >= 3 ? sn.bloods : null,
    suspectedSources: p.context.suspectedSources,
    infectionSuspected: p.context.infectionSuspected,
    cultures: sn.cultures,
    culturePositive: silent ? [] : cultPos.map((c) => ({ site: c.site, organism: c.organism, sensitivities: c.sensitivities })),
    antibiotic: silent ? null : sn.antibiotic,
    openAlert: silent ? null : (sn.alerts.find((x) => !x.ackedAt && !x.dismissedAt && !x.silent) ?? null),
  };
}
export type BedSummary = ReturnType<typeof bedSummary>;

export function wardView() {
  const s = store();
  const at = now(s);
  for (const id of s.patients.keys()) reassess(id, at);
  const beds = [...s.patients.keys()].map((id) => bedSummary(snapshot(id, at)!));
  const home = [...s.home.values()].map((h) => {
    const r = evaluateHome(h, at, s.settings);
    const calls = s.calls.filter((c) => c.homeId === h.id).sort((a, b) => b.t - a.t);
    return { id: h.id, name: h.name, procedure: h.procedure, flag: r.flag, reasons: r.reasons, callback: calls.find((c) => callbackNeeded(c, at)) ?? null, lastCall: calls[0] ?? null };
  });
  return {
    now: at,
    simulatedOffsetH: Math.round((s.offset / H) * 10) / 10,
    demoRoundHours: s.settings.demoRoundHours,
    wards: Object.values(s.wards),
    beds,
    homeUrgent: home.filter((h) => h.flag === "come-now" || h.callback),
    homeVisit: home.filter((h) => h.flag === "visit-today"),
  };
}

export function patientView(id: string) {
  const s = store();
  const at = now(s);
  reassess(id, at);
  const sn = snapshot(id, at);
  if (!sn) return null;
  return { ...sn, summary: bedSummary(sn), settings: s.settings };
}

export function alertsView() {
  const s = store();
  const at = now(s);
  for (const id of s.patients.keys()) reassess(id, at);
  const alerts = s.alerts
    .filter((a) => !a.silent && s.patients.has(a.patientId))
    .map((a) => {
      const p = s.patients.get(a.patientId)!;
      return { ...a, bed: p.bed, name: p.name, wardName: s.wards[p.ward].name };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
  return { now: at, alerts, silentCount: s.alerts.filter((a) => a.silent).length };
}

export function qualityView(ward?: WardId | "all") {
  const s = store();
  const at = now(s);
  for (const id of s.patients.keys()) reassess(id, at);
  const all = [...s.historical, ...s.episodes.values()].filter((e) => e.firstFlagAt != null);
  const episodes = ward && ward !== "all" ? all.filter((e) => e.ward === ward) : all;
  const alerts = s.alerts.filter((a) => !ward || ward === "all" || a.ward === ward);
  // Nurse shifts covered by the data: 3 shifts a day × nurses per shift, over the span of the alerts.
  const span = alerts.length ? Math.max(1, (at - Math.min(...alerts.map((a) => a.createdAt))) / (24 * H)) : 1;
  const nurses = ward && ward !== "all" ? s.wards[ward].nursesPerShift : Object.values(s.wards).reduce((x, w) => x + w.nursesPerShift, 0);
  return {
    now: at,
    wards: Object.values(s.wards),
    rows: summarise(episodes),
    balancing: balancing(alerts, episodes, Math.round(span * 3 * nurses)),
    episodes: episodes
      .map((e) => ({ ...e, times: episodeTimes(e), name: s.patients.get(e.patientId)?.name ?? "Fictional past patient" }))
      .sort((a, b) => (b.firstFlagAt ?? 0) - (a.firstFlagAt ?? 0)),
  };
}
