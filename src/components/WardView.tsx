"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { hrScore, rrScore, sbpScore, spo2Scale1, tempScore } from "@/lib/news2";
import type { Grade, WardId } from "@/lib/types";
import type { BedSummary, wardView } from "@/lib/views";
import { AckButton, BloodsBanner, CriteriaList, DismissButton, LatestLabs, UnconfirmedBox } from "./clinical";
import { ago, clock, dur, n0, n1, signed } from "./format";
import { GradeBadge, GradeLegend, news2BandLabel } from "./grade";
import { notify } from "./toast";
import { btnAccent, btnSecondary, Num, SectionLabel, Skeleton, stagger } from "./ui";
import { send, usePoll } from "./usePoll";

type WardData = ReturnType<typeof wardView>;
type Tab = WardId | "all";

export function WardView() {
  const { data, error, reload } = usePoll<WardData>("/api/wards", 5000);
  const [tab, setTab] = useState<Tab>("medical");
  const [gradeFilter, setGradeFilter] = useState<Grade | null>(null);
  const [busy, setBusy] = useState(false);

  const beds = useMemo(() => {
    if (!data) return [];
    return data.beds
      .filter((b) => tab === "all" || b.ward === tab)
      .filter((b) => gradeFilter == null || b.grade === gradeFilter)
      .sort((a, b) => (b.grade ?? -1) - (a.grade ?? -1) || b.news2 - a.news2 || a.bed.localeCompare(b.bed));
  }, [data, tab, gradeFilter]);

  if (!data)
    return error ? (
      <p className="text-ink-2">Could not load the ward: {error}</p>
    ) : (
      <div className="space-y-4">
        <Skeleton className="h-16 w-96" />
        <Skeleton className="h-20" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-96" />)}
        </div>
      </div>
    );

  const inTab = data.beds.filter((b) => tab === "all" || b.ward === tab);
  const counts = [0, 1, 2, 3, 4, 5].map((g) => inTab.filter((b) => b.grade === g).length);
  const overdue = inTab.filter((b) => b.overdue);
  const ward = tab === "all" ? null : data.wards.find((w) => w.id === tab)!;
  const bloodsPending = inTab.filter((b) => b.bloods && !b.bloods.sentAt);
  const approaching = inTab.filter((b) => b.flags.some((f) => f.kind === "approaching" || f.kind === "cusum"));

  const advance = async () => {
    setBusy(true);
    try {
      await send("/api/demo/advance", "POST");
      notify(`Demo: simulated time +${data.demoRoundHours} h, one round recorded for every patient`, "info");
      reload();
    } catch {
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    if (!window.confirm("Reset all demo data and the simulated clock?")) return;
    await send("/api/reset", "POST");
    notify("Demo data re-seeded", "info");
    reload();
  };

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------ header + demo mode */}
      <div className="animate-in flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap gap-1" role="tablist">
            {([...data.wards.map((w) => [w.id, w.name] as const), ["all", "All wards"] as const] as [Tab, string][]).map(([id, name]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => {
                  setTab(id);
                  setGradeFilter(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${tab === id ? "bg-ink text-surface" : "text-ink-2 hover:bg-surface-2"}`}
              >
                {name}
                <span className="ml-1.5 tabular opacity-70">{data.beds.filter((b) => id === "all" || b.ward === id).length}</span>
              </button>
            ))}
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">{ward ? ward.name : "All wards"}</h1>
          <p className="mt-0.5 text-sm text-ink-2">
            Simulated time <b className="tabular text-ink">{clock(data.now)}</b>
            {data.simulatedOffsetH > 0 && <span className="text-ink-3"> (+{data.simulatedOffsetH} h demo)</span>} · refreshed every 5 s
            {error && <span className="ml-2 text-[var(--g4-ink)]">· connection lost, retrying</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/admit" className={btnSecondary}>
            + Admit
          </Link>
          <button onClick={reset} className={btnSecondary}>
            Reset demo
          </button>
          <button onClick={advance} disabled={busy} className={btnAccent} title="Advance simulated time by one round">
            ▶ Demo mode: next round (+{data.demoRoundHours} h)
          </button>
        </div>
      </div>

      {/* ------------------------------------------------ legend */}
      <section className="animate-in" style={stagger(1)}>
        <GradeLegend counts={counts} active={gradeFilter} onPick={(g) => setGradeFilter(gradeFilter === g ? null : g)} />
        {gradeFilter != null && (
          <button className="mt-1 text-xs text-accent-ink underline" onClick={() => setGradeFilter(null)}>
            Showing grade {gradeFilter} only · show all
          </button>
        )}
      </section>

      {ward?.silent && (
        <div className="rounded-xl border-2 border-dashed border-line-strong bg-surface-2 px-4 py-3 text-sm">
          <b>Silent mode is on for {ward.name}.</b> The engine calculates and stores grades and flags, but shows nothing to staff (silent pilot). Switch it off on the Quality page.
        </div>
      )}

      {/* ------------------------------------------------ urgent strip: home come-now, call-backs, overdue rounds */}
      {(data.homeUrgent.length > 0 || overdue.length > 0) && (
        <section className="grid gap-2 lg:grid-cols-2">
          {data.homeUrgent.map((h) => (
            <Link
              key={h.id}
              href={`/home#${h.id}`}
              className="alarm flex flex-wrap items-center gap-2 rounded-xl border-2 border-[var(--g5)] bg-[var(--g5-bg)] px-3 py-2 text-sm"
            >
              <span className="rounded bg-[var(--g5)] px-1.5 py-0.5 text-xs font-bold text-white">HOME</span>
              <b className="text-[var(--g5-ink)]">
                {h.flag === "come-now" ? "Come now" : "Visit today"}: {h.name}
              </b>
              <span className="text-ink-2">{h.reasons[0]}</span>
              {h.callback && <span className="ml-auto rounded-md bg-[var(--g4)] px-2 py-0.5 text-xs font-bold text-white">Nurse call-back needed</span>}
            </Link>
          ))}
          {overdue.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-strong bg-surface-3 px-3 py-2 text-sm">
              <b>Rounds overdue ({overdue.length}):</b>
              {overdue.map((b) => (
                <Link key={b.id} href={`/round?bed=${b.id}`} className="rounded-md bg-surface px-2 py-0.5 font-mono text-xs font-semibold hover:text-accent-ink">
                  {b.bed} · due {clock(b.nextDueAt)}
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ------------------------------------------------ headline numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi i={2} label="Grade 3 or above" value={counts[3] + counts[4] + counts[5]} tone={counts[3] + counts[4] + counts[5] ? "var(--g4)" : "var(--g0)"} note={`${counts[5]} septic shock · ${counts[4]} sepsis · ${counts[3]} pre-sepsis`} />
        <Kpi i={3} label="Bloods not yet sent" value={bloodsPending.length} tone={bloodsPending.length ? "var(--g3)" : "var(--g0)"} note={bloodsPending.length ? bloodsPending.map((b) => b.bed).join(", ") : "Target 0 · all flagged bloods sent"} />
        <Kpi i={4} label="Approaching threshold" value={approaching.length} tone={approaching.length ? "var(--g1)" : "var(--g0)"} note={approaching.length ? `Check sooner: ${approaching.map((b) => b.bed).join(", ")}` : "No trend flags"} />
        <Kpi i={5} label="Rounds overdue" value={overdue.length} tone={overdue.length ? "var(--g2)" : "var(--g0)"} note={overdue.length ? `Overdue: ${overdue.map((b) => b.bed).join(", ")}` : "All rounds on time"} />
      </div>

      {/* ------------------------------------------------ beds */}
      <SectionLabel count={beds.length}>Beds, highest grade first</SectionLabel>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {beds.map((b, i) => (
          <BedCard key={b.id} b={b} now={data.now} onDone={reload} i={Math.min(i, 10)} />
        ))}
      </div>
    </div>
  );
}

function Kpi({ label, value, note, tone, i }: { label: string; value: number; note: string; tone: string; i: number }) {
  return (
    <div className="animate-in relative overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card" style={stagger(i)}>
      <span className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{ background: tone }} />
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="mt-0.5 text-3xl font-semibold tracking-tight">
        <Num v={value} />
      </div>
      <p className="mt-0.5 line-clamp-2 text-xs text-ink-3">{note}</p>
    </div>
  );
}

const PARAM_NAME: Record<string, string> = { hr: "HR", rr: "RR", sbp: "SBP", spo2: "SpO₂", temp: "Temp" };

function FastestArrow({ f }: { f: BedSummary["fastest"] }) {
  if (!f) return <span className="text-[11px] text-ink-3">steady</span>;
  const up = f.dir === "up";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold ${f.towardsThreshold ? "bg-[var(--g4-bg)] text-[var(--g4-ink)]" : "bg-surface-3 text-ink-2"}`}
      title={f.towardsThreshold ? "Fastest-moving parameter, heading towards a published threshold" : "Fastest-moving parameter"}
    >
      {up ? "↑" : "↓"} {PARAM_NAME[f.key]} {signed(f.perDay, f.key === "temp" ? 1 : 0)}/day
    </span>
  );
}

function BedCard({ b, now, onDone, i }: { b: BedSummary; now: number; onDone: () => void; i: number }) {
  const v = b.vitals;
  const g = b.grade;
  const band = news2BandLabel(b.news2, b.redParameter);
  const trendFlags = b.flags.filter((f) => f.kind !== "news2-rising");
  return (
    <article
      style={{ ...stagger(i), ...(g != null ? { "--tone": `var(--g${g})` } : {}) } as React.CSSProperties}
      className={`bed-card animate-in relative flex flex-col overflow-hidden rounded-2xl border shadow-card transition-shadow hover:shadow-raised ${
        b.openAlert && (g ?? 0) >= 4 ? "alarm" : ""
      }`}
    >
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: "var(--tone)" }} />
      <div className="flex flex-1 flex-col gap-2.5 p-4 pl-5">
        <div className="bed-head -mx-4 -mt-4 -ml-5 flex items-start justify-between gap-2 px-4 pt-4 pb-2.5 pl-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-surface px-1.5 py-0.5 font-mono text-xs font-semibold text-ink-2 shadow-card">{b.bed}</span>
              {b.overdue && <span className="rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-bold text-surface">⏱ Round overdue</span>}
              {b.postOpDay != null && <span className="text-[11px] text-ink-3">post-op day {b.postOpDay}</span>}
              {b.deviceId && <span className="text-[11px] text-ink-3">· monitor {b.live ? `live ${clock(b.live.t)}` : b.deviceId}</span>}
            </div>
            <Link href={`/patients/${b.id}`} className="mt-1 block truncate text-lg font-semibold leading-tight hover:text-accent-ink">
              {b.name} <span className="text-base font-normal text-ink-3">· {b.age}{b.sex}</span>
            </Link>
            <div className="truncate text-xs text-ink-2">{b.diagnosis}</div>
          </div>
          <FastestArrow f={b.fastest} />
        </div>

        {g != null ? (
          <div className="flex flex-wrap items-center gap-2">
            <GradeBadge grade={g} label={b.label} />
            {b.infectionSuspected && <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-2">Infection suspected</span>}
          </div>
        ) : (
          <span className="w-fit rounded-full border border-dashed border-line-strong px-2 py-0.5 text-xs text-ink-3">Silent mode: grade hidden</span>
        )}

        <div className="flex items-stretch gap-2">
          <div className="bed-panel rounded-xl px-3 py-1.5">
            <div className="text-[11px] font-medium text-ink-3">NEWS2</div>
            <div className="flex items-baseline gap-1.5">
              <Num v={b.news2} className="text-3xl font-semibold" />
              <span className="text-xs font-semibold" style={{ color: `var(--g${band.grade}-ink)` }}>
                {band.text}
              </span>
            </div>
          </div>
          <dl className="grid flex-1 grid-cols-3 gap-x-1.5 gap-y-1 text-sm tabular">
            <Vital k="HR" v={n0(v.hr)} s={v.hr != null ? hrScore(v.hr) : 0} masked={b.masked.hr} />
            <Vital k="RR" v={n0(v.rr)} s={v.rr != null ? rrScore(v.rr) : 0} />
            <Vital k="SpO₂" v={`${n0(v.spo2)}${v.o2Lpm ? ` O₂${v.o2Lpm}L` : ""}`} s={v.spo2 != null ? spo2Scale1(v.spo2) : 0} />
            <Vital k="BP" v={v.sbp != null ? `${n0(v.sbp)}/${n0(v.dbp)}` : "–"} s={v.sbp != null ? sbpScore(v.sbp) : 0} />
            <Vital k="Temp" v={n1(v.temp)} s={v.temp != null ? tempScore(v.temp) : 0} masked={b.masked.temp} />
            <Vital k="ACVPU" v={v.acvpu ?? "A"} s={v.acvpu && v.acvpu !== "A" ? 3 : 0} />
          </dl>
        </div>

        {b.urgentReview && <p className="rounded-lg bg-[var(--g4-bg)] px-2 py-1 text-xs font-semibold text-[var(--g4-ink)]">{b.urgentReview}</p>}

        {b.criteria.length > 0 && (
          <div>
            <p className="mb-0.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Criteria met</p>
            <CriteriaList items={b.criteria} max={3} />
          </div>
        )}

        {trendFlags.length > 0 && (
          <div className="space-y-1">
            {trendFlags.map((f) => (
              <p key={f.text} className={`rounded-lg px-2 py-1 text-xs font-medium ${f.kind === "expected-postop" ? "bg-surface-3 text-ink-2" : "bg-[var(--g1-bg)] text-[var(--g1-ink)]"}`}>
                {f.kind === "expected-postop" ? "ⓘ " : "⚑ "}
                {f.text}
                {f.kind !== "expected-postop" && <span className="font-normal"> · check sooner</span>}
              </p>
            ))}
          </div>
        )}

        {b.culturePositive.map((c) => (
          <p key={c.site} className="rounded-lg bg-[var(--g4-bg)] px-2 py-1 text-xs text-[var(--g4-ink)]">
            <b>Culture-confirmed infection:</b> {c.organism} ({c.site}) · review and narrow antibiotics
          </p>
        ))}

        <UnconfirmedBox pid={b.id} items={b.unconfirmed} onDone={onDone} />

        {b.bloods && <BloodsBanner pid={b.id} bloods={b.bloods} sources={b.suspectedSources} now={now} onDone={onDone} compact />}

        {b.antibiotic?.dueAt != null && b.antibiotic.firstDose == null && (
          <p className={`rounded-lg px-2 py-1 text-xs font-semibold ${now > b.antibiotic.dueAt ? "bg-[var(--g4)] text-white" : "bg-surface-3 text-ink"}`}>
            Antibiotic within {b.antibiotic.hours} h (NICE): {now > b.antibiotic.dueAt ? `${dur(now - b.antibiotic.dueAt)} overdue` : `${dur(b.antibiotic.dueAt - now)} left`}
          </p>
        )}
        {b.antibiotic?.cultureWarning && <p className="rounded-lg bg-[var(--g3-bg)] px-2 py-1 text-xs font-semibold text-[var(--g3-ink)]">⚠ {b.antibiotic.cultureWarning}</p>}

        <div>
          <p className="mb-0.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Latest labs</p>
          <LatestLabs labs={b.labs} now={now} compact />
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-2 text-xs">
          <span className={b.overdue ? "font-bold text-ink" : "text-ink-3"}>
            {b.overdue ? "⏱ Round overdue · " : "Obs "}
            {ago(b.lastRoundAt, now)} · next due {clock(b.nextDueAt)}
          </span>
          {b.openAlert && (
            <span className="ml-auto flex items-center gap-1.5">
              <AckButton alertId={b.openAlert.id} onDone={onDone} />
              <DismissButton alertId={b.openAlert.id} onDone={onDone} />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

function Vital({ k, v, s, masked }: { k: string; v: string; s: number; masked?: string | null }) {
  const g = s >= 3 ? 4 : s === 2 ? 3 : s;
  return (
    <div className={`rounded-md px-1 py-0.5 ${masked ? "opacity-50" : ""}`} style={s > 0 && !masked ? { background: `var(--g${g}-bg)` } : undefined} title={masked ?? (s ? `NEWS2 +${s}` : undefined)}>
      <dt className="text-[10px] text-ink-3">
        {k}
        {masked && " (masked)"}
      </dt>
      <dd className="font-semibold" style={s > 0 && !masked ? { color: `var(--g${g}-ink)` } : undefined}>
        <Num v={v} />
      </dd>
    </div>
  );
}
