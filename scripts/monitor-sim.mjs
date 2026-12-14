#!/usr/bin/env node
// Monitor simulator for the 2 demo ICU beds (fictional). Posts to /api/monitor/ingest like a vendor gateway would.
//   ICU-01 (MPM-ICU-01): stable, on a beta-blocker; every ~40th post sends a probe-off SpO₂ of 70 (marked unconfirmed).
//   ICU-02 (MPM-ICU-02): slowly deteriorating: HR, RR and temperature drift up, SpO₂ and SBP drift down.
// Usage: node scripts/monitor-sim.mjs [--url http://localhost:3000] [--every 5] [--rate 6]
//   --every  seconds between posts;  --rate  simulated minutes of drift per post (speeds up the deterioration)
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL_ = arg("url", "http://localhost:3000");
const EVERY = Number(arg("every", 5));
const RATE = Number(arg("rate", 6));
const jitter = (x, a) => Math.round((x + (Math.random() * 2 - 1) * a) * 10) / 10;

let n = 0;
async function tick() {
  n++;
  const mins = n * RATE; // simulated minutes since start
  const d = Math.min(1, mins / (12 * 60)); // ICU-02 reaches its worst after 12 simulated hours
  const readings = [
    {
      deviceId: "MPM-ICU-01",
      hr: Math.round(jitter(80, 2)),
      rr: Math.round(jitter(16, 1)),
      spo2: n % 40 === 0 ? 70 : Math.round(jitter(97, 1)),
      sbp: Math.round(jitter(128, 4)),
      dbp: Math.round(jitter(74, 3)),
      temp: jitter(36.9, 0.1),
    },
    {
      deviceId: "MPM-ICU-02",
      hr: Math.round(jitter(105 + 25 * d, 2)),
      rr: Math.round(jitter(23 + 5 * d, 1)),
      spo2: Math.round(jitter(94 - 4 * d, 0.6)),
      sbp: Math.round(jitter(106 - 18 * d, 3)),
      dbp: Math.round(jitter(64 - 8 * d, 2)),
      temp: jitter(38.2 + 0.7 * d, 0.1),
    },
  ];
  try {
    const r = await fetch(`${URL_}/api/monitor/ingest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(readings) });
    const j = await r.json();
    const notes = j.results.map((x, i) => `${readings[i].deviceId}${x.stored ? " stored" : ""}${x.unconfirmed?.length ? ` UNCONFIRMED ${x.unconfirmed.join(",")}` : ""}${x.error ? ` ${x.error}` : ""}`);
    console.log(new Date().toLocaleTimeString(), `ICU-02 HR ${readings[1].hr} RR ${readings[1].rr} SpO₂ ${readings[1].spo2} SBP ${readings[1].sbp} T ${readings[1].temp} ·`, notes.join(" · "));
  } catch (e) {
    console.error("post failed:", e.message);
  }
}
console.log(`Monitor simulator → ${URL_} every ${EVERY}s (drift ${RATE} min/post). Ctrl+C to stop.`);
tick();
setInterval(tick, EVERY * 1000);
