# SepSense: ICU dashboard (prototype)

Next.js 16 + Tailwind CSS 4. The backend is Next.js route handlers with an in-memory store.
It grades each ICU patient's sepsis risk from multi-parameter monitor (MPM) vitals and lab trends,
following the spec *Sepsis Alert: scoring engine and home-monitoring extension* (SSETC Hackathon 2026, #10).

> Prototype. The lab and trend point values and the Grade 0–4 mapping are unvalidated. All patients are fictional.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
```

The server seeds 8 fictional ICU beds (Cases A–F from the design document, plus a Sepsis-3 bed and a
septic-shock bed) with 72 h of history. A simulator streams monitor readings every 10 s until a real
monitor posts for that bed. Restarting the server re-seeds the ward.

## Where things are

| Path | What |
|---|---|
| `src/lib/news2.ts` | NEWS2 (RCP 2017), scales 1 and 2 |
| `src/lib/engine.ts` | Lab level points, trend points, SIRS, qSOFA, SOFA, Sepsis-3, septic shock, grade mapping, "why this grade" |
| `src/lib/windows.ts` | 6 h / 12 h / 24 h / 72 h window summaries, each with its own NEWS2 |
| `src/lib/store.ts` | In-memory state, alerts and 15-minute escalation, Hour-1 bundle, MPM simulator |
| `src/app/api/**` | REST API (see `/integration` in the app) |

## Connecting a monitor

```bash
curl -X POST localhost:3000/api/monitor/ingest -H 'content-type: application/json' \
  -d '{"monitorId":"MPM-01","hr":104,"spo2":95,"rr":22,"temp":38.4,"sbp":112,"dbp":68}'
```

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `MONITOR_API_KEY` | unset | If set, `/api/monitor/ingest` requires header `x-api-key` |
| `ESCALATE_AFTER_MIN` | 15 | Minutes before an unacknowledged alert moves up the ladder |
| `REALERT_AFTER_HOURS` | 6 | Suppress repeat alerts at the same grade within this window |
| `SIM_ENABLED` | true | Set `false` to turn the simulator off |
| `SIM_TICK_SECONDS` | 10 | Simulator interval |

## Limits

- State lives in memory. Use one server process; data is lost on restart. Swap `store.ts` for a database before real use.
- No login. Acknowledgements record a typed name only.
- Real MPMs usually export HL7 v2 through a vendor gateway. You need an adapter that maps it to the JSON ingest.
