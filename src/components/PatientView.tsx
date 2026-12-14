"use client";
import Link from "next/link";
import { useState } from "react";
import type { CultureSite, LabKey, VitalKey } from "@/lib/types";
import type { patientView } from "@/lib/views";
import { AckButton, BloodsBanner, CriteriaList, DismissButton, LAB_META, LatestLabs, SOURCE_SAMPLES, SourceLink, UnconfirmedBox } from "./clinical";
import { ago, clock, dateTime, dur } from "./format";
import { GradeBadge, GradeIcon } from "./grade";
import { notify } from "./toast";
import { ChartLegend, TrendChart, type Zone } from "./TrendChart";
import { btnPrimary, btnSecondary, Card, inputCls, labelCls, Num, Skeleton, stagger } from "./ui";
import { send, usePoll } from "./usePoll";

type PV = NonNullable<ReturnType<typeof patientView>>;

/** NEWS2 scoring zones (RCP 2017 chart), boundaries halfway between scored values. */
const Z = (...z: [number, number, Zone["score"]][]): Zone[] => z.map(([lo, hi, score]) => ({ lo, hi, score }));
const VITALS: { k: VitalKey; title: string; unit: string; clamp: [number, number]; minSpan: number; zones: Zone[]; dp?: number }[] = [
  { k: "rr", title: "Respiratory rate", unit: "/min", clamp: [0, 60], minSpan: 10, zones: Z([-99, 8.5, 3], [8.5, 11.5, 1], [11.5, 20.5, 0], [20.5, 24.5, 2], [24.5, 999, 3]) },
  { k: "hr", title: "Heart rate", unit: "/min", clamp: [0, 250], minSpan: 30, zones: Z([-99, 40.5, 3], [40.5, 50.5, 1], [50.5, 90.5, 0], [90.5, 110.5, 1], [110.5, 130.5, 2], [130.5, 999, 3]) },
  { k: "sbp", title: "Systolic BP", unit: "mmHg", clamp: [0, 260], minSpan: 40, zones: Z([-99, 90.5, 3], [90.5, 100.5, 2], [100.5, 110.5, 1], [110.5, 219.5, 0], [219.5, 999, 3]) },
  { k: "spo2", title: "SpO₂ (scale 1)", unit: "%", clamp: [50, 100], minSpan: 8, zones: Z([-99, 91.5, 3], [91.5, 93.5, 2], [93.5, 95.5, 1], [95.5, 999, 0]) },
  { k: "temp", title: "Temperature", unit: "°C", clamp: [30, 43], minSpan: 2, dp: 1, zones: Z([-99, 35.05, 3], [35.05, 36.05, 1], [36.05, 38.05, 0], [38.05, 39.05, 1], [39.05, 99, 2]) },
];
const NEWS2_ZONES = Z([0.5, 4.5, 1], [4.5, 6.5, 2], [6.5, 99, 3]);

const LAB_REFS: Partial<Record<LabKey, { y: number; label: string }[]>> = {
  lactate: [{ y: 2, label: ">2 hypoperfusion (NICE)" }],
  wbc: [{ y: 12, label: ">12 SIRS" }, { y: 4, label: "<4 SIRS" }],
  platelets: [{ y: 150, label: "<150 SOFA 1" }, { y: 100, label: "<100 SOFA 2" }, { y: 50, label: "<50 SOFA 3" }],
  creatinine: [{ y: 1.2, label: "≥1.2 SOFA 1" }, { y: 2, label: "≥2.0 SOFA 2" }],
  bilirubin: [{ y: 1.2, label: "≥1.2 SOFA 1" }, { y: 2, label: "≥2.0 SOFA 2" }],
  pf: [{ y: 400, label: "<400 SOFA 1" }, { y: 300, label: "<300 SOFA 2" }, { y: 200, label: "<200 SOFA 3" }],
};

export function PatientView({ id }: { id: string }) {
  const { data: d, error, reload } = usePoll<PV>(`/api/patients/${id}`, 5000);
  if (!d)
    return error ? (
      <div className="rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center">
        <p className="font-semibold">Could not load this patient</p>
        <p className="mt-1 text-sm text-ink-2">{error}</p>
        <Link className="mt-3 inline-block text-sm font-medium text-accent-ink hover:underline" href="/">
          ← Back to ward
        </Link>
      </div>
    ) : (
      <div className="space-y-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-96" />
      </div>
    );

  const p = d.patient;
  const a = d.assessment;
  const s = d.summary;
  const silent = d.ward.silent;
  const openAlert = d.alerts.find((x) => !x.ackedAt && !x.dismissedAt && !x.silent);
  // Shared time axis for the vital-sign charts: first reading to now, with a little padding (labs get their own).
  const [from, to] = timeRange(d.series.map((x) => x.t), d.now);
  const sigma = d.settings.cusumSigma;

  return (
    <div className="space-y-4">
      {/* ------------------------------------------------ header */}
      <section className="animate-in relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: silent ? "var(--line-strong)" : `var(--g${a.grade})` }} />
        <div className="flex flex-wrap items-start gap-4 p-5 pl-6">
          <div className="mr-auto min-w-0">
            <Link href="/" className="text-xs font-medium text-ink-3 hover:text-ink">
              ← {d.ward.name}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-surface-3 px-1.5 py-0.5 font-mono text-sm font-semibold text-ink-2">{p.bed}</span>
              <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
              <span className="text-ink-2">
                {p.age}
                {p.sex} · {p.weightKg} kg
              </span>
            </div>
            <p className="mt-0.5 text-sm text-ink-2">
              {p.diagnosis} · admitted {dateTime(p.admittedAt)}
              {p.surgery && <> · {p.surgery.procedure}, post-op day {s.postOpDay}</>}
              {p.deviceId && <> · monitor <span className="font-mono text-xs">{p.deviceId}</span></>}
            </p>
            {silent ? (
              <p className="mt-3 rounded-lg border border-dashed border-line-strong px-3 py-2 text-sm text-ink-2">Silent mode: grade and flags are recorded but hidden from staff.</p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <GradeBadge grade={a.grade} label={a.label} big />
                  {a.urgentReview && <span className="rounded-full bg-[var(--g4-bg)] px-2.5 py-1 text-sm font-semibold text-[var(--g4-ink)]">{a.urgentReview}</span>}
                </div>
                <p className="mt-2 text-base font-semibold">→ {a.action.title}</p>
                <p className="text-sm text-ink-2">{a.action.detail}</p>
              </>
            )}
          </div>
          <div className="flex flex-col items-end gap-2 text-sm">
            <div className="flex flex-wrap justify-end gap-1.5">
              <Link href={`/round?bed=${p.id}`} className={btnPrimary}>
                Enter round
              </Link>
              <Link href={`/patients/${p.id}/gcs`} className={btnSecondary}>
                Fast GCS
              </Link>
            </div>
            <span className={d.overdue ? "font-bold" : "text-ink-3"}>
              {d.overdue ? "⏱ Round overdue · " : "Last obs "}
              {ago(d.lastRoundAt, d.now)} · next due {clock(d.nextDueAt)}
            </span>
            {openAlert && (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--g4)]/30 bg-[var(--g4-bg)] px-3 py-2">
                <span className="text-[var(--g4-ink)]">
                  Alert G{openAlert.grade} raised {clock(openAlert.createdAt)} · awaiting doctor
                </span>
                <AckButton alertId={openAlert.id} onDone={reload} />
                <DismissButton alertId={openAlert.id} onDone={reload} />
              </div>
            )}
            <EventButtons pid={p.id} onDone={reload} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="NEWS2" value={a.news2.total} note={a.news2.redParameter ? "red parameter" : `next obs in ${a.nextDueHours} h`} />
          <Stat label="SIRS signs" value={`${a.sirs.count}/4`} note={a.sirs.signs.join(", ") || "none"} />
          <Stat label="qSOFA (support only)" value={`${a.qsofa.count}/3`} note="never used alone" />
          <Stat label="Shock index" value={a.shockIndex != null ? a.shockIndex.toFixed(2) : "–"} note="≥0.7 abnormal (Berger)" />
          <Stat label="SOFA" value={a.sofa ? a.sofa.total : "–"} note={a.sofa ? `rise ${a.sofa.rise} from baseline ${a.sofa.baseline}` : "needs lab results"} />
          <Stat label="GCS" value={a.gcsTotal ?? "–"} note={a.newConfusion ? "new confusion" : "Fast GCS button"} />
        </div>
      </section>

      <UnconfirmedBox pid={p.id} items={d.unconfirmed} onDone={reload} />
      {s.bloods && <BloodsBanner pid={p.id} bloods={s.bloods} sources={p.context.suspectedSources} now={d.now} onDone={reload} />}
      {s.culturePositive.map((c) => (
        <p key={c.site} className="rounded-xl bg-[var(--g4-bg)] px-3 py-2 text-sm text-[var(--g4-ink)]">
          <b>Culture-confirmed infection:</b> {c.organism}, {c.site}
          {c.sensitivities && <> · {c.sensitivities}</>} · <b>Review and narrow antibiotics</b> (Hour-1 bundle)
          {c.site === "wound" && <> · CDC superficial SSI criterion (b) met</>}
        </p>
      ))}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* ------------------------------------------------ trends */}
        <div className="space-y-4">
          {!silent && d.trends.flags.length > 0 && (
            <Card title="Trend flags" subtitle="Trends never set or lower the grade; they make the next check come sooner">
              <ul className="space-y-1 text-sm">
                {d.trends.flags.map((f) => (
                  <li key={f.text} className="flex items-start gap-2">
                    <span className={f.kind === "expected-postop" ? "text-ink-3" : "text-[var(--g1-ink)]"}>{f.kind === "expected-postop" ? "ⓘ" : "⚑"}</span>
                    <span className="flex-1">{f.text}</span>
                    <SourceLink id={f.source} />
                  </li>
                ))}
              </ul>
              {d.trends.notes.map((n) => (
                <p key={n} className="mt-1 text-xs text-ink-3">
                  {n}
                </p>
              ))}
            </Card>
          )}
          <ChartLegend />
          <TrendChart
            title="NEWS2 total"
            unit="points"
            points={d.series.map((x) => ({ t: x.t, v: x.news2 }))}
            zones={NEWS2_ZONES}
            refs={[
              { y: 4.5, label: "≥5 medium risk" },
              { y: 6.5, label: "≥7 high risk" },
            ]}
            includeRefs
            clamp={[0, 20]}
            minSpan={8}
            from={from}
            to={to}
            height={200}
            slope={d.trends.news2.slopePerDay}
            flag={d.trends.flags.find((f) => f.param === "news2")?.text}
          />
          <div className="grid gap-3 md:grid-cols-2">
            {VITALS.map((m) => {
              const tr = d.trends.vitals[m.k];
              const flag = d.trends.flags.find((f) => f.param === m.k && f.kind !== "expected-postop");
              const b = tr.baseline != null ? Math.round(tr.baseline * 10) / 10 : null;
              return (
                <TrendChart
                  key={m.k}
                  title={m.title}
                  unit={m.unit}
                  points={tr.points.map((x) => ({ t: x.t, v: x.v, mark: x.masked }))}
                  zones={m.zones}
                  clamp={m.clamp}
                  minSpan={m.minSpan}
                  decimals={m.dp ?? 0}
                  // Zone boundaries already show the NEWS2 thresholds; draw only the extra published ones.
                  refs={tr.thresholds.filter((th) => th.strict || th.source === "qsofa").map((th) => ({ y: th.v, label: th.strict ? `NICE: >40 below usual (${th.v})` : `qSOFA ≥${th.v}` }))}
                  baseline={b != null ? { v: b, half: sigma[m.k], label: `Baseline ${b} ${m.unit} (${tr.baselineSource})` } : null}
                  slope={tr.slopePerDay}
                  masked={tr.masked}
                  flag={flag?.text}
                  from={from}
                  to={to}
                />
              );
            })}
            {d.obs.filter((o) => o.acvpu || o.gcs).map((o) => ({ t: o.t, v: o.acvpu && o.acvpu !== "A" ? 3 : o.gcs && typeof o.gcs.v === "number" && o.gcs.v <= 4 ? 3 : 0 })).some((x) => x.v > 0) ? (
              <TrendChart
                title="Consciousness (NEWS2 points)"
                unit="pts"
                points={d.obs.filter((o) => o.acvpu || o.gcs).map((o) => ({ t: o.t, v: o.acvpu && o.acvpu !== "A" ? 3 : o.gcs && typeof o.gcs.v === "number" && o.gcs.v <= 4 ? 3 : 0 }))}
                zones={Z([2.5, 99, 3])}
                clamp={[0, 3]}
                minSpan={3}
                from={from}
                to={to}
              />
            ) : (
              <div className="self-start rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-ink-2">Consciousness: Alert (ACVPU A) at every recorded round.</div>
            )}
            {d.obs.some((o) => o.urineMl != null) && (
              <TrendChart title="Urine per round" unit="mL" points={d.obs.filter((o) => o.urineMl != null).map((o) => ({ t: o.t, v: o.urineMl }))} clamp={[0, 5000]} minSpan={200} from={from} to={to} />
            )}
          </div>
          <LabCharts d={d} />
        </div>

        {/* ------------------------------------------------ right column */}
        <div className="space-y-4">
          {!silent && (
            <Card title="Why this grade" subtitle="Each criterion links to its published source" className="animate-in" style={stagger(1)}>
              <CriteriaList items={a.criteria} />
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-ink-2">NEWS2 breakdown, NICE criteria, SOFA</summary>
                <div className="mt-2 space-y-2">
                  <Breakdown title={`NEWS2 ${a.news2.total}`} rows={a.news2.parts.map((x) => [x.label, x.value, x.score])} />
                  {a.news2.missing.length > 0 && <p className="text-xs text-ink-3">Not recorded: {a.news2.missing.join(", ")}</p>}
                  <p className="text-xs">
                    <b>NICE high risk:</b> {a.niceHigh.map((x) => x.text.replace(" – NICE high risk", "")).join("; ") || "none"}
                  </p>
                  <p className="text-xs">
                    <b>NICE moderate-to-high:</b> {a.niceModerate.map((x) => x.text.replace(" – NICE moderate-to-high risk", "")).join("; ") || "none"}
                  </p>
                  {a.aki && <p className="text-xs"><b>KDIGO AKI:</b> {a.aki}</p>}
                  {a.sofa && <Breakdown title={`SOFA ${a.sofa.total} (baseline ${a.sofa.baseline}: ${d.sofaBaseline.how})`} rows={a.sofa.organs.map((o) => [`${o.organ}${o.estimated ? " (est.)" : ""}`, o.value, o.score])} />}
                </div>
              </details>
            </Card>
          )}
          <CulturesCard d={d} onDone={reload} />
          <LabsCard d={d} onDone={reload} />
          <ContextCard d={d} onDone={reload} />
          <BaselinesCard d={d} onDone={reload} />
          <Card title="Alert history">
            {d.alerts.length === 0 ? (
              <p className="text-sm text-ink-2">No alerts.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {d.alerts.slice(0, 8).map((x) => (
                  <li key={x.id} className="flex items-start gap-2">
                    <GradeIcon grade={x.grade} size={16} />
                    <div className="flex-1">
                      Grade {x.fromGrade} → {x.grade} <span className="text-ink-3">· {dateTime(x.createdAt)}</span>
                      {x.silent && <span className="ml-1 text-xs text-ink-3">(silent)</span>}
                      <div className="text-xs text-ink-2">
                        {x.ackedAt ? `Acknowledged by ${x.ackedBy} after ${dur(x.ackedAt - x.createdAt)}` : x.dismissedAt ? `Dismissed: ${x.dismissReason}` : "Open"}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string | number; note: string }) {
  return (
    <div className="bg-surface px-4 py-2.5">
      <div className="text-[11px] font-medium text-ink-3">{label}</div>
      <div className="text-2xl font-semibold tracking-tight">
        <Num v={value} />
      </div>
      <div className="truncate text-[11px] text-ink-2" title={note}>
        {note}
      </div>
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: [string, string, number][] }) {
  return (
    <div>
      <div className="mb-0.5 border-b border-line pb-0.5 text-xs font-semibold">{title}</div>
      {rows.map(([l, v, sc]) => (
        <div key={l} className="flex gap-2 text-xs">
          <span className="text-ink-2">{l}</span>
          <span className="ml-auto tabular text-ink-2">{v}</span>
          <span className={`w-6 text-right font-semibold tabular ${sc >= 3 ? "text-[var(--g4-ink)]" : sc > 0 ? "" : "text-ink-3"}`}>{sc > 0 ? `+${sc}` : sc}</span>
        </div>
      ))}
    </div>
  );
}

function EventButtons({ pid, onDone }: { pid: string; onDone: () => void }) {
  const ev = async (event: string, label: string) => {
    if (!window.confirm(`Record "${label}" now? (time stamp for the Quality page)`)) return;
    try {
      await send(`/api/patients/${pid}/events`, "POST", { event });
      notify(`${label} recorded`);
      onDone();
    } catch {}
  };
  return (
    <div className="flex gap-1 text-[11px]">
      <button className="text-ink-3 underline hover:text-ink" onClick={() => ev("icu-transfer", "ICU transfer")}>
        ICU transfer
      </button>
      ·
      <button className="text-ink-3 underline hover:text-ink" onClick={() => ev("discharge", "Discharge")}>
        Discharge
      </button>
      ·
      <button className="text-ink-3 underline hover:text-ink" onClick={() => ev("death", "Death")}>
        Death
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------- labs (Prompt 5)

function timeRange(ts: number[], now: number): [number, number] {
  const first = Math.min(...ts.filter(Number.isFinite), now - 6 * 3600_000);
  const pad = Math.max(30 * 60_000, (now - first) * 0.03);
  return [first - pad, now + pad];
}

function LabCharts({ d }: { d: PV }) {
  const keys = (Object.keys(LAB_META) as LabKey[]).filter((k) => d.labHistory.some((l) => l[k] != null));
  if (!keys.length) return null;
  const [from, to] = timeRange(d.labHistory.map((l) => l.t), d.now);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {keys.map((k) => {
        const pts = d.labHistory.filter((l) => l[k] != null).map((l) => ({ t: l.t, v: l[k] as number }));
        const max = Math.max(...pts.map((p) => p.v), ...(LAB_REFS[k] ?? []).map((r) => r.y));
        const flag =
          k === "crp" && d.trends.crp
            ? d.trends.crp.abnormal
              ? `CRP pattern abnormal: ${d.trends.crp.reason}`
              : d.patient.surgery
                ? d.trends.crp.reason
                : null
            : k === "pct" && d.trends.pct
              ? `${d.trends.pct.reRise ?? "PCT"} · fall from peak ${Math.round(d.trends.pct.fallFromPeak * 100)}%${d.trends.pct.supportsStopping ? " (≥80%: supports stopping antibiotics, SAPS)" : ""}`
              : null;
        return (
          <TrendChart
            key={k}
            title={`${LAB_META[k].label}${LAB_META[k].graded ? "" : " (shown, not graded)"}`}
            unit={LAB_META[k].unit}
            points={pts}
            refs={LAB_REFS[k]}
            includeRefs
            clamp={[0, Infinity]}
            minSpan={max * 0.5}
            decimals={k === "creatinine" || k === "bilirubin" || k === "lactate" || k === "pct" ? 1 : 0}
            from={from}
            to={to}
            height={160}
            flag={flag && (k === "crp" ? d.trends.crp?.abnormal : !!d.trends.pct?.reRise) ? flag : null}
          />
        );
      })}
    </div>
  );
}

function LabsCard({ d, onDone }: { d: PV; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Card title="Labs" subtitle={`Latest value of each test; older than ${d.settings.staleLabHours} h shown greyed. CRP and PCT are shown but never graded.`}>
      <LatestLabs labs={d.labs} now={d.now} staleH={d.settings.staleLabHours} />
      <form
        className="mt-3 space-y-2 border-t border-line pt-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const body: Record<string, unknown> = {};
          for (const [k, v] of f.entries()) if (String(v).trim() !== "") body[k] = k === "t" ? new Date(String(v)).getTime() : Number(v);
          setBusy(true);
          try {
            await send(`/api/patients/${d.patient.id}/labs`, "POST", body);
            notify("Lab result saved; grade recalculated");
            (e.target as HTMLFormElement).reset();
            onDone();
          } catch {
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-xs font-semibold text-ink-2">Enter lab result</p>
        <div className="grid grid-cols-3 gap-2">
          {(["lactate", "wbc", "platelets", "creatinine", "bilirubin", "pf", "glucose", "crp", "pct"] as LabKey[]).map((k) => (
            <label key={k}>
              <span className={labelCls}>
                {LAB_META[k].label} <span className="font-normal text-ink-3">{LAB_META[k].unit}</span>
              </span>
              <input name={k} inputMode="decimal" className={inputCls} />
            </label>
          ))}
          <label className="col-span-3">
            <span className={labelCls}>Date and time drawn (blank = now)</span>
            <input name="t" type="datetime-local" className={inputCls} />
          </label>
        </div>
        <button disabled={busy} className={`${btnPrimary} w-full`}>
          Save result and recalculate
        </button>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------- cultures (Prompt 9)

const SITES: CultureSite[] = ["blood", "urine", "wound", "sputum", "drain", "line"];

function CulturesCard({ d, onDone }: { d: PV; onDone: () => void }) {
  const p = d.patient;
  const ab = d.antibiotic;
  const sources = p.context.suspectedSources;
  const toggleSource = async (site: CultureSite) => {
    const next = sources.includes(site) ? sources.filter((x) => x !== site) : [...sources, site];
    try {
      await send(`/api/patients/${p.id}`, "PATCH", { suspectedSources: next });
      onDone();
    } catch {}
  };
  const collect = async (site: CultureSite) => {
    try {
      await send(`/api/patients/${p.id}/cultures`, "POST", { site });
      notify(`${site} culture collected`);
      onDone();
    } catch {}
  };
  const result = async (cid: string, status: string) => {
    let organism: string | undefined;
    let sensitivities: string | undefined;
    if (status === "positive") {
      organism = window.prompt("Organism:", "Escherichia coli") ?? undefined;
      if (!organism) return;
      sensitivities = window.prompt("Sensitivities:", "") ?? undefined;
    }
    try {
      await send(`/api/cultures/${cid}`, "PATCH", { status, organism, sensitivities });
      notify(status === "negative" ? "Negative culture recorded; grade is not lowered" : "Culture result recorded");
      onDone();
    } catch {}
  };
  const giveAbx = async () => {
    const noBlood = !d.cultures.some((c) => c.site === "blood");
    if (noBlood && !window.confirm("No blood cultures recorded yet. Antibiotics can sterilise cultures within minutes. Give antibiotic anyway?")) return;
    try {
      await send(`/api/patients/${p.id}/antibiotic`, "POST");
      notify("First antibiotic dose time recorded");
      onDone();
    } catch {}
  };
  return (
    <Card title="Cultures and antibiotics" subtitle="Cultures before the first antibiotic dose. A negative culture never lowers the grade.">
      <p className="mb-1 text-xs font-semibold text-ink-2">Suspected source(s)</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {SITES.filter((x) => x !== "blood").map((site) => (
          <button
            key={site}
            onClick={() => toggleSource(site)}
            className={`rounded-full border px-2.5 py-0.5 text-xs capitalize ${sources.includes(site) ? "border-accent bg-[var(--accent-soft)] font-semibold text-accent-ink" : "border-line text-ink-2"}`}
          >
            {sources.includes(site) ? "✓ " : ""}
            {site === "sputum" ? "chest" : site}
          </button>
        ))}
      </div>
      <ul className="mb-3 space-y-1 text-xs text-ink-2">
        <li>
          <b className="text-ink">Blood:</b> at least 2 sets (aerobic and anaerobic), before antibiotics
        </li>
        {sources
          .filter((x): x is Exclude<CultureSite, "blood"> => x !== "blood")
          .map((x) => (
            <li key={x}>
              <b className="text-ink">{SOURCE_SAMPLES[x].label}:</b> {SOURCE_SAMPLES[x].sample}
            </li>
          ))}
      </ul>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(["blood", ...sources.filter((x) => x !== "blood")] as CultureSite[]).map((site) => (
          <button key={site} onClick={() => collect(site)} className={btnSecondary}>
            + {site} culture collected now
          </button>
        ))}
      </div>
      {d.cultures.length > 0 && (
        <table className="mb-3 w-full text-xs">
          <thead className="text-left text-ink-3">
            <tr>
              <th className="py-1 font-medium">Site</th>
              <th className="font-medium">Collected</th>
              <th className="font-medium">Before abx?</th>
              <th className="font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {d.cultures.map((c) => {
              const before = ab.firstDose == null ? null : c.collectedAt <= ab.firstDose;
              return (
                <tr key={c.id} className="border-t border-line align-top">
                  <td className="py-1.5 font-semibold capitalize">{c.site}</td>
                  <td className="tabular">{dateTime(c.collectedAt)}</td>
                  <td>{before == null ? "no abx yet" : before ? <span className="text-[var(--g0-ink)]">✓ yes</span> : <span className="font-semibold text-[var(--g3-ink)]">✗ after</span>}</td>
                  <td>
                    {c.status === "pending" ? (
                      <span className="flex flex-wrap gap-1">
                        <span className="text-ink-3">pending ·</span>
                        <button className="underline" onClick={() => result(c.id, "positive")}>
                          positive
                        </button>
                        <button className="underline" onClick={() => result(c.id, "negative")}>
                          negative
                        </button>
                      </span>
                    ) : c.status === "positive" ? (
                      <span className="font-semibold text-[var(--g4-ink)]">
                        positive: {c.organism}
                        {c.sensitivities && <span className="block font-normal text-ink-2">{c.sensitivities}</span>}
                      </span>
                    ) : (
                      <span className="text-ink-2">negative (grade unchanged)</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="rounded-xl bg-surface-2 p-3 text-sm">
        {ab.hours != null && ab.dueAt != null ? (
          ab.firstDose != null ? (
            <p>
              First antibiotic {clock(ab.firstDose)}: {ab.firstDose <= ab.dueAt ? <b className="text-[var(--g0-ink)]">within the {ab.hours} h window</b> : <b className="text-[var(--g3-ink)]">{dur(ab.firstDose - ab.dueAt)} after the {ab.hours} h window</b>}
            </p>
          ) : (
            <p className={d.now > ab.dueAt ? "font-bold text-[var(--g4-ink)]" : ""}>
              NICE countdown: antibiotic within {ab.hours} h · {d.now > ab.dueAt ? `${dur(d.now - ab.dueAt)} overdue` : `${dur(ab.dueAt - d.now)} left`} (due {clock(ab.dueAt)})
            </p>
          )
        ) : (
          <p className="text-ink-2">No antibiotic countdown (no suspected infection with a raised grade).</p>
        )}
        {ab.cultureWarning && <p className="mt-1 font-semibold text-[var(--g3-ink)]">⚠ {ab.cultureWarning}</p>}
        <button onClick={giveAbx} className={`${btnPrimary} mt-2`}>
          Record antibiotic dose now
        </button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------- context and masking (Prompts 2, 12)

function ContextCard({ d, onDone }: { d: PV; onDone: () => void }) {
  const c = d.patient.context;
  const patch = async (body: Record<string, unknown>) => {
    try {
      await send(`/api/patients/${d.patient.id}`, "PATCH", body);
      notify("Saved; grade recalculated");
      onDone();
    } catch {}
  };
  const tick = (k: keyof typeof c, label: string, hint?: string) => (
    <label key={k} className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={Boolean(c[k])} onChange={(e) => patch({ [k]: e.target.checked })} />
      <span>
        {label}
        {hint && <span className="block text-xs text-ink-3">{hint}</span>}
      </span>
    </label>
  );
  return (
    <Card title="Clinical observations and context">
      <div className="space-y-2">
        <label className="flex items-start gap-2 rounded-lg border-2 border-[var(--g3)]/40 p-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--accent)]" checked={c.infectionSuspected} onChange={(e) => patch({ infectionSuspected: e.target.checked })} />
          <span>
            <b>Suspected infection</b> (doctor or nurse tick)
            <span className="block text-xs text-ink-3">Required by Sepsis-3, NICE and Sepsis-1 for any sepsis label (Grade 3+)</span>
          </span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className={labelCls}>Skin (NICE)</span>
            <select className={inputCls} value={c.skin} onChange={(e) => patch({ skin: e.target.value })}>
              <option value="normal">Normal</option>
              <option value="mottled">Mottled / ashen / cyanosis</option>
              <option value="nonblanching">Non-blanching rash</option>
            </select>
          </label>
          <label>
            <span className={labelCls}>Surgical wound</span>
            <select className={inputCls} value={c.wound} onChange={(e) => patch({ wound: e.target.value })}>
              <option value="none">No wound / not assessed</option>
              <option value="healing">Healing</option>
              <option value="possible">Red, swollen, painful or warm</option>
              <option value="likely">Pus, discharge or breakdown</option>
            </select>
          </label>
          <label>
            <span className={labelCls}>Vasopressor</span>
            <select className={inputCls} value={c.vasopressor} onChange={(e) => patch({ vasopressor: e.target.value })}>
              {["none", "noradrenaline", "adrenaline", "dopamine", "dobutamine"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            <span className={labelCls}>Dose µg/kg/min</span>
            <input key={c.vasopressorDose} className={inputCls} defaultValue={c.vasopressorDose} inputMode="decimal" onBlur={(e) => Number(e.target.value) !== c.vasopressorDose && patch({ vasopressorDose: e.target.value })} />
          </label>
          <label>
            <span className={labelCls}>Usual SBP (person&apos;s normal)</span>
            <input key={String(c.usualSbp)} className={inputCls} defaultValue={c.usualSbp ?? ""} placeholder="from baseline" inputMode="numeric" onBlur={(e) => patch({ usualSbp: e.target.value })} />
          </label>
          <label>
            <span className={labelCls}>Known baseline verbal score (e.g. dementia)</span>
            <select className={inputCls} value={c.baselineV ?? ""} onChange={(e) => patch({ baselineV: e.target.value })}>
              <option value="">None (V5 expected)</option>
              <option value="4">V4 confused at baseline</option>
              <option value="3">V3</option>
            </select>
          </label>
        </div>
        {tick("newArrhythmia", "New arrhythmia / irregular rhythm", "NICE moderate-to-high; older people may show this instead of a raised HR")}
        {tick("newO2Fio2_40", "New oxygen need (FiO₂ ≥40%) to keep SpO₂ >92%", "NICE high risk")}
        {tick("catheterised", "Catheterised (urine mL/kg/h used)")}
        {tick("respiratorySupport", "On respiratory support (SOFA)")}
        <p className="pt-1 text-xs font-semibold text-ink-2">Masking (Prompt 12)</p>
        {tick("betaBlocker", "Beta-blocker", "HR shown masked; HR trend flags not raised (NICE NG253 1.4)")}
        {tick("pregnant", "Pregnancy", "Baseline HR 10–15 higher; personal baseline used")}
        <div className="flex items-center gap-2 text-sm">
          <button className={btnSecondary} onClick={() => patch({ antipyreticAt: "now" })}>
            Antipyretic given now
          </button>
          <span className="text-xs text-ink-3">{c.antipyreticAt ? `Last dose ${dateTime(c.antipyreticAt)}: temperatures for ${d.settings.antipyreticHours} h marked` : "No antipyretic logged"}</span>
          {c.antipyreticAt && (
            <button className="text-xs underline" onClick={() => patch({ antipyreticAt: null })}>
              clear
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}

function BaselinesCard({ d, onDone }: { d: PV; onDone: () => void }) {
  const set = async (key: string, cur: number | null) => {
    const v = window.prompt(`New ${key.toUpperCase()} baseline (blank = automatic):`, cur != null ? String(cur) : "");
    if (v == null) return;
    const reason = window.prompt("Reason (recorded in the audit log):", "Known usual value from GP record");
    if (!reason) return;
    try {
      await send(`/api/patients/${d.patient.id}/baseline`, "POST", { key, value: v.trim() === "" ? null : Number(v), reason });
      notify("Baseline updated");
      onDone();
    } catch {}
  };
  return (
    <Card title="Personal baselines" subtitle="Median of stable readings (NEWS2 0–2) in the first 24 h, or pre-op. Can make a flag earlier, never later.">
      <table className="w-full text-sm">
        <tbody>
          {(Object.keys(d.trends.vitals) as VitalKey[]).map((k) => {
            const t = d.trends.vitals[k];
            return (
              <tr key={k} className="border-t border-line">
                <td className="py-1.5">{k.toUpperCase()}</td>
                <td className="tabular font-semibold">{t.baseline != null ? Math.round(t.baseline * 10) / 10 : "–"}</td>
                <td className="text-xs text-ink-3">{t.baselineSource ?? "not enough stable readings"}</td>
                <td className="text-right">
                  <button className="text-xs underline" onClick={() => set(k, t.baseline)}>
                    edit
                  </button>
                </td>
              </tr>
            );
          })}
          <tr className="border-t border-line">
            <td className="py-1.5">SOFA</td>
            <td className="tabular font-semibold">{d.sofaBaseline.value}</td>
            <td className="text-xs text-ink-3">{d.sofaBaseline.how}</td>
            <td className="text-right">
              <button className="text-xs underline" onClick={() => set("sofa", d.sofaBaseline.value)}>
                edit
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}
