// Prompt 2 test cases A–I and the engine side of Prompt 11 (Fast GCS) tests.
import { describe, expect, it } from "vitest";
import { assess, type GradeInput } from "../grading";

const A = { rr: 16, hr: 78, sbp: 124, temp: 36.8, spo2: 98, onOxygen: false, acvpu: "A" as const };
const now = Date.UTC(2026, 11, 11, 10);
const run = (i: Partial<GradeInput> & { vitals: GradeInput["vitals"] }) => assess({ now, ...i });

describe("Prompt 2 grading cases", () => {
  it("A: normal vitals → Grade 0 Stable", () => {
    const a = run({ vitals: A });
    expect(a.news2.total).toBe(0);
    expect(a.grade).toBe(0);
    expect(a.label).toBe("Stable");
  });

  it("B: HR 96, rest as A → Grade 1 Watch", () => {
    const a = run({ vitals: { ...A, hr: 96 } });
    expect(a.grade).toBe(1);
    expect(a.label).toBe("Watch");
    expect(a.criteria.map((c) => c.text)).toContain("HR 96 – NICE moderate-to-high risk");
  });

  it("C: T 38.4, HR 102, RR 18, no infection → Grade 2 SIRS", () => {
    const a = run({ vitals: { ...A, temp: 38.4, hr: 102, rr: 18 } });
    expect(a.sirs.count).toBe(2);
    expect(a.grade).toBe(2);
    expect(a.action.title).toMatch(/infection is suspected/);
  });

  it("D: C with infection ticked → Grade 3 Pre-sepsis, send sepsis bloods now", () => {
    const a = run({ vitals: { ...A, temp: 38.4, hr: 102, rr: 18 }, context: { infectionSuspected: true } });
    expect(a.grade).toBe(3);
    expect(a.label).toBe("Pre-sepsis");
    expect(a.action.title.toLowerCase()).toBe("send sepsis bloods now");
  });

  it("E: normal vitals, post-op day 4, wound red and swollen, infection → Grade 3", () => {
    const a = run({ vitals: A, context: { infectionSuspected: true, wound: "possible" } });
    expect(a.grade).toBe(3);
    expect(a.niceModerate.length).toBe(1);
  });

  const F = { rr: 26, hr: 118, sbp: 98, temp: 38.9, spo2: 94, onOxygen: false, acvpu: "A" as const };
  it("F: NEWS2 9, infection → Grade 4 Sepsis (likely)", () => {
    const a = run({ vitals: F, context: { infectionSuspected: true } });
    expect(a.news2.total).toBe(9);
    expect(a.grade).toBe(4);
    expect(a.label).toBe("Sepsis (likely)");
    expect(a.confirmed).toBe(false);
  });

  it("G: F plus platelets 95, creatinine 1.5, baseline SOFA 0 → Grade 4 confirmed (Sepsis-3)", () => {
    const a = run({
      vitals: F,
      context: { infectionSuspected: true },
      labs: { platelets: { v: 95, t: now }, creatinine: { v: 1.5, t: now } },
      sofaBaseline: 0,
    });
    expect(a.grade).toBe(4);
    expect(a.confirmed).toBe(true);
    expect(a.label).toBe("Sepsis (confirmed, Sepsis-3)");
    expect(a.sofa!.rise).toBeGreaterThanOrEqual(2);
  });

  it("H: noradrenaline for MAP 65 and lactate 3.4 → Grade 5 Septic shock", () => {
    const a = run({
      vitals: { ...A, sbp: 95, dbp: 50 },
      context: { vasopressor: "noradrenaline", vasopressorDose: 0.1 },
      labs: { lactate: { v: 3.4, t: now } },
    });
    expect(a.grade).toBe(5);
    expect(a.label).toBe("Septic shock");
  });

  it("I: RR 26 only, no infection → Grade 1 Watch plus urgent review (red parameter)", () => {
    const a = run({ vitals: { ...A, rr: 26 } });
    expect(a.grade).toBe(1);
    expect(a.urgentReview).toBe("Urgent clinician review: single NEWS2 red parameter");
  });
});

describe("Hard rules", () => {
  it("qSOFA never grades alone above Watch", () => {
    const a = run({ vitals: { ...A, sbp: 100, rr: 22 }, context: { infectionSuspected: false } });
    expect(a.qsofa.count).toBe(2);
    expect(a.grade).toBeLessThanOrEqual(2);
  });
  it("NEWS2 rising since the last observation raises to Watch", () => {
    expect(run({ vitals: A, news2History: [0] }).grade).toBe(0);
    const a = run({ vitals: { ...A, temp: 38.2 }, news2History: [0] });
    expect(a.grade).toBe(1);
  });
  it("lactate >2 moves Pre-sepsis to Sepsis (likely)", () => {
    const D = { vitals: { ...A, temp: 38.4, hr: 102 }, context: { infectionSuspected: true } };
    expect(run(D).grade).toBe(3);
    expect(run({ ...D, labs: { lactate: { v: 2.4, t: now } } }).grade).toBe(4);
  });
  it("KDIGO AKI (creatinine +0.3 in 48 h) moves Pre-sepsis to Sepsis (likely)", () => {
    const D = { vitals: { ...A, temp: 38.4, hr: 102 }, context: { infectionSuspected: true } };
    const a = run({ ...D, creatinineSeries: [{ t: now - 24 * 3600_000, v: 0.9 }, { t: now, v: 1.3 }] });
    expect(a.aki).toMatch(/rise ≥0.3/);
    expect(a.grade).toBe(4);
  });
});

describe("Prompt 11 Fast GCS feeding the engine", () => {
  it("(a) eyes open, oriented, obeys → GCS 15, no flag", () => {
    const a = run({ vitals: { ...A, gcs: { e: 4, v: 5, m: 6 } } });
    expect(a.gcsTotal).toBe(15);
    expect(a.newConfusion).toBe(false);
    expect(a.grade).toBe(0);
  });
  it("(b) wrong month → E4 V4 M6 = 14 → NEWS2 +3 urgent review and qSOFA +1", () => {
    const a = run({ vitals: { ...A, gcs: { e: 4, v: 4, m: 6 } } });
    expect(a.gcsTotal).toBe(14);
    expect(a.news2.total).toBe(3);
    expect(a.urgentReview).toMatch(/red parameter/);
    expect(a.qsofa.count).toBe(1);
  });
  it("(c) intubated → V shown as T, no false low total", () => {
    const a = run({ vitals: { ...A, gcs: { e: 4, v: "T", m: 6, notTestable: "intubated" } } });
    expect(a.gcsTotal).toBeNull();
    expect(a.newConfusion).toBe(false);
  });
  it("(d) known dementia baseline V4, today V4 → no new-confusion flag", () => {
    const a = run({ vitals: { ...A, gcs: { e: 4, v: 4, m: 6 } }, context: { baselineV: 4 } });
    expect(a.newConfusion).toBe(false);
    expect(a.news2.total).toBe(0);
    expect(a.qsofa.count).toBe(0);
  });
});
