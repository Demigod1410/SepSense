// NEWS2 (Royal College of Physicians, 2017). Published definition, implemented as specified.
import type { Acvpu as Consciousness } from "./types";

export interface News2Input {
  rr?: number;
  spo2?: number;
  onOxygen?: boolean;
  temp?: number;
  sbp?: number;
  hr?: number;
  consciousness?: Consciousness;
}

export interface News2Part {
  key: "rr" | "spo2" | "o2" | "temp" | "sbp" | "hr" | "acvpu";
  label: string;
  value: string;
  score: number;
}

export interface News2Result {
  total: number;
  parts: News2Part[];
  redParameter: boolean; // any single parameter scoring 3
  missing: string[];
  band: "low" | "low-medium" | "medium" | "high";
}

export function rrScore(rr: number) {
  if (rr <= 8) return 3;
  if (rr <= 11) return 1;
  if (rr <= 20) return 0;
  if (rr <= 24) return 2;
  return 3;
}

export function spo2Scale1(s: number) {
  if (s <= 91) return 3;
  if (s <= 93) return 2;
  if (s <= 95) return 1;
  return 0;
}

export function spo2Scale2(s: number, onOxygen: boolean) {
  if (s <= 83) return 3;
  if (s <= 85) return 2;
  if (s <= 87) return 1;
  if (s <= 92 || !onOxygen) return 0;
  if (s <= 94) return 1;
  if (s <= 96) return 2;
  return 3;
}

export function sbpScore(sbp: number) {
  if (sbp <= 90) return 3;
  if (sbp <= 100) return 2;
  if (sbp <= 110) return 1;
  if (sbp <= 219) return 0;
  return 3;
}

export function hrScore(hr: number) {
  if (hr <= 40) return 3;
  if (hr <= 50) return 1;
  if (hr <= 90) return 0;
  if (hr <= 110) return 1;
  if (hr <= 130) return 2;
  return 3;
}

export function tempScore(t: number) {
  if (t <= 35.0) return 3;
  if (t <= 36.0) return 1;
  if (t <= 38.0) return 0;
  if (t <= 39.0) return 1;
  return 2;
}

export function news2(v: News2Input, scale2 = false): News2Result {
  const parts: News2Part[] = [];
  const missing: string[] = [];
  const add = (key: News2Part["key"], label: string, value: string, score: number) =>
    parts.push({ key, label, value, score });

  if (v.rr != null) add("rr", "Respiration rate", `${round(v.rr)}/min`, rrScore(v.rr));
  else missing.push("RR");
  if (v.spo2 != null)
    add(
      "spo2",
      scale2 ? "SpO₂ (scale 2)" : "SpO₂ (scale 1)",
      `${round(v.spo2)}%`,
      scale2 ? spo2Scale2(v.spo2, !!v.onOxygen) : spo2Scale1(v.spo2),
    );
  else missing.push("SpO₂");
  add("o2", "Air or oxygen", v.onOxygen ? "Oxygen" : "Air", v.onOxygen ? 2 : 0);
  if (v.sbp != null) add("sbp", "Systolic BP", `${round(v.sbp)} mmHg`, sbpScore(v.sbp));
  else missing.push("SBP");
  if (v.hr != null) add("hr", "Pulse", `${round(v.hr)}/min`, hrScore(v.hr));
  else missing.push("HR");
  const c = v.consciousness ?? "A";
  add("acvpu", "Consciousness", c === "A" ? "Alert" : c === "C" ? "New confusion" : c, c === "A" ? 0 : 3);
  if (v.temp != null) add("temp", "Temperature", `${v.temp.toFixed(1)} °C`, tempScore(v.temp));
  else missing.push("Temp");

  const total = parts.reduce((s, p) => s + p.score, 0);
  const redParameter = parts.some((p) => p.score === 3);
  const band = total >= 7 ? "high" : total >= 5 ? "medium" : redParameter ? "low-medium" : "low";
  return { total, parts, redParameter, missing, band };
}

const round = (n: number) => Math.round(n);
