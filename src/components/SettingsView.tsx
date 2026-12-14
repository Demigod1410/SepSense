"use client";
import Link from "next/link";
import { SETTING_INFO, type Settings } from "@/lib/settings";
import { notify } from "./toast";
import { btnPrimary, Card, inputCls, PageHeader, Skeleton } from "./ui";
import { send, usePoll } from "./usePoll";

interface SD {
  settings: Settings;
  defaults: Settings;
}

export function SettingsView() {
  const { data, reload } = usePoll<SD>("/api/settings", 60000);
  if (!data) return <Skeleton className="h-96" />;
  const s = data.settings;
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="Settings"
        subtitle={
          <>
            Every value on this page is a <b>design choice, to be tuned in silent pilot</b> (first on MIMIC-IV, then on local records with ethics approval). None is a clinical threshold: the published NEWS2, NICE NG253, SIRS, qSOFA, SOFA and KDIGO thresholds are fixed in the engine and listed on{" "}
            <Link className="underline" href="/about">
              About the criteria
            </Link>
            . Changing a setting needs an admin login and is written to the audit log.
          </>
        }
      />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const patch: Record<string, unknown> = { cusumSigma: {} };
          for (const [k, v] of f.entries()) {
            if (k.startsWith("sigma.")) (patch.cusumSigma as Record<string, number>)[k.slice(6)] = Number(v);
            else patch[k] = k === "hospitalName" ? v : Number(v);
          }
          try {
            await send("/api/settings", "PATCH", patch);
            notify("Settings saved; grades and flags recalculate on the next refresh");
            reload();
          } catch {}
        }}
        className="space-y-4"
      >
        <Card title="Trend detection (Prompt 12)" subtitle="Design choice, to be tuned in silent pilot">
          <div className="grid gap-3 sm:grid-cols-3">
            {(["slopeWindow", "cusumK", "cusumH"] as const).map((k) => (
              <Field key={k} k={k} v={s[k]} def={data.defaults[k]} />
            ))}
          </div>
          <p className="mt-3 mb-1 text-xs font-semibold text-ink-2">CUSUM σ (expected variation per reading) and width of the baseline band on charts</p>
          <div className="grid gap-2 sm:grid-cols-5">
            {(Object.keys(s.cusumSigma) as (keyof Settings["cusumSigma"])[]).map((k) => (
              <label key={k}>
                <span className="text-xs text-ink-2">{k.toUpperCase()}</span>
                <input name={`sigma.${k}`} defaultValue={s.cusumSigma[k]} className={inputCls} inputMode="decimal" />
              </label>
            ))}
          </div>
        </Card>
        <Card title="Rounds, masking, monitors and labs" subtitle="Design choice, to be tuned in silent pilot">
          <div className="grid gap-3 sm:grid-cols-3">
            {(["lowBandRoundHours", "antipyreticHours", "monitorStoreMinutes", "staleLabHours", "demoRoundHours"] as const).map((k) => (
              <Field key={k} k={k} v={s[k]} def={data.defaults[k]} />
            ))}
          </div>
        </Card>
        <Card title="Home calls (Prompt 7)" subtitle="Design choice to reduce false alarms from movement or a loose band; the clinical thresholds are NICE's">
          <div className="grid gap-3 sm:grid-cols-3">
            {(["homeVisitHours", "homeComeNowConsecutive", "callbackMinutes"] as const).map((k) => (
              <Field key={k} k={k} v={s[k]} def={data.defaults[k]} />
            ))}
            <label className="sm:col-span-3">
              <span className="text-xs font-medium text-ink-2">Hospital name (used in call scripts and Fast GCS orientation)</span>
              <input name="hospitalName" defaultValue={s.hospitalName} className={inputCls} />
            </label>
          </div>
        </Card>
        <button className={btnPrimary}>Save settings (admin)</button>
      </form>
    </div>
  );
}

function Field({ k, v, def }: { k: keyof typeof SETTING_INFO; v: number; def: number }) {
  const info = SETTING_INFO[k];
  return (
    <label className="rounded-xl border border-dashed border-line-strong p-3">
      <span className="flex items-center justify-between text-sm font-semibold">
        {info.label}
        <span className="rounded bg-[var(--g1-bg)] px-1.5 text-[10px] font-bold text-[var(--g1-ink)] uppercase">design choice</span>
      </span>
      <span className="mt-1 flex items-center gap-2">
        <input name={k} defaultValue={v} inputMode="decimal" className={inputCls} />
        <span className="text-xs text-ink-3">{info.unit}</span>
      </span>
      <span className="mt-1 block text-xs text-ink-3">
        {info.why} Default {def}.
      </span>
    </label>
  );
}
