"use client";
import Link from "next/link";
import type { CallLog, HomeFlag, HomePatient } from "@/lib/home";
import { dateTime, dur } from "./format";
import { notify } from "./toast";
import { btnPrimary, btnSecondary, Card, PageHeader, SectionLabel, Skeleton, stagger } from "./ui";
import { send, usePoll } from "./usePoll";

interface HS {
  patient: HomePatient;
  flag: HomeFlag;
  reasons: string[];
  wound: "healing" | "possible" | "likely";
  latest: HomePatient["readings"][number] | null;
  calls: (CallLog & { callbackNeeded: boolean })[];
  now: number;
  settings: { homeVisitHours: number; homeComeNowConsecutive: number; callbackMinutes: number };
}
interface HomeData {
  patients: HS[];
  trainingSet: { photoId: string; homeId: string; grade: string; category: string; t: number; postOpDay: number; by: string }[];
}

export const FLAG_STYLE: Record<HomeFlag, { label: string; color: string; bg: string }> = {
  none: { label: "No flag", color: "var(--g0-ink)", bg: "var(--g0-bg)" },
  watch: { label: "Watch", color: "var(--g1-ink)", bg: "var(--g1-bg)" },
  "visit-today": { label: "Visit today", color: "var(--g3-ink)", bg: "var(--g3-bg)" },
  "come-now": { label: "Come now", color: "#fff", bg: "var(--g5)" },
};
const LANG = { en: "English", hi: "Hindi", mr: "Marathi" } as const;
const SPEECH = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" } as const;

export function HomeStaff() {
  const { data, reload } = usePoll<HomeData>("/api/home", 5000);
  if (!data) return <Skeleton className="h-96" />;
  const order: HomeFlag[] = ["come-now", "visit-today", "watch", "none"];
  const pts = [...data.patients].sort((a, b) => order.indexOf(a.flag) - order.indexOf(b.flag));
  const photos = data.patients.flatMap((h) => h.patient.photos.map((ph) => ({ ...ph, h })));
  const toReview = photos.filter((p) => !p.review).sort((a, b) => Number(b.fromAnswers !== "healing") - Number(a.fromAnswers !== "healing"));

  const simulate = async (id: string, pattern: string) => {
    await send(`/api/home/${id}/simulate`, "POST", { pattern });
    notify(`Wristband reading posted (${pattern})`, "info");
    reload();
  };
  const confirm = async (cid: string) => {
    await send(`/api/home/calls/${cid}/confirm`, "POST");
    notify("Patient pressed 1: call confirmed");
    reload();
  };
  const review = async (pid: string, category: string) => {
    await send(`/api/home/photos/${pid}/review`, "POST", { category });
    notify(`Photo reviewed: ${category}`);
    reload();
  };
  const play = (c: CallLog) => {
    try {
      const u = new SpeechSynthesisUtterance(c.script);
      u.lang = SPEECH[c.language];
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      notify("Speech is not available in this browser", "info");
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Home: discharged surgical patients"
        subtitle={`NICE NG253 community criteria. Visit today = moderate-to-high criterion in all readings over ${data.patients[0]?.settings.homeVisitHours ?? 2} h or wound "likely infection"; Come now = high-risk criterion in ${data.patients[0]?.settings.homeComeNowConsecutive ?? 2} consecutive readings. Calls use a MOCK provider: nothing is dialled.`}
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {pts.map((h, i) => {
          const p = h.patient;
          const f = FLAG_STYLE[h.flag];
          return (
            <section id={p.id} key={p.id} style={stagger(i)} className={`animate-in rounded-2xl border bg-surface p-4 shadow-card ${h.flag === "come-now" ? "alarm border-[var(--g5)]" : "border-line"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">
                    {p.name} <span className="text-base font-normal text-ink-3">· {p.age}{p.sex}</span>
                  </h2>
                  <p className="text-xs text-ink-2">
                    {p.procedure} · surgery {dateTime(p.surgeryAt)} · discharged {dateTime(p.dischargedAt)}
                  </p>
                  <p className="text-xs text-ink-3">
                    {LANG[p.language]} · {p.phone} (fictional) · {p.wristbandId ? `wristband ${p.wristbandId} (tier ${p.tier})` : "phone only (tier 1)"}
                  </p>
                </div>
                <span className="rounded-full px-3 py-1 text-sm font-bold" style={{ color: f.color, background: f.bg }}>
                  {f.label}
                </span>
              </div>
              {h.reasons.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {h.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex flex-wrap gap-3 text-sm">
                <span>
                  Wound: <b>{h.wound === "likely" ? "Likely infection" : h.wound === "possible" ? "Possible infection" : "Healing"}</b>
                </span>
                {h.latest && (
                  <span className="tabular text-ink-2">
                    Latest band {dur(h.now - h.latest.t)} ago: HR {h.latest.hr ?? "–"} · SpO₂ {h.latest.spo2 ?? "–"} · T {h.latest.temp ?? "–"}
                    {h.latest.rr ? ` · RR ${h.latest.rr}` : ""}
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-ink-3">Simulate wristband:</span>
                <button className={btnSecondary} onClick={() => simulate(p.id, "normal")}>
                  normal
                </button>
                <button className={btnSecondary} onClick={() => simulate(p.id, "moderate")}>
                  moderate
                </button>
                <button className={btnSecondary} onClick={() => simulate(p.id, "high")}>
                  high risk
                </button>
                <Link href={`/p/${p.id}`} className="ml-auto text-xs font-semibold text-accent-ink underline">
                  Open patient phone page ↗
                </Link>
              </div>
              {h.calls.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-line pt-3">
                  {h.calls.slice(0, 2).map((c) => (
                    <div key={c.id} className="rounded-xl bg-surface-2 p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{c.flag === "come-now" ? "Come now" : "Visit today"} call</b>
                        <span className="text-xs text-ink-3">
                          {dateTime(c.t)} · {LANG[c.language]} · provider: {c.provider}
                        </span>
                        {c.status === "confirmed" ? (
                          <span className="ml-auto rounded-md bg-[var(--g0-bg)] px-2 py-0.5 text-xs font-bold text-[var(--g0-ink)]">Pressed 1 at {dateTime(c.confirmedAt!)}</span>
                        ) : c.callbackNeeded ? (
                          <span className="ml-auto rounded-md bg-[var(--g4)] px-2 py-0.5 text-xs font-bold text-white">Nurse call-back needed</span>
                        ) : (
                          <span className="ml-auto text-xs font-semibold text-[var(--g3-ink)]">Ringing · waiting for 1</span>
                        )}
                      </div>
                      <p className="mt-1 leading-relaxed" lang={c.language}>
                        “{c.script}”
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <button className={btnSecondary} onClick={() => play(c)}>
                          ▶ Play script
                        </button>
                        {c.status !== "confirmed" && (
                          <button className={btnSecondary} onClick={() => confirm(c.id)}>
                            Simulate: patient pressed 1
                          </button>
                        )}
                      </div>
                      {c.sms && <p className="mt-1 text-[11px] text-ink-3">{c.sms}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <SectionLabel count={toReview.length}>Wound photos for staff review</SectionLabel>
      <p className="-mt-2 text-sm text-ink-2">A nurse or doctor reviews flagged photos; the website does not diagnose from the photo. A review can raise a flag but never clears one from vitals or questions.</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {photos
          .sort((a, b) => Number(!!a.review) - Number(!!b.review))
          .map((ph) => (
            <Card key={ph.id} pad={false} className="overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ph.dataUrl} alt={`Wound photo of ${ph.h.patient.name} (fictional illustration)`} className="aspect-[4/3] w-full bg-surface-3 object-contain" />
              <div className="space-y-2 p-3 text-sm">
                <div className="flex justify-between">
                  <b>{ph.h.patient.name}</b>
                  <span className="text-xs text-ink-3">{dateTime(ph.t)}</span>
                </div>
                <p className="text-xs text-ink-2">
                  From answers: <b>{ph.fromAnswers}</b>
                  {ph.review && (
                    <>
                      {" "}
                      · reviewed by {ph.review.by}: <b>{ph.review.category}</b>
                      {ph.review.southampton && ` (Southampton ${ph.review.southampton})`}
                    </>
                  )}
                  {ph.redness && ` · redness ${ph.redness.cm} cm`}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(["healing", "possible", "likely"] as const).map((c) => (
                    <button key={c} className={ph.review?.category === c ? btnPrimary : btnSecondary} onClick={() => review(ph.id, c)}>
                      {c === "healing" ? "Healing" : c === "possible" ? "Possible infection" : "Likely infection"}
                    </button>
                  ))}
                </div>
                <Link href={`/home/review/${ph.id}`} className="block text-xs font-semibold text-accent-ink underline">
                  Measure redness + Southampton grade (AI-assisted, staff confirmed) →
                </Link>
              </div>
            </Card>
          ))}
      </div>

      <Card title="Training dataset (graded photos with consent)" subtitle="Saved only when the consent box was ticked. Phase 2 model training data; no trained model is claimed.">
        {data.trainingSet.length === 0 ? (
          <p className="text-sm text-ink-2">No graded photos yet. Grade one on the Southampton screen.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr>
                <th className="py-1 font-medium">Photo</th>
                <th className="font-medium">Grade</th>
                <th className="font-medium">Category</th>
                <th className="font-medium">Date</th>
                <th className="font-medium">Post-op day</th>
                <th className="font-medium">Graded by</th>
              </tr>
            </thead>
            <tbody>
              {data.trainingSet.map((t) => (
                <tr key={t.photoId} className="border-t border-line">
                  <td className="py-1 font-mono text-xs">{t.photoId}</td>
                  <td>{t.grade}</td>
                  <td>{t.category}</td>
                  <td>{dateTime(t.t)}</td>
                  <td>{t.postOpDay}</td>
                  <td>{t.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-xs text-ink-3">
        Wristband API: <code>POST /api/wristband/ingest</code> {"{wristbandId, hr, spo2, temp, rr?}"}. See Devices. Provider: set <code>CALL_PROVIDER=exotel|twilio</code> with keys to switch from the mock (adapters are stubs in this prototype). <Link className="underline" href="/settings">Settings</Link> holds X hours and call-back time.
      </p>
    </div>
  );
}
