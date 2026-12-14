"use client";
import { useState } from "react";
import type { qualityView } from "@/lib/views";
import { dateTime } from "./format";
import { notify } from "./toast";
import { Card, Num, PageHeader, Skeleton, stagger } from "./ui";
import { send, usePoll } from "./usePoll";

type QV = ReturnType<typeof qualityView>;
const pct = (x: number | null) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const m = (x: number | null) => (x == null ? "–" : `${Math.round(x)} min`);

export function QualityView() {
  const [ward, setWard] = useState("all");
  const { data, reload } = usePoll<QV>(`/api/quality?ward=${ward}`, 15000);
  if (!data) return <Skeleton className="h-96" />;
  const b = data.balancing;
  const all = data.episodes;
  const med = (k: "flagToReview" | "flagToCultures" | "flagToAntibiotic") => {
    const xs = all.map((e) => e.times[k]).filter((x): x is number => x != null).sort((a, z) => a - z);
    return xs.length ? xs[Math.floor(xs.length / 2)] : null;
  };
  const withAbx = all.filter((e) => e.times.culturesBeforeAntibiotics != null);
  const before = withAbx.filter((e) => e.times.culturesBeforeAntibiotics).length;

  const toggleSilent = async (id: string, silent: boolean) => {
    try {
      await send(`/api/wards/${id}/silent`, "POST", { silent });
      notify(`Silent mode ${silent ? "on" : "off"}`);
      reload();
    } catch {}
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Quality and outcomes"
        subtitle="Every step is time-stamped, so the time from first flag to doctor review, cultures and antibiotics can be measured. Success is judged by these process and outcome measures, not alert accuracy alone. Fictional demo data."
        right={
          <div className="flex gap-2">
            <select value={ward} onChange={(e) => setWard(e.target.value)} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
              <option value="all">All wards</option>
              {data.wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <a href={`/api/quality/csv?ward=${ward}`} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-surface">
              Export CSV
            </a>
          </div>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi i={0} label="Median flag → doctor review" value={m(med("flagToReview"))} note={`${all.length} episodes`} />
        <Kpi i={1} label="Median flag → cultures sent" value={m(med("flagToCultures"))} note="first culture, any site" />
        <Kpi i={2} label="Median flag → first antibiotic" value={m(med("flagToAntibiotic"))} note="Seymour 2017: each hour matters" />
        <Kpi i={3} label="Blood cultures before antibiotics" value={pct(withAbx.length ? before / withAbx.length : null)} note={`${withAbx.length - before} episode(s) with cultures after antibiotics`} warn={withAbx.length - before > 0} />
      </div>

      <Card title="Silent mode (silent pilot)" subtitle="The engine calculates and stores flags but shows nothing to staff, so flag times can be compared with real events before going live. Admin only.">
        <div className="flex flex-wrap gap-3">
          {data.wards.map((w) => (
            <label key={w.id} className={`flex items-center gap-3 rounded-xl border px-4 py-2 ${w.silent ? "border-accent bg-[var(--accent-soft)]" : "border-line"}`}>
              <input type="checkbox" checked={w.silent} onChange={(e) => toggleSilent(w.id, e.target.checked)} className="h-5 w-5" />
              <span>
                <b>{w.name}</b>
                <span className="block text-xs text-ink-3">{w.silent ? "Silent: flags stored, hidden" : "Live: flags shown"}</span>
              </span>
            </label>
          ))}
        </div>
      </Card>

      <Card title="Per ward and month" pad={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular">
            <thead className="bg-surface-2 text-left text-[11px] tracking-wide text-ink-3 uppercase">
              <tr>
                {["Ward", "Month", "Episodes", "Flag→review", "Flag→cultures", "Flag→antibiotic", "Cultures before abx", "Cultures after abx", "Unplanned ICU", "Median LOS", "30-day readmit (SSI/sepsis)"].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.ward + r.month} className="border-t border-line">
                  <td className="px-3 py-1.5 capitalize">{r.ward}</td>
                  <td className="px-3">{r.month}</td>
                  <td className="px-3">{r.episodes}</td>
                  <td className="px-3">{m(r.medianFlagToReview)}</td>
                  <td className="px-3">{m(r.medianFlagToCultures)}</td>
                  <td className="px-3">{m(r.medianFlagToAntibiotic)}</td>
                  <td className="px-3">{pct(r.culturesBeforeAbxShare)}</td>
                  <td className={`px-3 ${r.culturesAfterAbx ? "font-semibold text-[var(--g3-ink)]" : ""}`}>{r.culturesAfterAbx}</td>
                  <td className="px-3">{r.icuTransfers}</td>
                  <td className="px-3">{r.medianLosDays == null ? "–" : `${r.medianLosDays} d`}</td>
                  <td className="px-3">{r.readmissions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Balancing measures" subtitle="Too many alerts lead to alerts being ignored; earlier flags must not mean more unneeded antibiotics.">
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <div className="text-xs text-ink-3">Alerts per nurse per shift</div>
            <div className="text-2xl font-semibold tabular">{b.alertsPerNursePerShift.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-xs text-ink-3">Alerts dismissed</div>
            <div className="text-2xl font-semibold tabular">{pct(b.dismissedShare)}</div>
            <ul className="text-xs text-ink-2">
              {Object.entries(b.dismissReasons).map(([r, n]) => (
                <li key={r}>
                  {r}: {n}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-xs text-ink-3">Antibiotic days per treated patient</div>
            <div className="text-2xl font-semibold tabular">{b.antibioticDaysPerPatient.toFixed(1)}</div>
          </div>
          <div>
            <div className="text-xs text-ink-3">Silent-mode flags stored</div>
            <div className="text-2xl font-semibold tabular">{b.silentFlags}</div>
          </div>
        </div>
      </Card>

      <Card title="Episodes and time stamps" pad={false} className="overflow-hidden">
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full text-xs tabular">
            <thead className="sticky top-0 bg-surface-2 text-left text-ink-3">
              <tr>
                {["Bed", "Patient", "First abnormal", "First flag", "Doctor review", "Cultures", "First antibiotic", "Times (min)", "Cultures before abx", "ICU / outcome"].map((h) => (
                  <th key={h} className="px-2 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {all.map((e) => (
                <tr key={e.id} className="border-t border-line">
                  <td className="px-2 py-1 font-mono">{e.bed}</td>
                  <td className="px-2">{e.name}</td>
                  <td className="px-2">{e.firstAbnormalAt ? dateTime(e.firstAbnormalAt) : "–"}</td>
                  <td className="px-2">
                    {e.firstFlagAt ? dateTime(e.firstFlagAt) : "–"} {e.firstFlagGrade != null && `(G${e.firstFlagGrade})`}
                  </td>
                  <td className="px-2">{e.doctorAckAt ? dateTime(e.doctorAckAt) : "–"}</td>
                  <td className="px-2">
                    {Object.entries(e.culturesSent)
                      .map(([s, t]) => `${s} ${dateTime(t as number).split(", ")[1] ?? ""}`)
                      .join(", ") || "–"}
                  </td>
                  <td className="px-2">{e.firstAntibioticAt ? dateTime(e.firstAntibioticAt) : "–"}</td>
                  <td className="px-2">
                    {e.times.flagToReview ?? "–"} / {e.times.flagToCultures ?? "–"} / {e.times.flagToAntibiotic ?? "–"}
                  </td>
                  <td className="px-2">{e.times.culturesBeforeAntibiotics == null ? "–" : e.times.culturesBeforeAntibiotics ? "yes" : <b className="text-[var(--g3-ink)]">⚠ after</b>}</td>
                  <td className="px-2">{[e.icuTransferAt && "ICU", e.deathAt && "died", e.dischargeAt && "discharged", e.readmit30d && `readmit ${e.readmit30d}`].filter(Boolean).join(", ") || "in hospital"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Kpi({ label, value, note, i, warn }: { label: string; value: string; note: string; i: number; warn?: boolean }) {
  return (
    <div className="animate-in relative overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card" style={stagger(i)}>
      <span className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{ background: warn ? "var(--g3)" : "var(--accent)" }} />
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="mt-1 text-3xl font-semibold tracking-tight">
        <Num v={value} />
      </div>
      <p className="mt-1 text-xs text-ink-3">{note}</p>
    </div>
  );
}
