// Prompt 12 tests (a)–(e): trends make flags earlier, never change the grade.
import { describe, expect, it } from "vitest";
import { assess } from "../grading";
import { news2 } from "../news2";
import { DEFAULT_SETTINGS } from "../settings";
import { analyzeTrends, type TrendInput } from "../trends";

const H = 3600_000;
const T0 = Date.UTC(2026, 11, 1, 8);
type V = { hr?: number; rr?: number; sbp?: number; spo2?: number; temp?: number };
const base: V = { hr: 78, rr: 16, sbp: 124, spo2: 98, temp: 36.8 };

function obsFrom(rows: V[], stepH = 8, start = T0) {
  return rows.map((r, i) => {
    const v = { ...base, ...r };
    const n = news2({ ...v, consciousness: "A" });
    const parts = Object.fromEntries(n.parts.map((p) => [p.key === "hr" ? "hr" : p.key, p.score]));
    return { t: start + i * stepH * H, ...v, news2: n.total, newsParts: parts };
  });
}
function run(o: ReturnType<typeof obsFrom>, extra: Partial<TrendInput> = {}) {
  const now = o.at(-1)!.t;
  const due = now + assess({ vitals: { ...o.at(-1)!, acvpu: "A" } }).nextDueHours * H;
  return analyzeTrends({ obs: o, labs: [], now, nextDueAt: due, admittedAt: T0, surgeryAt: null, context: {}, settings: DEFAULT_SETTINGS, ...extra });
}

describe("Prompt 12 trend tests", () => {
  it("(a) RR 16→20 over 5 rounds → 'Approaching threshold: RR heading for 21' before RR reaches 21", () => {
    const o = obsFrom([16, 17, 18, 19, 20].map((rr) => ({ rr })));
    const tr = run(o);
    const f = tr.flags.find((x) => x.param === "rr");
    expect(f?.text).toMatch(/^Approaching threshold: RR heading for 21/);
    expect(o.at(-1)!.rr).toBeLessThan(21);
    // and the trend does not change the grade
    expect(assess({ vitals: { ...o.at(-1)!, acvpu: "A" } }).grade).toBe(0);
    // no flag yet at RR 19
    expect(run(obsFrom([16, 17, 18, 19].map((rr) => ({ rr })))).flags.some((x) => x.param === "rr")).toBe(false);
  });

  it("(b) HR baseline 72 on beta-blocker, HR 80 → HR masked, no HR flag", () => {
    const o = obsFrom([72, 72, 72, 76, 80].map((hr) => ({ hr })));
    const tr = run(o, { context: { betaBlocker: true } });
    expect(tr.vitals.hr.baseline).toBe(72);
    expect(tr.vitals.hr.masked).toMatch(/Beta-blocker/);
    expect(tr.flags.some((x) => x.param === "hr")).toBe(false);
  });

  it("(c) post-op CRP 40,160,210,150,110 → no flag; then 170 → 'CRP pattern abnormal' (second rise)", () => {
    const surgery = T0;
    const labs = [40, 160, 210, 150, 110].map((crp, i) => ({ t: surgery + (i + 0.5) * 24 * H, crp }));
    const o = obsFrom([{}, {}]);
    expect(run(o, { surgeryAt: surgery, labs }).flags.some((f) => f.kind === "crp")).toBe(false);
    const labs2 = [...labs, { t: surgery + 5.5 * 24 * H, crp: 170 }];
    const f = run(o, { surgeryAt: surgery, labs: labs2 }).flags.find((x) => x.kind === "crp");
    expect(f?.text).toMatch(/^CRP pattern abnormal: Second rise/);
  });

  it("(d) temperature 38.2 on post-op day 1 alone → 'Expected post-op', NEWS2 still scored", () => {
    const surgery = T0 - 20 * H;
    const o = obsFrom([{ temp: 38.2 }]);
    const tr = run(o, { surgeryAt: surgery });
    expect(tr.flags.find((f) => f.param === "temp")?.kind).toBe("expected-postop");
    expect(o[0].news2).toBe(1);
  });

  it("(e) SBP baseline 150 falls to 112 → flag (NICE >40 below normal) while NEWS2 SBP score is still low", () => {
    const o = obsFrom([150, 150, 150, 138, 124, 112].map((sbp) => ({ sbp })));
    const tr = run(o);
    expect(tr.vitals.sbp.baseline).toBe(150);
    const f = tr.flags.find((x) => x.param === "sbp" && x.kind === "approaching");
    expect(f?.text).toMatch(/NICE: more than 40 below usual 150/);
    expect(o.at(-1)!.newsParts.sbp ?? 0).toBe(0);
  });
});
