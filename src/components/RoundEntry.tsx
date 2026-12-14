"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { news2 } from "@/lib/news2";
import type { Acvpu } from "@/lib/types";
import { implausible } from "@/lib/validate";
import type { wardView } from "@/lib/views";
import { clock } from "./format";
import { GradeIcon } from "./grade";
import { notify } from "./toast";
import { btnPrimary, Card, PageHeader } from "./ui";
import { ApiError, send, usePoll } from "./usePoll";

type WardData = ReturnType<typeof wardView>;
interface Queued {
  pid: string;
  bed: string;
  body: Record<string, unknown>;
}
const QKEY = "sa_round_queue";
const readQ = (): Queued[] => {
  try {
    return JSON.parse(localStorage.getItem(QKEY) ?? "[]");
  } catch {
    return [];
  }
};
const writeQ = (q: Queued[]) => {
  try {
    localStorage.setItem(QKEY, JSON.stringify(q));
  } catch {}
};

const FIELDS = [
  { k: "hr", label: "Heart rate", unit: "/min" },
  { k: "rr", label: "Resp. rate", unit: "/min" },
  { k: "sbp", label: "Systolic BP", unit: "mmHg" },
  { k: "dbp", label: "Diastolic BP", unit: "mmHg" },
  { k: "spo2", label: "SpO₂", unit: "%" },
  { k: "temp", label: "Temperature", unit: "°C" },
  { k: "urineMl", label: "Urine since last round", unit: "mL" },
] as const;

export function RoundEntry() {
  const router = useRouter();
  const params = useSearchParams();
  const pid = params.get("bed");
  const { data, reload } = usePoll<WardData>("/api/wards", 10000);
  const [me, setMe] = useState<{ name: string; role: string } | null | undefined>(undefined);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [o2, setO2] = useState<string>("0");
  const [acvpu, setAcvpu] = useState<Acvpu>("A");
  const [irregular, setIrregular] = useState(false);
  const [queue, setQueue] = useState<Queued[]>(() => (typeof window === "undefined" ? [] : readQ()));
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth").then((r) => r.json()).then((j) => setMe(j.user)).catch(() => setMe(null));
    const flush = async () => {
      const q = readQ();
      const left: Queued[] = [];
      for (const it of q) {
        try {
          await send(`/api/patients/${it.pid}/observations`, "POST", { ...it.body, syncedLate: true }, { quiet: true });
        } catch (e) {
          if (!(e instanceof ApiError)) left.push(it); // still offline
        }
      }
      writeQ(left);
      setQueue(left);
      if (q.length && left.length < q.length) notify(`${q.length - left.length} queued round(s) synced`);
    };
    window.addEventListener("online", flush);
    void flush();
    return () => window.removeEventListener("online", flush);
  }, []);

  const bed = data?.beds.find((b) => b.id === pid);
  const num = (k: string) => (vals[k] == null || vals[k] === "" ? undefined : Number(vals[k]));
  const live = useMemo(() => news2({ rr: num("rr"), spo2: num("spo2"), onOxygen: Number(o2) > 0, temp: num("temp"), sbp: num("sbp"), hr: num("hr"), consciousness: acvpu }), [vals, o2, acvpu]); // eslint-disable-line react-hooks/exhaustive-deps

  if (me === null)
    return (
      <Card title="Log in to enter a round" className="mx-auto max-w-md">
        <p className="mb-3 text-sm text-ink-2">Time and nurse name are added to every reading automatically, so a personal login is needed.</p>
        <Link href="/login?next=/round" className={btnPrimary}>
          Log in
        </Link>
      </Card>
    );

  if (!pid || !bed) {
    return (
      <div className="space-y-4">
        <PageHeader title="Enter round" subtitle={`Pick the bed. Logged in as ${me?.name ?? "…"}. Grey = round overdue under the NEWS2 schedule.`} />
        {queue.length > 0 && <p className="rounded-xl bg-[var(--g1-bg)] px-3 py-2 text-sm font-semibold text-[var(--g1-ink)]">{queue.length} round(s) not yet synced: they will be sent when the connection returns.</p>}
        {data?.wards.map((w) => (
          <section key={w.id}>
            <h2 className="mb-2 font-semibold">{w.name}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {data.beds
                .filter((b) => b.ward === w.id)
                .sort((a, b) => a.bed.localeCompare(b.bed))
                .map((b) => (
                  <button
                    key={b.id}
                    onClick={() => router.push(`/round?bed=${b.id}`)}
                    className={`rounded-2xl border p-3 text-left shadow-card transition-transform active:scale-95 ${b.overdue ? "border-line-strong bg-surface-3" : "border-line bg-surface"}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-lg font-bold">{b.bed}</span>
                      {b.grade != null && <GradeIcon grade={b.grade} size={22} />}
                    </div>
                    <div className="truncate text-sm">{b.name}</div>
                    <div className={`text-xs ${b.overdue ? "font-bold" : "text-ink-3"}`}>{b.overdue ? `Overdue since ${clock(b.nextDueAt)}` : `Due ${clock(b.nextDueAt)}`}</div>
                  </button>
                ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const save = async () => {
    const body: Record<string, unknown> = { acvpu, o2Lpm: Number(o2) || 0, irregular };
    for (const f of FIELDS) if (num(f.k) != null) body[f.k] = num(f.k);
    const bad = implausible(body);
    if (bad.length) {
      if (!window.confirm(`Implausible value: ${bad.join(", ")}. Is this correct?`)) return;
      body.confirmImplausible = true;
    }
    body.t = data!.now; // simulated clock
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) throw new TypeError("offline");
      await send(`/api/patients/${pid}/observations`, "POST", body);
      const pv = await fetch(`/api/patients/${pid}`).then((r) => r.json());
      setResult(`Saved by ${me?.name} at ${clock(data!.now)} · NEWS2 ${pv.assessment.news2.total} · Grade ${pv.assessment.grade} ${pv.assessment.label}`);
      notify(`Saved · Grade ${pv.assessment.grade} ${pv.assessment.label}`);
      setVals({});
      reload();
    } catch (e) {
      if (e instanceof ApiError) return;
      const q = [...readQ(), { pid, bed: bed.bed, body }];
      writeQ(q);
      setQueue(q);
      notify("No connection: round kept on this tablet, not yet synced", "info");
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link href="/round" className="text-sm text-ink-3 hover:text-ink">
            ← Pick another bed
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight">
            <span className="font-mono">{bed.bed}</span> · {bed.name}
          </h1>
          <p className="text-sm text-ink-2">
            {bed.diagnosis} · nurse {me?.name ?? "…"} · time added automatically
          </p>
        </div>
        <div className="rounded-2xl border-2 px-5 py-2 text-center" style={{ borderColor: live.total >= 7 ? "var(--g4)" : live.total >= 5 || live.redParameter ? "var(--g3)" : live.total > 0 ? "var(--g1)" : "var(--g0)" }}>
          <div className="text-xs font-semibold text-ink-2">NEWS2 (live)</div>
          <div className="text-5xl font-bold tabular">{live.total}</div>
          <div className="text-xs text-ink-3">{live.missing.length ? `missing ${live.missing.join(", ")}` : live.redParameter ? "red parameter" : "complete"}</div>
        </div>
      </div>
      {queue.length > 0 && <p className="rounded-xl bg-[var(--g1-bg)] px-3 py-2 text-sm font-semibold text-[var(--g1-ink)]">{queue.length} round(s) not yet synced</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {FIELDS.map((f) => {
          const part = live.parts.find((p) => p.key === (f.k === "temp" ? "temp" : f.k));
          return (
            <label key={f.k} className="rounded-2xl border border-line bg-surface p-3 shadow-card">
              <span className="flex justify-between text-sm font-medium text-ink-2">
                {f.label}
                {part && part.score > 0 && <span className="rounded bg-[var(--g3-bg)] px-1.5 text-xs font-bold text-[var(--g3-ink)]">+{part.score}</span>}
              </span>
              <input
                inputMode="decimal"
                value={vals[f.k] ?? ""}
                onChange={(e) => setVals({ ...vals, [f.k]: e.target.value.replace(",", ".") })}
                className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-3 text-3xl font-semibold tabular outline-none focus:border-accent focus:ring-3 focus:ring-[var(--accent-soft)]"
              />
              <span className="text-xs text-ink-3">{f.unit}</span>
            </label>
          );
        })}
        <label className="rounded-2xl border border-line bg-surface p-3 shadow-card">
          <span className="text-sm font-medium text-ink-2">Oxygen</span>
          <select value={o2} onChange={(e) => setO2(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-3.5 text-xl font-semibold">
            <option value="0">Air</option>
            {[1, 2, 3, 4, 6, 8, 10, 15].map((l) => (
              <option key={l} value={l}>
                {l} L/min
              </option>
            ))}
          </select>
        </label>
      </div>
      <Card title="Consciousness (ACVPU)">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["A", "Alert"],
              ["C", "New confusion"],
              ["V", "Voice"],
              ["P", "Pain"],
              ["U", "Unresponsive"],
            ] as [Acvpu, string][]
          ).map(([k, l]) => (
            <button key={k} onClick={() => setAcvpu(k)} className={`rounded-xl border-2 px-4 py-3 text-lg font-semibold ${acvpu === k ? "border-accent bg-[var(--accent-soft)]" : "border-line"}`}>
              {k} · {l}
            </button>
          ))}
          <Link href={`/patients/${pid}/gcs`} className="rounded-xl border-2 border-dashed border-line-strong px-4 py-3 text-lg font-semibold">
            Fast GCS…
          </Link>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={irregular} onChange={(e) => setIrregular(e.target.checked)} className="h-5 w-5" /> New irregular rhythm
        </label>
      </Card>
      <button onClick={save} className={`${btnPrimary} w-full py-4 text-lg`}>
        Save round
      </button>
      {result && <p className="animate-in rounded-xl bg-[var(--g0-bg)] px-4 py-3 font-semibold text-[var(--g0-ink)]">{result}</p>}
    </div>
  );
}
