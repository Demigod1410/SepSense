// Store-level tests: seeded demo cases, cultures, monitor confirmation (Prompt 13), quality (Prompt 14), home calls.
import { beforeEach, describe, expect, it } from "vitest";
import { episodeTimes } from "../quality";
import {
  addObservation, advanceRound, confirmMonitor, homeSnapshot, H, ingestMonitor, MIN, now, resetStore, setSilent, snapshot, store, updateCulture, USERS,
} from "../store";
import type { Episode } from "../types";

const nurse = USERS[0];
beforeEach(() => resetStore());

describe("seeded demo ward matches Prompt 2 cases", () => {
  it.each([
    ["m1", 0], ["m2", 1], ["m3", 2], ["m4", 3], ["m5", 4], ["m6", 4], ["m7", 1], ["s1", 3], ["s2", 5],
  ])("%s has grade %i", (id, g) => {
    expect(snapshot(id as string)!.assessment.grade).toBe(g);
  });
  it("G is confirmed (Sepsis-3) and its negative blood culture does not lower the grade", () => {
    const s = snapshot("m6")!;
    expect(s.assessment.confirmed).toBe(true);
    expect(s.cultures.find((c) => c.site === "blood")!.status).toBe("negative");
  });
  it("a negative culture result never lowers the grade", () => {
    const before = snapshot("m5")!.assessment.grade;
    const c = store().cultures.find((x) => x.patientId === "m5" && x.site === "blood")!;
    updateCulture(c.id, { status: "negative" }, USERS[2]);
    expect(snapshot("m5")!.assessment.grade).toBe(before);
  });
  it("M-02 round is overdue (NEWS2 1 → every 4 h, last 5 h ago)", () => {
    expect(snapshot("m2")!.overdue).toBe(true);
  });
  it("post-op CRP: normal curve no flag (S-03), second rise flagged (S-04)", () => {
    expect(snapshot("s3")!.trends.flags.some((f) => f.kind === "crp")).toBe(false);
    expect(snapshot("s4")!.trends.flags.some((f) => f.kind === "crp")).toBe(true);
  });
  it("antibiotics before blood cultures are warned (S-02)", () => {
    expect(snapshot("s2")!.antibiotic.cultureWarning).toMatch(/before blood cultures/);
  });
});

describe("Key demo: approaching threshold appears before NEWS2 reaches 5", () => {
  it("M-08 flags RR heading for 21 after one demo round, with NEWS2 still below 5", () => {
    expect(snapshot("m8")!.trends.flags.some((f) => f.param === "rr")).toBe(false);
    advanceRound(USERS[3]);
    const s = snapshot("m8")!;
    expect(s.trends.flags.find((f) => f.param === "rr")?.text).toMatch(/RR heading for 21/);
    expect(s.assessment.news2.total).toBeLessThan(5);
  });
});

describe("Prompt 13 tests", () => {
  it("(a) nurse enters RR 24, HR 112, SBP 98, SpO2 95 air, T 38.4, alert → grade updates", () => {
    addObservation("m1", { source: "nurse", rr: 24, hr: 112, sbp: 98, spo2: 95, temp: 38.4, acvpu: "A" }, nurse);
    const s = snapshot("m1")!;
    expect(s.assessment.news2.total).toBe(2 + 2 + 2 + 1 + 1);
    expect(s.assessment.grade).toBe(2); // SIRS 3 signs, no infection tick
  });
  it("(b) NEWS2 3 entered at 08:00 → grey at 12:01 if no new round", () => {
    const t8 = now() + 1 * H;
    addObservation("m1", { source: "nurse", rr: 22, hr: 95, sbp: 124, spo2: 98, temp: 36.8, acvpu: "A", t: t8 }, nurse);
    expect(snapshot("m1", t8 + 4 * H - MIN)!.overdue).toBe(false);
    expect(snapshot("m1", t8 + 4 * H + MIN)!.overdue).toBe(true);
  });
  it("(c) simulator SpO2 probe-off value 70 → flag marked unconfirmed until nurse confirms", () => {
    const r = ingestMonitor("MPM-ICU-01", { spo2: 70, hr: 80 })!;
    expect(r.unconfirmed).toContain("spo2");
    let s = snapshot("i1")!;
    expect(s.unconfirmed.length).toBe(1);
    expect(s.confirmedGrade).toBeLessThan(s.assessment.grade + 1);
    const alertsBefore = store().alerts.filter((a) => a.patientId === "i1").length;
    expect(alertsBefore).toBe(0);
    confirmMonitor("i1", r.obsId!, false, nurse); // probe slipped off: reject
    s = snapshot("i1")!;
    expect(s.unconfirmed.length).toBe(0);
    expect(s.current.spo2).toBe(97);
  });
});

describe("Prompt 14 tests", () => {
  const T = Date.UTC(2026, 11, 1, 10);
  const ep = (o: Partial<Episode>): Episode => ({
    id: "e", patientId: "p", ward: "medical", bed: "M-01", admittedAt: T - 24 * H, firstAbnormalAt: null, firstFlagAt: T, firstFlagGrade: 3, doctorAckAt: null,
    bloodsRequestedAt: null, bloodsSentAt: null, resultsEnteredAt: null, culturesSent: {}, firstAntibioticAt: null, antibioticDays: 0, icuTransferAt: null,
    dischargeAt: null, deathAt: null, readmit30d: null, ...o,
  });
  it("(a) flag 10:00, review 10:20, cultures 10:40, antibiotic 11:05 → 20, 40, 65 min", () => {
    const t = episodeTimes(ep({ doctorAckAt: T + 20 * MIN, culturesSent: { blood: T + 40 * MIN }, firstAntibioticAt: T + 65 * MIN }));
    expect([t.flagToReview, t.flagToCultures, t.flagToAntibiotic]).toEqual([20, 40, 65]);
    expect(t.culturesBeforeAntibiotics).toBe(true);
  });
  it("(b) antibiotic before blood culture → counted as cultures after antibiotics", () => {
    expect(episodeTimes(ep({ culturesSent: { blood: T + 40 * MIN }, firstAntibioticAt: T + 30 * MIN })).culturesBeforeAntibiotics).toBe(false);
  });
  it("(c) silent mode on → no alert shown, flag still stored", () => {
    setSilent("medical", true, USERS[3]);
    addObservation("m1", { source: "nurse", rr: 26, hr: 118, sbp: 98, spo2: 94, temp: 38.9, acvpu: "A" }, nurse);
    const a = store().alerts.filter((x) => x.patientId === "m1");
    expect(a.length).toBe(1);
    expect(a[0].silent).toBe(true);
    expect(store().episodes.get("m1")!.firstFlagAt).not.toBeNull();
  });
});

describe("Home call rules", () => {
  it("seeded home patients: healing, visit today (wound pus), visit today (wristband), come now (HR 135 ×2)", () => {
    expect(homeSnapshot("h1")!.flag).toBe("none");
    expect(homeSnapshot("h2")!.flag).toBe("visit-today");
    expect(homeSnapshot("h3")!.flag).toBe("visit-today");
    const h4 = homeSnapshot("h4")!;
    expect(h4.flag).toBe("come-now");
    expect(h4.calls[0].callbackNeeded).toBe(true);
    expect(store().calls.map((c) => c.flag).sort()).toEqual(["come-now", "visit-today", "visit-today"]);
  });
});
