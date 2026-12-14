// Home tab rules (docs/sepsis_alert_v2.pdf, "Home tab", Prompts 6–7). Clinical thresholds are NICE NG253
// community criteria and NEWS2 SpO₂ bands; "last X hours" and "consecutive readings" are design choices.

export type Lang = "en" | "hi" | "mr";
export type HomeFlag = "none" | "watch" | "visit-today" | "come-now";
export type WoundCategory = "healing" | "possible" | "likely";

export interface HomeReading {
  t: number;
  hr?: number;
  spo2?: number;
  temp?: number;
  rr?: number;
  irregular?: boolean;
}

export interface HomeAnswers {
  t: number;
  confusion: boolean;
  hoursSinceUrine: number | null;
  skin: "normal" | "mottled";
  redness: boolean;
  swelling: boolean;
  pain: boolean;
  warmth: boolean;
  pus: boolean;
  opening: boolean;
}

export interface WoundPhoto {
  id: string;
  t: number;
  dataUrl: string;
  consent: boolean;
  fromAnswers: WoundCategory;
  review: { category: WoundCategory; southampton?: string; by: string; at: number } | null;
  redness: { cm: number; by: string } | null;
}

export interface CallLog {
  id: string;
  homeId: string;
  t: number;
  flag: "visit-today" | "come-now";
  language: Lang;
  script: string;
  provider: string;
  status: "ringing" | "confirmed";
  confirmedAt: number | null;
  sms: string | null;
}

export interface HomePatient {
  id: string;
  name: string; // fictional
  age: number;
  sex: "M" | "F";
  procedure: string;
  surgeryAt: number;
  dischargedAt: number;
  language: Lang;
  phone: string; // fictional
  wristbandId: string | null;
  tier: 1 | 2 | 3;
  readings: HomeReading[];
  answers: HomeAnswers[];
  photos: WoundPhoto[];
  lastFlag: HomeFlag;
}

export function woundFromAnswers(a?: HomeAnswers): WoundCategory {
  if (!a) return "healing";
  if (a.pus || a.opening) return "likely";
  if (a.redness || a.swelling || a.pain || a.warmth) return "possible";
  return "healing";
}

const RANK: Record<WoundCategory, number> = { healing: 0, possible: 1, likely: 2 };
/** Staff review can raise the wound status but never clear one from the patient's answers. */
export function effectiveWound(h: HomePatient): WoundCategory {
  let w = woundFromAnswers(h.answers.at(-1));
  const reviewed = [...h.photos].reverse().find((p) => p.review);
  if (reviewed && RANK[reviewed.review!.category] > RANK[w]) w = reviewed.review!.category;
  return w;
}

export function readingCriteria(r: HomeReading) {
  const moderate: string[] = [];
  const high: string[] = [];
  if (r.hr != null) {
    if (r.hr > 130) high.push(`HR ${r.hr} >130 (NICE high risk)`);
    else if (r.hr >= 91) moderate.push(`HR ${r.hr} (NICE moderate-to-high 91–130)`);
  }
  if (r.irregular) moderate.push("New irregular rhythm (NICE moderate-to-high)");
  if (r.spo2 != null) {
    if (r.spo2 <= 91) high.push(`SpO₂ ${r.spo2}% (NEWS2 scores 3, red)`);
    else if (r.spo2 <= 93) moderate.push(`SpO₂ ${r.spo2}% (NEWS2 scores 2)`);
  }
  if (r.temp != null) {
    if (r.temp < 36) high.push(`Temperature ${r.temp} °C <36 (NICE high risk)`);
    else if (r.temp > 38) moderate.push(`Fever ${r.temp} °C >38 (SIRS)`);
  }
  if (r.rr != null) {
    if (r.rr >= 25) high.push(`RR ${r.rr} ≥25 (NICE high risk)`);
    else if (r.rr >= 21) moderate.push(`RR ${r.rr} (NICE moderate-to-high 21–24)`);
  }
  return { moderate, high };
}

export function answerCriteria(a: HomeAnswers) {
  const moderate: string[] = [];
  const high: string[] = [];
  if (a.confusion) high.push("New confusion or change in behaviour (NICE high risk)");
  if (a.hoursSinceUrine != null) {
    if (a.hoursSinceUrine >= 18) high.push(`No urine for ${a.hoursSinceUrine} h (NICE high risk)`);
    else if (a.hoursSinceUrine >= 12) moderate.push(`No urine for ${a.hoursSinceUrine} h (NICE moderate-to-high)`);
  }
  if (a.skin === "mottled") high.push("Mottled, ashen or blue skin (NICE high risk)");
  return { moderate, high };
}

export function evaluateHome(h: HomePatient, now: number, s: { homeVisitHours: number; homeComeNowConsecutive: number }) {
  const reasons: string[] = [];
  const readings = [...h.readings].sort((a, b) => a.t - b.t);
  const crit = readings.map((r) => ({ r, ...readingCriteria(r) }));
  const last = crit.at(-1);
  const lastAns = h.answers.at(-1);
  const ans = lastAns ? answerCriteria(lastAns) : { moderate: [], high: [] };
  const wound = effectiveWound(h);
  const woundMod = wound !== "healing" ? [`Wound: ${wound === "likely" ? "likely infection (pus or opening; CDC superficial SSI (a))" : "possible infection"} – NICE moderate-to-high`] : [];

  // Come now: any high-risk criterion in N consecutive readings (or a high-risk answer from the patient).
  const n = s.homeComeNowConsecutive;
  const lastN = crit.slice(-n);
  const comeNow = (lastN.length === n && lastN.every((c) => c.high.length > 0)) || ans.high.length > 0;
  if (lastN.length === n && lastN.every((c) => c.high.length > 0)) reasons.push(`High-risk criterion in ${n} consecutive readings: ${lastN.map((c) => c.high[0]).join("; ")}`);
  reasons.push(...ans.high);

  // Visit today: a moderate-to-high criterion in all readings over the last X hours, or wound likely infection.
  const win = crit.filter((c) => c.r.t >= now - s.homeVisitHours * 3600_000);
  const allWin = win.length >= 2 && win.every((c) => c.moderate.length + c.high.length > 0);
  if (allWin) reasons.push(`Moderate-to-high criterion in all ${win.length} readings over the last ${s.homeVisitHours} h`);
  if (wound === "likely") reasons.push(...woundMod);
  const visit = allWin || wound === "likely";

  const watchItems = [...(last ? [...last.moderate, ...last.high] : []), ...ans.moderate, ...(wound === "possible" ? woundMod : [])];
  const watch = watchItems.length > 0;
  if (!comeNow && !visit) reasons.push(...watchItems);

  const flag: HomeFlag = comeNow ? "come-now" : visit ? "visit-today" : watch ? "watch" : "none";
  return { flag, reasons: [...new Set(reasons)], wound, latest: last?.r ?? null };
}

// ---------------------------------------------------------------- call scripts (en, hi, mr)

export const LANG_NAME: Record<Lang, string> = { en: "English", hi: "Hindi", mr: "Marathi" };

export function callScript(flag: "visit-today" | "come-now", lang: Lang, name: string, hospital: string) {
  const S = {
    "visit-today": {
      en: `Hello ${name}, this is an automated call from ${hospital}. Your check-up readings after surgery show a change that a doctor should look at. Please come to the hospital today. Press 1 to confirm that you will come.`,
      hi: `नमस्ते ${name}, यह ${hospital} की ओर से एक स्वचालित कॉल है। सर्जरी के बाद आपकी जाँच की रीडिंग में ऐसा बदलाव दिखा है जिसे डॉक्टर को देखना चाहिए। कृपया आज ही अस्पताल आएँ। आप आएँगे, इसकी पुष्टि के लिए 1 दबाएँ।`,
      mr: `नमस्कार ${name}, हा ${hospital} कडून आलेला स्वयंचलित कॉल आहे. शस्त्रक्रियेनंतरच्या तुमच्या तपासणीच्या नोंदींमध्ये असा बदल दिसला आहे जो डॉक्टरांनी पाहणे आवश्यक आहे. कृपया आजच रुग्णालयात या. तुम्ही येणार आहात याची खात्री करण्यासाठी 1 दाबा.`,
    },
    "come-now": {
      en: `Hello ${name}, this is an urgent automated call from ${hospital}. Your readings show signs that need emergency care. Please go to the emergency department now, or call 108 for an ambulance. Press 1 to confirm that you heard this message.`,
      hi: `नमस्ते ${name}, यह ${hospital} की ओर से एक तत्काल स्वचालित कॉल है। आपकी रीडिंग में ऐसे संकेत हैं जिनके लिए आपातकालीन इलाज ज़रूरी है। कृपया अभी आपातकालीन विभाग जाएँ, या एम्बुलेंस के लिए 108 पर कॉल करें। यह संदेश सुनने की पुष्टि के लिए 1 दबाएँ।`,
      mr: `नमस्कार ${name}, हा ${hospital} कडून आलेला तातडीचा स्वयंचलित कॉल आहे. तुमच्या नोंदींमध्ये आपत्कालीन उपचारांची गरज असलेली लक्षणे दिसत आहेत. कृपया आत्ताच आपत्कालीन विभागात जा, किंवा रुग्णवाहिकेसाठी 108 वर कॉल करा. हा संदेश ऐकल्याची खात्री करण्यासाठी 1 दाबा.`,
    },
  } as const;
  return S[flag][lang];
}

// ---------------------------------------------------------------- pluggable call provider

export interface CallProvider {
  name: string;
  call(to: string, script: string, lang: Lang): Promise<{ ok: boolean; note: string }>;
}

/** Demo provider: no real call; the script is logged and played on screen with speech synthesis. */
export const mockProvider: CallProvider = {
  name: "mock",
  async call(to, script, lang) {
    console.log(`[mock call] to ${to} (${LANG_NAME[lang]}): ${script}`);
    return { ok: true, note: "Logged by mock provider (no real call placed)" };
  },
};

/** Exotel / Twilio adapters are wired by env keys only; without keys they refuse and the mock is used. */
function keyedProvider(name: string, keys: string[]): CallProvider | null {
  if (!keys.every((k) => process.env[k])) return null;
  return {
    name,
    async call() {
      return { ok: false, note: `${name} adapter is a stub in this prototype; no call placed` };
    },
  };
}

export function callProvider(): CallProvider {
  const want = process.env.CALL_PROVIDER;
  if (want === "exotel") return keyedProvider("exotel", ["EXOTEL_SID", "EXOTEL_TOKEN"]) ?? mockProvider;
  if (want === "twilio") return keyedProvider("twilio", ["TWILIO_SID", "TWILIO_TOKEN"]) ?? mockProvider;
  return mockProvider;
}

/** SMS through the ESP32 SIM800L bedside unit, if SIM800L_URL is configured. */
export async function sendSms(to: string, text: string): Promise<string> {
  const url = process.env.SIM800L_URL;
  if (!url) return "SMS not sent: SIM800L endpoint not configured";
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to, text }) });
    return r.ok ? "SMS sent via SIM800L" : `SIM800L returned ${r.status}`;
  } catch (e) {
    return `SIM800L unreachable: ${e instanceof Error ? e.message : e}`;
  }
}

// ---------------------------------------------------------------- Southampton wound grades (Prompt 10)

export const SOUTHAMPTON: { grade: string; label: string; category: WoundCategory | "watch" }[] = [
  { grade: "0", label: "Normal healing", category: "healing" },
  { grade: "I", label: "Normal healing with some bruising or mild redness", category: "healing" },
  { grade: "IIa", label: "Redness plus inflammation at one point", category: "watch" },
  { grade: "IIb", label: "Redness plus inflammation around the stitches", category: "watch" },
  { grade: "IIc", label: "Redness plus inflammation along the wound", category: "watch" },
  { grade: "IId", label: "Redness plus inflammation around the wound", category: "watch" },
  { grade: "IIIa", label: "Clear or blood-stained discharge at one point (≤2 cm)", category: "watch" },
  { grade: "IIIb", label: "Clear or blood-stained discharge along the wound (>2 cm)", category: "watch" },
  { grade: "IIIc", label: "Large volume clear or blood-stained discharge", category: "watch" },
  { grade: "IIId", label: "Discharge lasting more than 3 days", category: "watch" },
  { grade: "IVa", label: "Pus at one point (≤2 cm)", category: "likely" },
  { grade: "IVb", label: "Pus along the wound (>2 cm)", category: "likely" },
  { grade: "V", label: "Deep or severe infection, with or without tissue breakdown", category: "likely" },
];
const ROMAN: Record<string, number> = { "0": 0, I: 1, II: 2, III: 3, IV: 4, V: 5 };
export const southamptonLevel = (g: string) => ROMAN[g.replace(/[a-d]$/, "")] ?? 0;
/** Website category: 0–I Healing, II–III Watch (not healing well, counts as possible), IV–V Likely infection. */
export function southamptonCategory(g: string): WoundCategory {
  const l = southamptonLevel(g);
  return l >= 4 ? "likely" : l >= 2 ? "possible" : "healing";
}
