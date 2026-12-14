// Fictional demo data only (no real patients). Medical ward 8 beds, Surgical ward 6 beds, ICU 2 beds, 4 home patients.
// Ward patients cover test cases A–I of Prompt 2, the Prompt 12 trend cases and the key demo patient (M-08).
import type { HomeAnswers, HomePatient, HomeReading, WoundCategory } from "./home";
import type { Alert, Context, Episode, Grade, LabResult, Observation, Patient, WardId } from "./types";
import {
  addCulture,
  bloodsAction,
  defaultContext,
  evaluateHomePatient,
  giveAntibiotic,
  H,
  MIN,
  now,
  replay,
  updateCulture,
  ackAlert,
  USERS,
  type Store,
} from "./store";

const A = { rr: 16, hr: 78, sbp: 124, dbp: 76, temp: 36.8, spo2: 98, acvpu: "A" as const };

export function seedInto(s: Store) {
  const nurse = USERS[0];
  const doctor = USERS[2];
  const T = now(s);
  let rnd = 7;
  const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);

  function patient(id: string, ward: WardId, bed: string, d: Partial<Patient> & { name: string; age: number; sex: "M" | "F"; diagnosis: string }, ctx: Partial<Context> = {}, admittedHoursAgo = 48) {
    const p: Patient = {
      id,
      ward,
      bed,
      weightKg: 65,
      admittedAt: T - admittedHoursAgo * H,
      surgery: null,
      deviceId: null,
      baselineOverrides: {},
      sofaBaselineOverride: null,
      ...d,
      context: { ...defaultContext(), ...ctx },
    };
    s.patients.set(id, p);
    s.obs.set(id, []);
    s.labs.set(id, []);
    return p;
  }

  /** Nurse rounds every stepH hours, the last one lastAgoH ago. Each row is merged over the previous one. */
  function rounds(id: string, rows: Partial<Observation>[], lastAgoH: number, stepH = 8, source: Observation["source"] = "nurse") {
    let cur: Partial<Observation> = { ...A };
    const list = s.obs.get(id)!;
    rows.forEach((r, i) => {
      cur = { ...cur, ...r };
      const t = T - (lastAgoH + (rows.length - 1 - i) * stepH) * H;
      list.push({ ...(cur as Observation), id: `O${s.seq++}`, t, source, by: source === "monitor" ? "Monitor" : i % 2 ? USERS[1].name : nurse.name });
    });
    list.sort((a, b) => a.t - b.t);
  }

  function labs(id: string, rows: (Partial<LabResult> & { agoH: number })[]) {
    const list = s.labs.get(id)!;
    for (const { agoH, ...r } of rows) list.push({ ...r, id: `L${s.seq++}`, t: T - agoH * H, by: "Lab system" });
    list.sort((a, b) => a.t - b.t);
  }

  // ------------------------------------------------------------------ Medical ward (8 beds)
  patient("m1", "medical", "M-01", { name: "Kavita Joshi", age: 54, sex: "F", diagnosis: "Type 2 diabetes, foot ulcer review" });
  rounds("m1", [{}, {}, {}, {}, {}], 3); // Case A → Grade 0

  patient("m2", "medical", "M-02", { name: "Rajesh Patil", age: 67, sex: "M", diagnosis: "COPD, stable on air" });
  rounds("m2", [{}, {}, { hr: 88 }, { hr: 92 }, { hr: 96 }], 5); // Case B → Grade 1; round overdue (NEWS2 1 → 4 h)

  patient("m3", "medical", "M-03", { name: "Fatima Shaikh", age: 45, sex: "F", diagnosis: "Dengue fever under evaluation" });
  rounds("m3", [{}, {}, { temp: 37.9, hr: 92 }, { temp: 38.4, hr: 102, rr: 18 }], 1); // Case C → Grade 2 SIRS

  patient("m4", "medical", "M-04", { name: "Arjun Nair", age: 72, sex: "M", diagnosis: "Burning urine, long-term catheter" }, { infectionSuspected: true, suspectedSources: ["urine"], catheterised: false });
  rounds("m4", [{}, {}, { temp: 37.9, hr: 92 }, { temp: 38.4, hr: 102, rr: 18 }], 1.2); // Case D → Grade 3

  patient("m5", "medical", "M-05", { name: "Lakshmi Iyer", age: 81, sex: "F", diagnosis: "Urinary tract infection, confused overnight?" }, { infectionSuspected: true, suspectedSources: ["urine"] });
  rounds("m5", [{}, { temp: 37.8, hr: 94, rr: 20 }, { temp: 38.4, hr: 108, rr: 23, sbp: 104 }, { rr: 26, hr: 118, sbp: 98, dbp: 60, temp: 38.9, spo2: 94 }], 2); // Case F → Grade 4 likely

  patient("m6", "medical", "M-06", { name: "Mohan Kulkarni", age: 63, sex: "M", diagnosis: "Community-acquired pneumonia" }, { infectionSuspected: true, suspectedSources: ["sputum"] });
  rounds("m6", [{}, { temp: 38.2, hr: 100, rr: 21 }, { temp: 38.6, hr: 112, rr: 24, sbp: 102 }, { rr: 26, hr: 118, sbp: 98, dbp: 62, temp: 38.9, spo2: 94 }], 1.5);
  labs("m6", [{ agoH: 40, platelets: 220, creatinine: 0.9, wbc: 11 }, { agoH: 2, platelets: 95, creatinine: 1.5, wbc: 16.5, lactate: 1.8 }]); // Case G → confirmed

  patient("m7", "medical", "M-07", { name: "Priya Menon", age: 38, sex: "F", diagnosis: "Asthma exacerbation" });
  rounds("m7", [{}, {}, { rr: 22 }, { rr: 26 }], 0.5); // Case I → Watch + urgent review

  // Key demo patient: RR and HR rise slowly; "Approaching threshold" appears before NEWS2 reaches 5.
  patient("m8", "medical", "M-08", {
    name: "Ramesh Gupta",
    age: 59,
    sex: "M",
    diagnosis: "Cellulitis left leg, on oral antibiotics",
    demoScript: [
      { rr: 20, hr: 86 },
      { rr: 22, hr: 94, temp: 37.9 },
      { rr: 23, hr: 104, temp: 38.4 },
      { rr: 26, hr: 118, sbp: 98, dbp: 62, temp: 38.9, spo2: 94 },
    ],
    demoStep: 0,
  });
  rounds("m8", [{ rr: 16, hr: 76 }, { rr: 17, hr: 78 }, { rr: 18, hr: 80 }, { rr: 19, hr: 82 }], 2);

  // ------------------------------------------------------------------ Surgical ward (6 beds)
  const sx = (procedure: string, daysAgo: number) => ({ procedure, at: T - daysAgo * 24 * H });

  patient("s1", "surgical", "S-01", { name: "Anil Kumar", age: 49, sex: "M", diagnosis: "Post-op day 4, open appendicectomy", surgery: sx("Open appendicectomy", 4) }, { infectionSuspected: true, wound: "possible", suspectedSources: ["wound"] }, 120);
  rounds("s1", [{}, {}, {}, {}], 2); // Case E → Grade 3

  patient("s2", "surgical", "S-02", { name: "Geeta Rao", age: 70, sex: "F", diagnosis: "Post-op day 3, anastomotic leak suspected; awaiting ICU bed", surgery: sx("Anterior resection", 3) }, { infectionSuspected: true, vasopressor: "noradrenaline", vasopressorDose: 0.1, suspectedSources: ["drain"] }, 100);
  rounds("s2", [{ temp: 37.4 }, { temp: 38.2, hr: 104, rr: 21 }, { temp: 38.6, hr: 120, rr: 24, sbp: 95, dbp: 50, spo2: 93, o2Lpm: 2 }], 1, 4);
  labs("s2", [{ agoH: 30, platelets: 240, creatinine: 0.8, lactate: 1.4 }, { agoH: 1.5, lactate: 3.4, platelets: 140, creatinine: 1.4, bilirubin: 1.3 }]); // Case H → Grade 5

  patient("s3", "surgical", "S-03", { name: "Deepak Singh", age: 48, sex: "M", diagnosis: "Post-op day 5, laparoscopic colectomy", surgery: sx("Laparoscopic colectomy", 5.2) }, {}, 140);
  rounds("s3", [{}, {}, {}, {}, {}], 4);
  labs("s3", [40, 160, 210, 150, 110].map((crp, i) => ({ agoH: (5.2 - (i + 0.6)) * 24, crp }))); // normal CRP curve → no flag

  patient("s4", "surgical", "S-04", { name: "Neha Verma", age: 52, sex: "F", diagnosis: "Post-op day 6, open hysterectomy", surgery: sx("Open hysterectomy", 6.3) }, {}, 165);
  rounds("s4", [{}, {}, {}, { hr: 86 }, { hr: 88, temp: 37.6 }], 3);
  labs("s4", [40, 160, 210, 150, 110, 170].map((crp, i) => ({ agoH: (6.3 - (i + 0.6)) * 24, crp }))); // second CRP rise → flag

  patient("s5", "surgical", "S-05", { name: "Sanjay Pawar", age: 61, sex: "M", diagnosis: "Post-op day 1, total knee replacement", surgery: sx("Total knee replacement", 20 / 24) }, {}, 30);
  rounds("s5", [{}, {}], 22, 4); // pre-op
  rounds("s5", [{ temp: 37.6 }, { temp: 38.2 }], 1, 8); // Prompt 12 (d): Expected post-op

  patient("s6", "surgical", "S-06", { name: "Vikas Jain", age: 66, sex: "M", diagnosis: "Post-op day 1, inguinal hernia repair; known hypertension", surgery: sx("Inguinal hernia repair", 30 / 24) }, {}, 50);
  rounds("s6", [{ sbp: 150, dbp: 90 }, { sbp: 152, dbp: 92 }, { sbp: 148, dbp: 90 }], 34, 4); // pre-op baseline ≈150
  rounds("s6", [{ sbp: 138, dbp: 84 }, { sbp: 124, dbp: 78 }, { sbp: 112, dbp: 72 }], 1.5, 8); // Prompt 12 (e)

  // ------------------------------------------------------------------ ICU (2 beds fed by the monitor simulator)
  patient("i1", "icu", "ICU-01", { name: "Ravi Shetty", age: 58, sex: "M", diagnosis: "Post cardiac arrest, on metoprolol", deviceId: "MPM-ICU-01", weightKg: 72 }, { betaBlocker: true }, 30);
  rounds("i1", Array.from({ length: 24 }, (_, i) => ({ hr: i < 10 ? 72 : 72 + Math.round((i - 10) * 0.6), rr: 15 + (i % 2), spo2: 97, sbp: 128, dbp: 74, temp: 36.9 })), 0.25, 1, "monitor"); // Prompt 12 (b)

  patient("i2", "icu", "ICU-02", {
    name: "Anjali Desai",
    age: 44,
    sex: "F",
    diagnosis: "Pneumonia, on high-flow oxygen",
    deviceId: "MPM-ICU-02",
    demoScript: [
      { hr: 108, rr: 24, spo2: 93, sbp: 104, temp: 38.3 },
      { hr: 114, rr: 25, spo2: 92, sbp: 100, temp: 38.5 },
      { hr: 122, rr: 27, spo2: 91, sbp: 94, temp: 38.7 },
    ],
    demoStep: 0,
  }, { infectionSuspected: true, suspectedSources: ["sputum"] }, 30);
  rounds("i2", Array.from({ length: 24 }, (_, i) => ({ hr: 86 + Math.round(i * 0.8), rr: 17 + Math.round(i / 4), spo2: 97 - Math.floor(i / 7), sbp: 120 - Math.round(i * 0.6), dbp: 70, temp: +(37.0 + i * 0.05).toFixed(1), o2Lpm: 2 })), 0.25, 1, "monitor");

  // Replay history so grades, flags and episode time stamps carry historical times.
  for (const id of s.patients.keys()) replay(id);

  // ------------------------------------------------------------------ actions already taken (fictional)
  const at = (agoMin: number) => T - agoMin * MIN;
  // D (M-04): bloods requested, blood culture pending
  bloodsAction("m4", "requested", nurse, at(45));
  bloodsAction("m4", "sent", nurse, at(30));
  addCulture("m4", { site: "blood", collectedAt: at(30) }, nurse);
  // F (M-05): positive urine culture, blood cultures pending, antibiotic given after cultures
  bloodsAction("m5", "sent", nurse, at(100));
  addCulture("m5", { site: "blood", collectedAt: at(100) }, nurse);
  const u = addCulture("m5", { site: "urine", collectedAt: at(98) }, nurse)!;
  updateCulture(u.id, { status: "positive", organism: "Escherichia coli", sensitivities: "Sensitive: nitrofurantoin, ceftriaxone; resistant: ampicillin" }, USERS[2]);
  giveAntibiotic("m5", doctor, at(80));
  // G (M-06): negative blood culture — grade must stay at Sepsis (confirmed)
  bloodsAction("m6", "sent", nurse, at(200));
  const b = addCulture("m6", { site: "blood", collectedAt: at(200) }, nurse)!;
  updateCulture(b.id, { status: "negative" }, USERS[2]);
  giveAntibiotic("m6", doctor, at(185));
  bloodsAction("m6", "results", nurse, at(120));
  // H (S-02): septic shock, antibiotic before cultures (warned)
  giveAntibiotic("s2", doctor, at(70));
  addCulture("s2", { site: "blood", collectedAt: at(55) }, nurse);
  addCulture("s2", { site: "drain", collectedAt: at(55) }, nurse);
  // Doctor acknowledged some alerts
  for (const pid of ["m5", "m6", "s2"]) {
    const al = s.alerts.filter((x) => x.patientId === pid).sort((x, y) => x.createdAt - y.createdAt)[0];
    if (al) {
      const saved = s.offset;
      s.offset = al.createdAt + 22 * MIN - Date.now();
      ackAlert(al.id, doctor);
      s.offset = saved;
    }
  }

  seedHome(s, T, rand);
  seedHistory(s, T, rand);
  s.audit.length = 0;
}

// ---------------------------------------------------------------------------- home patients

/** Fictional wound illustration (SVG) with calibration sticker: colour patch + cm ruler. Not a real photo. */
export function woundSvg(kind: WoundCategory, seed = 0) {
  const red = kind === "healing" ? 0 : kind === "possible" ? 34 : 52;
  const pus = kind === "likely";
  const ticks = Array.from({ length: 11 }, (_, i) => `<line x1="${40 + i * 30}" y1="300" x2="${40 + i * 30}" y2="${i % 5 ? 312 : 320}" stroke="#222" stroke-width="2"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="340" viewBox="0 0 400 340">
<rect width="400" height="340" fill="#d9a77e"/>
<ellipse cx="200" cy="140" rx="${150 + seed}" ry="80" fill="#cf9a72" opacity=".6"/>
${red ? `<ellipse cx="200" cy="140" rx="${120 + red}" ry="${red}" fill="#c0392b" opacity=".45"/>` : ""}
<path d="M70 140 Q200 ${132 + seed} 330 140" stroke="#6b2b1d" stroke-width="5" fill="none"/>
${Array.from({ length: 9 }, (_, i) => `<line x1="${90 + i * 27}" y1="128" x2="${90 + i * 27}" y2="152" stroke="#1d1d3a" stroke-width="2"/>`).join("")}
${pus ? `<ellipse cx="180" cy="142" rx="16" ry="7" fill="#e8d36a"/><ellipse cx="236" cy="141" rx="11" ry="5" fill="#efe08a"/>` : ""}
<rect x="20" y="250" width="360" height="80" rx="6" fill="#fff"/>
<rect x="30" y="258" width="22" height="22" fill="#ffffff" stroke="#999"/><rect x="56" y="258" width="22" height="22" fill="#808080"/><rect x="82" y="258" width="22" height="22" fill="#e53935"/><rect x="108" y="258" width="22" height="22" fill="#43a047"/><rect x="134" y="258" width="22" height="22" fill="#1e88e5"/>
<text x="168" y="276" font-family="sans-serif" font-size="13" fill="#333">SepSense sticker · 1 cm = 30 px</text>
<line x1="40" y1="300" x2="340" y2="300" stroke="#222" stroke-width="2"/>${ticks}
<text x="200" y="22" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#3b2a20">Fictional illustration (demo data)</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function seedHome(s: Store, T: number, rand: () => number) {
  const noAns: Omit<HomeAnswers, "t"> = { confusion: false, hoursSinceUrine: 3, skin: "normal", redness: false, swelling: false, pain: false, warmth: false, pus: false, opening: false };
  function home(d: Omit<HomePatient, "readings" | "answers" | "photos" | "lastFlag">, readings: HomeReading[], answers: Partial<HomeAnswers>[], photo: WoundCategory | null) {
    const h: HomePatient = { ...d, readings, answers: answers.map((a, i) => ({ ...noAns, ...a, t: T - (answers.length - i) * 20 * H })), photos: [], lastFlag: "none" };
    if (photo) {
      const fromAnswers = h.answers.at(-1)?.pus || h.answers.at(-1)?.opening ? "likely" : photo === "possible" ? "possible" : "healing";
      h.photos.push({ id: `W${s.seq++}`, t: T - 3 * H, dataUrl: woundSvg(photo, Math.round(rand() * 6)), consent: true, fromAnswers, review: null, redness: null });
    }
    s.home.set(h.id, h);
    return h;
  }
  const series = (fn: (i: number) => Omit<HomeReading, "t">, n: number, everyMin: number): HomeReading[] => Array.from({ length: n }, (_, i) => ({ ...fn(i), t: T - (n - 1 - i) * everyMin * MIN }));

  home(
    { id: "h1", name: "Suresh Kale", age: 55, sex: "M", procedure: "Laparoscopic cholecystectomy", surgeryAt: T - 4 * 24 * H, dischargedAt: T - 2 * 24 * H, language: "mr", phone: "+91 90000 00101", wristbandId: null, tier: 1 },
    [],
    [{}, {}],
    "healing",
  );
  home(
    { id: "h2", name: "Pooja Shinde", age: 34, sex: "F", procedure: "Caesarean section", surgeryAt: T - 6 * 24 * H, dischargedAt: T - 3 * 24 * H, language: "hi", phone: "+91 90000 00102", wristbandId: "WB-102", tier: 2 },
    series((i) => ({ hr: 84 + (i % 3), spo2: 98, temp: 37.2 }), 6, 30),
    [{}, { redness: true, pain: true }, { redness: true, swelling: true, pus: true }],
    "likely",
  );
  home(
    { id: "h3", name: "Mahesh Yadav", age: 62, sex: "M", procedure: "Open inguinal hernia repair", surgeryAt: T - 5 * 24 * H, dischargedAt: T - 3 * 24 * H, language: "en", phone: "+91 90000 00103", wristbandId: "WB-103", tier: 2 },
    [...series((i) => ({ hr: 80 + (i % 2), spo2: 97, temp: 37.0 }), 6, 30).map((r) => ({ ...r, t: r.t - 3 * H })), ...series((i) => ({ hr: 98 + i * 2, spo2: 96, temp: 37.8 }), 6, 25)],
    [{}, {}],
    null,
  );
  home(
    { id: "h4", name: "Rekha Pillai", age: 68, sex: "F", procedure: "Right hemicolectomy", surgeryAt: T - 7 * 24 * H, dischargedAt: T - 2 * 24 * H, language: "en", phone: "+91 90000 00104", wristbandId: "WB-104", tier: 2 },
    [...series((i) => ({ hr: 96 + i * 3, spo2: 95, temp: 38.1 }), 6, 30).map((r) => ({ ...r, t: r.t - 40 * MIN })), { t: T - 35 * MIN, hr: 135, spo2: 94, temp: 38.4 }, { t: T - 25 * MIN, hr: 135, spo2: 94, temp: 38.5 }],
    [{}, { pain: true }],
    "possible",
  );
  // Evaluate at historical times so the calls carry realistic times (the Come-now call is 25 min old → nurse call-back).
  for (const h of s.home.values()) {
    const t = h.readings.at(-1)?.t ?? T - 60 * MIN;
    evaluateHomePatient(h.id, h.id === "h2" ? T - 2 * H : t);
  }
}

// ---------------------------------------------------------------------------- historical episodes for Quality page

function seedHistory(s: Store, T: number, rand: () => number) {
  const reasons = ["Known chronic tachycardia", "Already under review", "Post-op fever, expected", "Probe artefact"];
  const wards: WardId[] = ["medical", "medical", "surgical"];
  for (let i = 0; i < 28; i++) {
    const ward = wards[i % 3];
    const flagAt = T - (3 + Math.floor(rand() * 60)) * 24 * H - Math.floor(rand() * 12) * H;
    const review = Math.round(10 + rand() * 50);
    const cult = review + Math.round(5 + rand() * 40);
    const abxFirst = i % 7 === 3; // some antibiotics before cultures, as in real life
    const abx = abxFirst ? cult - Math.round(10 + rand() * 20) : cult + Math.round(10 + rand() * 60);
    const admittedAt = flagAt - Math.round(12 + rand() * 72) * H;
    const e: Episode = {
      id: `HX-${i + 1}`,
      patientId: `hx${i + 1}`,
      ward,
      bed: `${ward === "medical" ? "M" : "S"}-${String((i % 8) + 1).padStart(2, "0")}`,
      admittedAt,
      firstAbnormalAt: flagAt - Math.round(rand() * 8) * H,
      firstFlagAt: flagAt,
      firstFlagGrade: (3 + (i % 3 === 0 ? 1 : 0)) as Grade,
      doctorAckAt: flagAt + review * MIN,
      bloodsRequestedAt: flagAt + (review - 5) * MIN,
      bloodsSentAt: flagAt + cult * MIN,
      resultsEnteredAt: flagAt + (cult + 90) * MIN,
      culturesSent: { blood: flagAt + cult * MIN, ...(i % 2 ? { urine: flagAt + (cult + 3) * MIN } : {}), ...(ward === "surgical" ? { wound: flagAt + (cult + 5) * MIN } : {}) },
      firstAntibioticAt: flagAt + abx * MIN,
      antibioticDays: 3 + Math.floor(rand() * 6),
      icuTransferAt: i % 9 === 4 ? flagAt + 6 * H : null,
      dischargeAt: i % 14 === 13 ? null : admittedAt + Math.round(3 + rand() * 8) * 24 * H,
      deathAt: i % 14 === 13 ? flagAt + 3 * 24 * H : null,
      readmit30d: i % 10 === 6 ? (ward === "surgical" ? "ssi" : "sepsis") : null,
      historical: true,
    };
    s.historical.push(e);
    const alert: Alert = {
      id: `HA-${i + 1}`,
      patientId: e.patientId,
      ward,
      grade: e.firstFlagGrade!,
      fromGrade: 1,
      createdAt: flagAt,
      reasons: [],
      silent: false,
      ackedAt: i % 6 === 2 ? null : e.doctorAckAt,
      ackedBy: i % 6 === 2 ? null : "Dr (historical)",
      dismissedAt: i % 6 === 2 ? flagAt + 15 * MIN : null,
      dismissReason: i % 6 === 2 ? reasons[i % reasons.length] : null,
    };
    s.alerts.push(alert);
  }
}
