"use client";
import Link from "next/link";
import { useState } from "react";
import type { Criterion } from "@/lib/grading";
import type { CultureSite, LabKey } from "@/lib/types";
import { clock, dateTime, dur } from "./format";
import { notify } from "./toast";
import { send } from "./usePoll";

export const SOURCE_LABEL: Record<string, string> = {
  news2: "NEWS2", nice: "NICE NG253", niceFlow: "NICE NG253", sirs: "SIRS", qsofa: "qSOFA", sepsis3: "Sepsis-3", kdigo: "KDIGO", berger: "Berger 2013",
  cdcSsi: "CDC NHSN", finnishNews: "NEWS trend study", cusum: "CUSUM", galicier: "Galicier 1985", crpSpine: "Eur Spine J 2021", saps: "SAPS trial",
  ssc2021: "Surviving Sepsis 2021", churpek: "Churpek 2016",
};

export function SourceLink({ id }: { id: string }) {
  return (
    <Link href={`/about#${id}`} className="rounded bg-surface-3 px-1 text-[10px] font-semibold whitespace-nowrap text-ink-2 hover:text-accent-ink" title="About the criteria">
      {SOURCE_LABEL[id] ?? id}
    </Link>
  );
}

export function CriteriaList({ items, max }: { items: Criterion[]; max?: number }) {
  const shown = max ? items.slice(0, max) : items;
  if (!items.length) return <p className="text-xs text-ink-3">No criterion met.</p>;
  return (
    <ul className="space-y-1 text-[13px] leading-snug">
      {shown.map((c) => (
        <li key={c.text} className="flex items-start gap-1.5">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-3" />
          <span className="flex-1">{c.text}</span>
          <SourceLink id={c.source} />
        </li>
      ))}
      {max && items.length > max && <li className="pl-3 text-xs text-ink-3">+{items.length - max} more</li>}
    </ul>
  );
}

// ------------------------------------------------------------------ bloods and cultures (PDF "Lab results", "Cultures by suspected source")

export const BLOODS_PANEL = [
  "Venous blood gas with lactate and glucose",
  "Blood cultures: at least 2 sets (aerobic + anaerobic), before antibiotics",
  "Clotting screen",
  "Full blood count (platelets, WBC)",
  "Creatinine",
  "Bilirubin",
  "PaO₂/FiO₂ if an arterial gas is done",
];

export const SOURCE_SAMPLES: Record<Exclude<CultureSite, "blood">, { label: string; sample: string }> = {
  urine: { label: "Urine (catheter, burning, cloudy urine)", sample: "Urine culture; from a catheter take it from the sampling port, not the bag" },
  wound: { label: "Surgical wound", sample: "Pus, aspirate or swab from the incision, taken aseptically (CDC SSI criterion b)" },
  sputum: { label: "Chest", sample: "Sputum or tracheal aspirate" },
  drain: { label: "Abdominal drain or collection", sample: "Drain fluid or aspirate" },
  line: { label: "IV line or catheter", sample: "Paired blood cultures (line and peripheral); line tip if removed" },
};

export interface BloodsState {
  flagAt: number;
  requestedAt: number | null;
  sentAt: number | null;
  resultsAt: number | null;
}

export function BloodsBanner({ pid, bloods, sources, now, onDone, compact }: { pid: string; bloods: BloodsState; sources: CultureSite[]; now: number; onDone: () => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const act = async (action: "requested" | "sent" | "results") => {
    setBusy(true);
    try {
      await send(`/api/patients/${pid}/bloods`, "POST", { action });
      notify(action === "requested" ? "Bloods requested" : action === "sent" ? "Sample sent" : "Results entered");
      onDone();
    } catch {
    } finally {
      setBusy(false);
    }
  };
  const steps: [("requested" | "sent" | "results"), string, number | null][] = [
    ["requested", "Requested", bloods.requestedAt],
    ["sent", "Sample sent", bloods.sentAt],
    ["results", "Results entered", bloods.resultsAt],
  ];
  const src = sources.filter((x): x is Exclude<CultureSite, "blood"> => x !== "blood");
  return (
    <div className="rounded-xl border-2 border-[var(--g3)] bg-[var(--g3-bg)] p-3" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-bold text-[var(--g3-ink)]">Send sepsis bloods now</p>
        <span className="tabular text-xs font-semibold text-[var(--g3-ink)]">Flag {dur(now - bloods.flagAt)} ago</span>
      </div>
      {compact ? (
        <p className="mt-1 text-xs text-ink-2">
          VBG (lactate, glucose), ≥2 blood culture sets, clotting, FBC, creatinine, bilirubin
          {src.length > 0 && <> + {src.map((s) => SOURCE_SAMPLES[s].label.split(" (")[0].toLowerCase()).join(", ")} culture</>}
          {src.length === 0 && <span className="text-[var(--g3-ink)]"> · pick suspected source on patient page</span>}
        </p>
      ) : (
        <div className="mt-2 grid gap-2 text-sm md:grid-cols-2">
          <ul className="list-disc space-y-0.5 pl-5">
            {BLOODS_PANEL.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <div>
            <p className="text-xs font-semibold text-ink-2">Source cultures</p>
            {src.length ? (
              <ul className="list-disc space-y-0.5 pl-5">
                {src.map((s) => (
                  <li key={s}>
                    <b>{SOURCE_SAMPLES[s].label}:</b> {SOURCE_SAMPLES[s].sample}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-2">Pick the suspected source(s) in the Cultures panel below.</p>
            )}
          </div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {steps.map(([k, l, t]) => (
          <button
            key={k}
            disabled={busy || t != null}
            onClick={() => act(k)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all active:scale-95 ${
              t != null ? "border-[var(--g0)] bg-[var(--g0-bg)] text-[var(--g0-ink)]" : "border-[var(--g3)] bg-surface text-[var(--g3-ink)] hover:bg-[var(--g3)] hover:text-white"
            }`}
          >
            {t != null ? `✓ ${l} ${clock(t)}` : l}
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ labs

export const LAB_META: Record<LabKey, { label: string; unit: string; graded: boolean }> = {
  lactate: { label: "Lactate", unit: "mmol/L", graded: true },
  glucose: { label: "Glucose", unit: "mmol/L", graded: false },
  wbc: { label: "WBC", unit: "×10³/µL", graded: true },
  platelets: { label: "Platelets", unit: "×10³/µL", graded: true },
  creatinine: { label: "Creatinine", unit: "mg/dL", graded: true },
  bilirubin: { label: "Bilirubin", unit: "mg/dL", graded: true },
  pf: { label: "PaO₂/FiO₂", unit: "mmHg", graded: true },
  crp: { label: "CRP", unit: "mg/L", graded: false },
  pct: { label: "PCT", unit: "ng/mL", graded: false },
};

export function LatestLabs({ labs, now, staleH = 24, compact }: { labs: Partial<Record<LabKey, { v: number; t: number }>>; now: number; staleH?: number; compact?: boolean }) {
  const keys = (Object.keys(LAB_META) as LabKey[]).filter((k) => labs[k]);
  if (!keys.length) return <p className="text-xs text-ink-3">No lab results on record.</p>;
  return (
    <div className={compact ? "flex flex-wrap gap-1" : "grid grid-cols-2 gap-1.5 sm:grid-cols-3"}>
      {keys.map((k) => {
        const l = labs[k]!;
        const stale = now - l.t > staleH * 3600_000;
        return (
          <div
            key={k}
            className={`rounded-md border border-line px-1.5 py-0.5 text-[11px] ${stale ? "opacity-50" : "bg-surface-2"}`}
            title={stale ? `Older than ${staleH} h: may be out of date` : undefined}
          >
            <span className="text-ink-3">{LAB_META[k].label}</span> <b className="tabular">{l.v}</b>
            {!compact && <span className="text-ink-3"> {LAB_META[k].unit}</span>}
            <span className="block text-[10px] text-ink-3">
              {dateTime(l.t)}
              {stale && " · old"}
              {!LAB_META[k].graded && " · not graded"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ alerts

export function AckButton({ alertId, onDone }: { alertId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setBusy(true);
        try {
          await send(`/api/alerts/${alertId}/ack`, "POST");
          notify("Alert acknowledged (doctor review time recorded)");
          onDone();
        } catch {
        } finally {
          setBusy(false);
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg bg-[var(--g4)] px-2.5 py-1 text-xs font-semibold text-white shadow-card transition-all hover:brightness-110 active:scale-95 disabled:opacity-50"
    >
      ✓ {busy ? "Saving…" : "Acknowledge"}
    </button>
  );
}

export function DismissButton({ alertId, onDone }: { alertId: string; onDone: () => void }) {
  return (
    <button
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const reason = window.prompt("Reason for dismissing this alert (recorded as a balancing measure):", "Already under review");
        if (reason == null) return;
        try {
          await send(`/api/alerts/${alertId}/dismiss`, "POST", { reason });
          notify("Alert dismissed with reason");
          onDone();
        } catch {}
      }}
      className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-2 hover:text-ink"
    >
      Dismiss
    </button>
  );
}

export function UnconfirmedBox({ pid, items, onDone }: { pid: string; items: { obsId: string; t: number; params: { key: string; value: number }[] }[]; onDone: () => void }) {
  if (!items.length) return null;
  const NAME: Record<string, string> = { hr: "HR", rr: "RR", sbp: "SBP", spo2: "SpO₂", temp: "Temp" };
  const act = async (obsId: string, accept: boolean) => {
    try {
      await send(`/api/patients/${pid}/observations/${obsId}/confirm`, "POST", { accept });
      notify(accept ? "Monitor value confirmed" : "Monitor value rejected (e.g. probe off)");
      onDone();
    } catch {}
  };
  return (
    <div className="space-y-1" onClick={(e) => e.stopPropagation()}>
      {items.map((u) => (
        <div key={u.obsId} className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[var(--g3)] bg-[var(--g3-bg)] px-2 py-1 text-xs">
          <span className="font-semibold text-[var(--g3-ink)]">
            Unconfirmed monitor value: {u.params.map((p) => `${NAME[p.key] ?? p.key} ${p.value}`).join(", ")} at {clock(u.t)}
          </span>
          <span className="ml-auto flex gap-1">
            <button onClick={() => act(u.obsId, true)} className="rounded-md bg-ink px-2 py-0.5 font-semibold text-surface">
              Confirm
            </button>
            <button onClick={() => act(u.obsId, false)} className="rounded-md border border-line bg-surface px-2 py-0.5">
              Reject
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}
