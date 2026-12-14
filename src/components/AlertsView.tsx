"use client";
import Link from "next/link";
import type { alertsView } from "@/lib/views";
import { AckButton, DismissButton } from "./clinical";
import { clock, dateTime, dur } from "./format";
import { GradeIcon } from "./grade";
import { Card, LiveBadge, Num, PageHeader, SectionLabel, Skeleton, stagger } from "./ui";
import { usePoll } from "./usePoll";

type AV = ReturnType<typeof alertsView>;

export function AlertsView() {
  const { data, error, reload } = usePoll<AV>("/api/alerts", 5000);
  if (!data)
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-80" />
        <Skeleton className="h-64" />
      </div>
    );
  const open = data.alerts.filter((a) => !a.ackedAt && !a.dismissedAt);
  const done = data.alerts.filter((a) => a.ackedAt || a.dismissedAt);
  const resp = done.filter((a) => a.ackedAt).map((a) => Math.round((a.ackedAt! - a.createdAt) / 60000)).sort((x, y) => x - y);
  const median = resp.length ? resp[Math.floor(resp.length / 2)] : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alerts"
        subtitle="Raised when a patient's grade rises to 2 (SIRS) or above. The doctor acknowledges at the bedside; the time is recorded as the doctor review."
        right={<LiveBadge at={data.now} error={error} />}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat i={0} label="Open alerts" value={open.length} note={open.length ? "Awaiting doctor review" : "Target 0"} tone={open.length ? "var(--g4)" : "var(--g0)"} />
        <Stat i={1} label="Median flag → doctor review" value={median == null ? "–" : `${median} min`} note="Acknowledged alerts" tone="var(--accent)" />
        <Stat i={2} label="Dismissed (with reason)" value={done.filter((a) => a.dismissedAt).length} note="Balancing measure" tone="var(--ink-3)" />
        <Stat i={3} label="Silent-mode flags stored" value={data.silentCount} note="Hidden from staff" tone="var(--line-strong)" />
      </div>

      <section>
        <SectionLabel count={open.length} tone="var(--g4)">
          Open
        </SectionLabel>
        {open.length === 0 && <p className="rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-2">No open alerts.</p>}
        <div className="space-y-2">
          {open.map((a, i) => (
            <div key={a.id} style={stagger(i + 4)} className={`animate-in relative flex flex-wrap items-center gap-x-4 gap-y-2 overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card ${a.grade >= 4 ? "alarm" : ""}`}>
              <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: `var(--g${a.grade})` }} />
              <GradeIcon grade={a.grade} size={28} />
              <div className="min-w-60 flex-1">
                <Link href={`/patients/${a.patientId}`} className="font-semibold hover:text-accent-ink">
                  <span className="mr-1.5 rounded-md bg-surface-3 px-1.5 py-0.5 font-mono text-xs text-ink-2">{a.bed}</span>
                  {a.name}
                </Link>
                <span className="ml-2 text-sm text-ink-2">
                  {a.wardName} · Grade {a.fromGrade} → <b style={{ color: `var(--g${a.grade}-ink)` }}>{a.grade}</b> at {clock(a.createdAt)} · open {dur(data.now - a.createdAt)}
                </span>
                <p className="mt-0.5 line-clamp-1 text-xs text-ink-2">{a.reasons.join(" · ")}</p>
              </div>
              <AckButton alertId={a.id} onDone={reload} />
              <DismissButton alertId={a.id} onDone={reload} />
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionLabel count={done.length}>Acknowledged or dismissed</SectionLabel>
        <Card pad={false} className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular">
              <thead className="bg-surface-2 text-left text-[11px] font-medium tracking-wide text-ink-3 uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Raised</th>
                  <th className="px-2 font-medium">Bed</th>
                  <th className="px-2 font-medium">Grade</th>
                  <th className="px-2 font-medium">Outcome</th>
                  <th className="px-4 text-right font-medium">Response</th>
                </tr>
              </thead>
              <tbody>
                {done.map((a) => (
                  <tr key={a.id} className="border-t border-line hover:bg-surface-2">
                    <td className="px-4 py-2 whitespace-nowrap text-ink-2">{dateTime(a.createdAt)}</td>
                    <td className="px-2">
                      <Link className="font-medium hover:text-accent-ink" href={`/patients/${a.patientId}`}>
                        {a.bed}
                      </Link>
                    </td>
                    <td className="px-2">
                      <span className="inline-flex items-center gap-1.5">
                        <GradeIcon grade={a.grade} size={14} /> {a.fromGrade} → {a.grade}
                      </span>
                    </td>
                    <td className="px-2">{a.ackedAt ? `Acknowledged by ${a.ackedBy}` : `Dismissed: ${a.dismissReason}`}</td>
                    <td className="px-4 text-right">{dur((a.ackedAt ?? a.dismissedAt!) - a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>
    </div>
  );
}

function Stat({ label, value, note, tone, i }: { label: string; value: string | number; note: string; tone: string; i: number }) {
  return (
    <div className="animate-in relative overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card" style={stagger(i)}>
      <span className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{ background: tone }} />
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="mt-1 text-3xl font-semibold tracking-tight">
        <Num v={value} />
      </div>
      <p className="mt-1 text-xs text-ink-3">{note}</p>
    </div>
  );
}
