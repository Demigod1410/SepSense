import { SOURCES } from "@/lib/sources";
import { Card, PageHeader } from "./ui";

const CRITERIA: { id: string; name: string; used: string }[] = [
  { id: "news2", name: "NEWS2 (RCP 2017)", used: "Core of the grade: totals 1–4 Watch, 5–6 and a single red parameter feed Pre-sepsis, ≥7 Sepsis (likely). Observation frequency (12 h / 4 h / 1 h / 30 min) sets overdue rounds and the trend horizon." },
  { id: "nice", name: "NICE NG253 risk criteria", used: "Moderate-to-high (RR 21–24, HR 91–130 or new arrhythmia, SBP 91–100, no urine 12–18 h, wound signs) and high risk (RR ≥25, HR >130, SBP ≤90 or >40 below normal, new confusion, no urine ≥18 h, mottled skin or non-blanching rash, new oxygen need, temperature <36 °C). Lactate >2 = hypoperfusion. Antibiotic countdown 1 / 3 / 6 h. Home community criteria." },
  { id: "sirs", name: "SIRS (Bone 1992, Sepsis-1)", used: "Temperature >38 or <36 °C, HR >90, RR >20, WBC >12 or <4 when a CBC from the last 24 h exists. Two or more = Grade 2; with suspected infection = Pre-sepsis." },
  { id: "qsofa", name: "qSOFA", used: "RR ≥22, SBP ≤100, altered mentation (GCS <15). Supporting flag only: 1 point = Watch; ≥2 with suspected infection = Sepsis (likely). Never used alone (Surviving Sepsis 2021)." },
  { id: "sepsis3", name: "Sepsis-3 (SOFA)", used: "Suspected infection + SOFA rise ≥2 from baseline = Sepsis (confirmed). Baseline = earliest value this admission, or 0. Septic shock = vasopressor for MAP ≥65 and lactate >2." },
  { id: "kdigo", name: "KDIGO AKI", used: "Creatinine up ≥0.3 mg/dL in 48 h or ≥1.5× baseline, or urine <0.5 mL/kg/h for 6 h. Moves Pre-sepsis to Sepsis (likely)." },
  { id: "berger", name: "Shock index (Berger 2013)", used: "HR ÷ SBP ≥0.7 abnormal (Watch); ≥1.0 most specific." },
  { id: "cdcSsi", name: "CDC NHSN superficial SSI", used: "Wound pus or opening (criterion a); positive aseptic wound culture (criterion b)." },
  { id: "ssc2021", name: "Surviving Sepsis Campaign 2021", used: "qSOFA not alone; lactate; capillary refill during resuscitation; Hour-1 bundle cultures before antibiotics." },
];

export function AboutView() {
  const groups = [...new Set(SOURCES.map((s) => s.group))];
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader
        title="About the criteria"
        subtitle="Every grade comes only from published criteria. Trends never set or lower a grade; they only make a check come sooner. A negative culture never lowers a grade. The team's own Trajectory Score, the 'PCT doubles in 24 h' and 'CRP up 50%' rules and the post-op CRP halving rule were removed in v2."
      />
      <Card title="Criteria used by the engine">
        <div className="space-y-3">
          {CRITERIA.map((c) => {
            const src = SOURCES.find((s) => s.id === c.id);
            return (
              <div key={c.id} className="border-t border-line pt-2 first:border-0 first:pt-0">
                <h3 className="font-semibold">{c.name}</h3>
                <p className="text-sm text-ink-2">{c.used}</p>
                {src && (
                  <a href={src.url} target="_blank" rel="noreferrer" className="text-xs text-accent-ink underline">
                    {src.citation}
                  </a>
                )}
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="Patient grades">
        <table className="w-full text-sm">
          <tbody>
            {[
              ["0 Stable", "NEWS2 0, fewer than 2 SIRS signs, no NICE risk criterion", "Routine observations"],
              ["1 Watch", "NEWS2 1–4; one NICE moderate-to-high criterion; qSOFA 1; shock index ≥0.7; NEWS2 rising since the last observation", "Recheck within 4–6 h; look for a source"],
              ["2 SIRS", "2 or more SIRS signs", "Doctor decides whether infection is suspected"],
              ["3 Pre-sepsis", "Suspected infection AND 2+ SIRS, NEWS2 5–6, a single red parameter, or any NICE moderate-to-high criterion", "Send sepsis bloods and cultures now; doctor within 1 h; antibiotics within 3 h"],
              ["4 Sepsis (likely)", "Suspected infection AND NEWS2 ≥7, any NICE high-risk criterion, qSOFA ≥2, lactate >2 or AKI", "Sepsis care now; antibiotics within 1 h"],
              ["4 Sepsis (confirmed)", "Suspected infection AND SOFA rise ≥2 once labs are in", "Label: confirmed (Sepsis-3)"],
              ["5 Septic shock", "Vasopressor to keep MAP ≥65 AND lactate >2", "Critical care team now"],
            ].map(([g, r, a]) => (
              <tr key={g} className="border-t border-line align-top">
                <td className="py-1.5 pr-3 font-semibold whitespace-nowrap">{g}</td>
                <td className="pr-3">{r}</td>
                <td className="text-ink-2">{a}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {groups.map((g) => (
        <Card key={g} title={`Sources: ${g}`}>
          <ul className="space-y-2 text-sm">
            {SOURCES.filter((s) => s.group === g).map((s) => (
              <li key={s.id} id={s.id} className="scroll-mt-24 rounded-lg p-1 target:bg-[var(--accent-soft)]">
                <span className="text-xs font-semibold text-ink-3">{s.topic}</span>
                <br />
                <a href={s.url} target="_blank" rel="noreferrer" className="text-accent-ink underline">
                  {s.citation}
                </a>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <p className="text-xs text-ink-3">
        NICE replaced NG51 with NG253 in November 2025, and a draft update was out for consultation in June 2026; recheck the NICE page before citing exact wording. Links marked as searches open a PubMed search for the cited title.
      </p>
    </div>
  );
}
