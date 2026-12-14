// Every design choice lives here and on the Settings page, labelled "design choice, to be tuned in silent pilot".
// None of these is a clinical threshold; the published thresholds are fixed in grading.ts and trends.ts.

export interface Settings {
  slopeWindow: number;
  cusumK: number;
  cusumH: number;
  cusumSigma: { hr: number; rr: number; sbp: number; spo2: number; temp: number };
  lowBandRoundHours: number;
  antipyreticHours: number;
  monitorStoreMinutes: number;
  homeVisitHours: number;
  homeComeNowConsecutive: number;
  callbackMinutes: number;
  demoRoundHours: number;
  staleLabHours: number;
  hospitalName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  slopeWindow: 6,
  cusumK: 0.5,
  cusumH: 4,
  cusumSigma: { hr: 5, rr: 2, sbp: 8, spo2: 1, temp: 0.3 },
  lowBandRoundHours: 4,
  antipyreticHours: 6,
  monitorStoreMinutes: 15,
  homeVisitHours: 2,
  homeComeNowConsecutive: 2,
  callbackMinutes: 15,
  demoRoundHours: 8,
  staleLabHours: 24,
  hospitalName: "City General Hospital",
};

export const SETTING_INFO: Record<Exclude<keyof Settings, "cusumSigma" | "hospitalName">, { label: string; unit: string; why: string }> = {
  slopeWindow: { label: "Slope window", unit: "readings", why: "Least-squares line through the last N readings (Churpek 2016 used 6)." },
  cusumK: { label: "CUSUM allowance k", unit: "× σ", why: "Small differences from baseline below k·σ are ignored." },
  cusumH: { label: "CUSUM decision limit h", unit: "× σ", why: "A sustained shift is flagged when the cumulative sum passes h·σ." },
  lowBandRoundHours: { label: "Round interval at NEWS2 1–4", unit: "h", why: "NEWS2 allows 4–6 h; 4 h is used." },
  antipyreticHours: { label: "Antipyretic masking", unit: "h", why: "Temperatures this long after paracetamol are marked (design assumption in the PDF)." },
  monitorStoreMinutes: { label: "Monitor storage interval", unit: "min", why: "One stored value per parameter per interval from ICU monitors." },
  homeVisitHours: { label: "Home 'Visit today' window X", unit: "h", why: "Moderate-to-high criterion in all readings over the last X hours." },
  homeComeNowConsecutive: { label: "Home 'Come now' consecutive readings", unit: "readings", why: "High-risk criterion in this many consecutive readings." },
  callbackMinutes: { label: "Nurse call-back after", unit: "min", why: "Patient has not pressed 1 within this time." },
  demoRoundHours: { label: "Demo mode step", unit: "h", why: "Simulated time added by the Demo button (3 rounds a day = 8 h)." },
  staleLabHours: { label: "Lab values greyed after", unit: "h", why: "Older values are shown greyed with their date." },
};
