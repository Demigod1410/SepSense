export function ago(t: number | null | undefined, now = Date.now()) {
  if (!t) return "never";
  const m = Math.round((now - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min ago`;
  return `${Math.floor(h / 24)} d ago`;
}

export const clock = (t: number) =>
  new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });

export const dateTime = (t: number) =>
  new Date(t).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

export const n0 = (x: number | undefined | null) => (x == null ? "–" : Math.round(x).toString());
export const n1 = (x: number | undefined | null) => (x == null ? "–" : x.toFixed(1));
export const fmtPts = (x: number) => (Number.isInteger(x) ? `${x}` : x.toFixed(1));

export const minsSince = (t: number | null | undefined, now: number) => (t == null ? null : Math.max(0, Math.round((now - t) / 60000)));
export function dur(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${Math.floor(h / 24)} d ${h % 24} h`;
}
export const signed = (x: number, dp = 1) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x).toFixed(dp)}`;
