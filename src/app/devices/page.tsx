import Link from "next/link";
import { PageHeader } from "@/components/ui";

const code = "block overflow-x-auto rounded-xl border border-line bg-surface-2 p-4 font-mono text-xs leading-relaxed text-ink";
const section = "animate-in space-y-3 rounded-2xl border border-line bg-surface p-5 shadow-card";
const h2 = "text-[15px] font-semibold tracking-tight";

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 text-sm leading-relaxed [&_code]:font-mono [&_code]:text-[12px]">
      <PageHeader
        title="Devices"
        subtitle="ICU monitors, the ESP32 bedside unit, Bluetooth BP machines and pulse oximeters, home wristbands and the lab system all post to the same website. Each reading is entered once and appears on the trend chart immediately."
      />
      <Link href="/devices/check" className="animate-in flex items-center justify-between rounded-2xl border-2 border-accent bg-[var(--accent-soft)] p-5 shadow-card hover:shadow-raised">
        <span>
          <b className="text-base">Bedside unit check →</b>
          <span className="block text-ink-2">Plug in the ESP32 / MAX30102 board and check heart rate, SpO₂, temperature, sensor status and the data stream live in the browser.</span>
        </span>
      </Link>
      <section className={section}>
        <h2 className={h2}>1 · ICU monitor feed (simulator included)</h2>
        <p>
          Data path: monitor → central station or vendor gateway → HL7 → <code>POST /api/monitor/ingest</code>. One stored value per parameter every 15 min (Settings). A value that would raise a flag (NEWS2 sub-score ≥2 and higher than before, e.g. SpO₂ 70 when a probe slips off) is stored at once and marked <b>unconfirmed</b> until a nurse taps Confirm or Reject; it never pages anyone before that.
        </p>
        <pre className={code}>{`curl -X POST http://localhost:3000/api/monitor/ingest \\
  -H 'content-type: application/json' \\
  -d '{"deviceId":"MPM-ICU-02","hr":112,"rr":24,"spo2":93,"sbp":102,"dbp":64,"temp":38.3}'`}</pre>
        <p>Simulator for the 2 ICU beds (ICU-01 stable on a beta-blocker with an occasional probe-off; ICU-02 slowly deteriorating):</p>
        <pre className={code}>{`node scripts/monitor-sim.mjs                 # posts every 5 s to http://localhost:3000
node scripts/monitor-sim.mjs --url http://localhost:3000 --every 3 --rate 10`}</pre>
      </section>
      <section className={section}>
        <h2 className={h2}>2 · ESP32 bedside unit (MAX30102: HR and SpO₂)</h2>
        <pre className={code}>{`HTTPClient http;
http.begin("http://<server-ip>:3000/api/monitor/ingest");
http.addHeader("Content-Type", "application/json");
String body = "{\\"deviceId\\":\\"MPM-ICU-01\\",\\"hr\\":" + String(hr) + ",\\"spo2\\":" + String(spo2) + "}";
int code = http.POST(body);   // 202 = accepted
http.end();`}</pre>
        <p>
          SMS: if <code>SIM800L_URL</code> is set, home &quot;Visit today&quot; and &quot;Come now&quot; alerts are also posted to the ESP32 SIM800L endpoint as <code>{"{to, text}"}</code>.
        </p>
      </section>
      <section className={section}>
        <h2 className={h2}>3 · Home wristband</h2>
        <pre className={code}>{`curl -X POST http://localhost:3000/api/wristband/ingest \\
  -H 'content-type: application/json' \\
  -d '{"wristbandId":"WB-103","hr":104,"spo2":96,"temp":37.9}'`}</pre>
      </section>
      <section className={section}>
        <h2 className={h2}>4 · Lab system</h2>
        <pre className={code}>{`curl -X POST http://localhost:3000/api/patients/m4/labs -b 'sa_user=asha' \\
  -H 'content-type: application/json' -d '{"lactate":2.6,"wbc":15.2,"platelets":180,"creatinine":1.1}'`}</pre>
      </section>
      <section className={section}>
        <h2 className={h2}>5 · Read endpoints</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><code>GET /api/wards</code>: every bed with grade, NEWS2, criteria, trend flags, overdue status</li>
          <li><code>GET /api/patients/:id</code>: full assessment, trends, labs, cultures, antibiotic countdown</li>
          <li><code>GET /api/alerts</code>, <code>GET /api/home</code>, <code>GET /api/quality</code>, <code>GET /api/quality/csv</code></li>
        </ul>
      </section>
      <p className="text-xs text-ink-3">The connection to a real monitor differs by brand and needs approval from hospital IT and biomedical engineering. Many low-cost devices share data only with their maker&apos;s app, so brands must be chosen for open data access.</p>
    </div>
  );
}
