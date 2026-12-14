"use client";
// Bedside unit check: reads the board's serial output in the browser (Web Serial, Chrome/Edge) and checks every
// parameter it monitors. Same line format and stale-data rules as scripts/vitals_monitor.py.
// Demonstration only, not a medical device.
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { notify } from "./toast";
import { btnPrimary, btnSecondary, Card, PageHeader } from "./ui";
import { send } from "./usePoll";

// ------------------------------------------------------------------ Web Serial (minimal types)
interface SerialPortLike {
  open(o: { baudRate: number }): Promise<void>;
  setSignals?(s: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
interface SerialLike {
  requestPort(o?: object): Promise<SerialPortLike>;
  addEventListener(t: "disconnect", cb: () => void): void;
  removeEventListener(t: "disconnect", cb: () => void): void;
}
const serialApi = () => (typeof navigator !== "undefined" ? (navigator as unknown as { serial?: SerialLike }).serial : undefined);
const noSubscribe = () => () => {};

// ------------------------------------------------------------------ parsing (mirrors parse() in vitals_monitor.py)
interface Reading {
  t: number;
  temp: number | null; // object (surface) temperature °C
  ambient: number | null;
  hr: number | null;
  spo2: number | null;
  status: string;
}
export function parseLine(line: string, t: number): Reading | null {
  const p = line.trim().split(",");
  if (p.length !== 6 || p[0] !== "DATA") return null;
  const temp = Number(p[1]);
  const amb = Number(p[2]);
  const hr = Number.parseInt(p[3], 10);
  const spo2 = Number.parseInt(p[4], 10);
  if (p[1].trim() === "" || Number.isNaN(hr) || Number.isNaN(spo2) || !/^-?\d+$/.test(p[3].trim()) || !/^-?\d+$/.test(p[4].trim())) {
    if (!/^(nan|-?inf)/i.test(p[1].trim()) && Number.isNaN(temp)) return null;
  }
  if (Number.isNaN(hr) || Number.isNaN(spo2)) return null;
  return {
    t,
    temp: Number.isFinite(temp) ? temp : null,
    ambient: Number.isFinite(amb) ? amb : null,
    hr: hr > 0 ? hr : null,
    spo2: spo2 > 0 ? spo2 : null,
    status: p[5].trim(),
  };
}

type Mode = "off" | "serial" | "sim";
type SimKind = "normal" | "nofinger" | "unplugged" | "motion";
type Level = "pass" | "warn" | "fail" | "wait";
interface Check {
  name: string;
  level: Level;
  value: string;
  detail: string;
}

const STALE_PULSE = 12_000; // as in the script: pulse values hidden after 12 s without a valid one
const STALE_ALL = 10_000; // whole screen cleared after 10 s without data

export function DeviceCheck() {
  const [mode, setMode] = useState<Mode>("off");
  const [sim, setSim] = useState<SimKind>("normal");
  const [readings, setReadings] = useState<Reading[]>([]);
  const [lines, setLines] = useState<{ t: number; text: string; ok: boolean }[]>([]);
  const [portInfo, setPortInfo] = useState<string>("");
  const [openError, setOpenError] = useState<string | null>(null);
  const [now, setNow] = useState(0); // set by the interval below (no clock read during prerender)
  const [forward, setForward] = useState<string>("");
  const [devices, setDevices] = useState<{ id: string; label: string }[]>([]);
  const [lastPost, setLastPost] = useState<string | null>(null);
  const portRef = useRef<SerialPortLike | null>(null);
  const stopRef = useRef<() => void>(() => {});
  const lastPostAt = useRef(0);
  // false on the server and during hydration, the real value in the browser (avoids a hydration mismatch)
  const supported = useSyncExternalStore(noSubscribe, () => !!serialApi(), () => false);

  // clock for staleness checks
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  // beds that have a monitor / bedside unit id
  useEffect(() => {
    fetch("/api/wards")
      .then((r) => r.json())
      .then((j) => setDevices(j.beds.filter((b: { deviceId: string | null }) => b.deviceId).map((b: { deviceId: string; bed: string; name: string }) => ({ id: b.deviceId, label: `${b.bed} · ${b.name} (${b.deviceId})` }))))
      .catch(() => {});
  }, []);

  const onLine = (text: string) => {
    const t = Date.now();
    const r = parseLine(text, t);
    setLines((l) => [...l.slice(-39), { t, text: text.trim(), ok: !!r }]);
    if (r) setReadings((rs) => [...rs.filter((x) => x.t > t - 120_000), r]);
  };

  // forward HR and SpO₂ (never the surface temperature) to the monitor API, at most every 5 s
  useEffect(() => {
    const r = readings.at(-1);
    if (!forward || !r || r.hr == null || r.spo2 == null || r.t - lastPostAt.current < 5000) return;
    lastPostAt.current = r.t;
    send("/api/monitor/ingest", "POST", { deviceId: forward, hr: r.hr, spo2: r.spo2 }, { quiet: true })
      .then((j) => {
        const x = j.results[0];
        setLastPost(x.error ? `Error: ${x.error}` : `Sent HR ${r.hr}, SpO₂ ${r.spo2}${x.stored ? " · stored" : " · live value (stored every 15 min)"}${x.unconfirmed?.length ? " · marked UNCONFIRMED for nurse" : ""}`);
      })
      .catch((e) => setLastPost(`Error: ${e.message}`));
  }, [readings, forward]);

  const stop = async () => {
    stopRef.current();
    stopRef.current = () => {};
    try {
      await portRef.current?.close();
    } catch {}
    portRef.current = null;
    setMode("off");
  };
  useEffect(() => () => stopRef.current(), []);

  const connect = async () => {
    const api = serialApi();
    if (!api) return;
    setOpenError(null);
    try {
      const port = await api.requestPort();
      await port.open({ baudRate: 115200 });
      // ESP32-C3/S3 native USB: Chrome opens with DTR and RTS asserted, which can hold the chip in reset or the
      // ROM download mode. Releasing both gives a clean normal boot (the board restarts and prints its banner).
      try {
        await port.setSignals?.({ dataTerminalReady: false, requestToSend: false });
      } catch {}
      portRef.current = port;
      const info = port.getInfo();
      setPortInfo(info.usbVendorId != null ? `USB ${info.usbVendorId.toString(16).padStart(4, "0")}:${(info.usbProductId ?? 0).toString(16).padStart(4, "0")}` : "serial port");
      setMode("serial");
      setReadings([]);
      setLines([]);
      let alive = true;
      const reader = port.readable!.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
      const onDisc = () => {
        onLine("ERR,board disconnected (USB unplugged?)");
        void stop();
      };
      api.addEventListener("disconnect", onDisc);
      stopRef.current = () => {
        alive = false;
        api.removeEventListener("disconnect", onDisc);
        reader.cancel().catch(() => {});
      };
      let buf = "";
      (async () => {
        try {
          while (alive) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += value;
            const parts = buf.split(/\r?\n/);
            buf = parts.pop() ?? "";
            parts.filter((x) => x.trim()).forEach(onLine);
          }
        } catch (e) {
          onLine(`ERR,${e instanceof Error ? e.message : e}`);
        } finally {
          reader.releaseLock();
        }
      })();
      notify("Board connected at 115200 baud");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/No port selected/i.test(msg)) return;
      const hint = /Failed to open|access|permission|busy/i.test(msg)
        ? "The port is busy or not permitted. Close the Arduino serial monitor and vitals_monitor.py, check the udev rule / uucp group, then unplug and replug the board."
        : "";
      setOpenError(`Could not open the port: ${msg}. ${hint}`);
      notify(`Could not open the port: ${msg}`, "bad");
    }
  };

  // simulator (same values as vitals_monitor.py --sim), with fault modes to test the checks
  useEffect(() => {
    if (mode !== "sim") return;
    const id = setInterval(() => {
      if (sim === "unplugged") return;
      const r = (a: number, b: number) => a + Math.random() * (b - a);
      if (sim === "nofinger") onLine(`DATA,${r(25, 27).toFixed(2)},27.0,0,0,NO_FINGER`);
      else if (sim === "motion") onLine(`DATA,${r(33, 35).toFixed(2)},27.0,${Math.round(r(55, 140))},${Math.round(r(88, 99))},OK`);
      else onLine(`DATA,${r(33, 35).toFixed(2)},27.0,${Math.round(r(72, 80))},98,OK`);
    }, 2000);
    return () => clearInterval(id);
  }, [mode, sim]);

  // ------------------------------------------------------------------ checks
  const last = readings.at(-1);
  const lastLineAt = lines.filter((l) => l.ok).at(-1)?.t ?? 0;
  const dataAge = lastLineAt ? now - lastLineAt : Infinity;
  const live = mode !== "off" && dataAge < STALE_ALL;
  const lastValid = (k: "hr" | "spo2" | "temp" | "ambient") => [...readings].reverse().find((r) => r[k] != null);
  const hrR = lastValid("hr");
  const spR = lastValid("spo2");
  const showHr = live && hrR && now - hrR.t < STALE_PULSE && last?.status !== "NO_FINGER" ? hrR.hr : null;
  const showSp = live && spR && now - spR.t < STALE_PULSE && last?.status !== "NO_FINGER" ? spR.spo2 : null;
  const showT = live ? (last?.temp ?? null) : null;
  const recent = readings.filter((r) => r.t > now - 60_000);
  // readings per minute over the data actually received (up to the last 60 s)
  const span = recent.length > 1 ? Math.max(5_000, now - recent[0].t) : 60_000;
  const rate = Math.round((recent.length / span) * 60_000);
  // Ignore the ESP32 boot banner: check the format only from the first DATA line on.
  const firstData = lines.findIndex((l) => l.ok);
  const recentLines = firstData < 0 ? [] : lines.slice(firstData).slice(-30);
  const badLines = recentLines.filter((l) => !l.ok && !/^(ERR|INFO),/.test(l.text)).length;
  const hrs = recent.map((r) => r.hr).filter((x): x is number => x != null);
  const sd = hrs.length > 3 ? Math.sqrt(hrs.reduce((a, x) => a + (x - hrs.reduce((s, y) => s + y, 0) / hrs.length) ** 2, 0) / hrs.length) : null;
  const errLine = [...lines].reverse().find((l) => /^ERR,/.test(l.text));
  const infoLine = [...lines].reverse().find((l) => /^INFO,/.test(l.text));

  const wait = (name: string): Check => ({ name, level: "wait", value: "–", detail: "Waiting for data" });
  const checks: Check[] =
    mode === "off"
      ? []
      : [
          { name: "Connection", level: "pass", value: mode === "sim" ? "Simulated" : portInfo || "Serial", detail: mode === "sim" ? "SIMULATED DATA (no board)" : "Port open at 115200 baud" },
          lastLineAt === 0
            ? { name: "Data stream", level: "wait", value: "–", detail: "No DATA line received yet" }
            : live
              ? { name: "Data stream", level: rate >= 10 ? "pass" : "warn", value: `${rate}/min`, detail: `Last line ${Math.round(dataAge / 1000)} s ago${rate < 10 ? " · slower than expected" : ""}` }
              : { name: "Data stream", level: "fail", value: "stopped", detail: "No data from the board for more than 10 s. Check the USB cable." },
          recentLines.length
            ? { name: "Line format", level: badLines === 0 ? "pass" : badLines < 4 ? "warn" : "fail", value: `${recentLines.length - badLines}/${recentLines.length} valid`, detail: "Expected DATA,object_C,ambient_C,hr,spo2,status" }
            : wait("Line format"),
          !last
            ? wait("Sensor status")
            : { name: "Sensor status", level: last.status === "OK" ? "pass" : last.status === "NO_FINGER" ? "warn" : "fail", value: last.status, detail: last.status === "NO_FINGER" ? "Place a finger on the MAX30102 sensor" : last.status === "OK" ? "Pulse sensor reports a good signal" : "Board reported a sensor problem" },
          !last
            ? wait("Heart rate")
            : showHr == null
              ? { name: "Heart rate", level: last.status === "NO_FINGER" ? "warn" : "fail", value: "--", detail: last.status === "NO_FINGER" ? "No finger on the sensor" : "No valid heart rate in the last 12 s" }
              : { name: "Heart rate", level: showHr < 20 || showHr > 250 ? "fail" : showHr < 40 || showHr > 180 ? "warn" : "pass", value: `${showHr} bpm`, detail: showHr < 20 || showHr > 250 ? "Implausible (would need nurse confirmation)" : showHr < 40 || showHr > 180 ? "Unusual value: check contact" : "Plausible" },
          !last
            ? wait("SpO₂")
            : showSp == null
              ? { name: "SpO₂", level: last.status === "NO_FINGER" ? "warn" : "fail", value: "--", detail: last.status === "NO_FINGER" ? "No finger on the sensor" : "No valid SpO₂ in the last 12 s" }
              : { name: "SpO₂", level: showSp < 50 ? "fail" : showSp < 85 ? "warn" : "pass", value: `${showSp} %`, detail: showSp < 50 ? "Implausible (probe off?)" : showSp < 85 ? "Low: check probe position before trusting it" : "Plausible" },
          !last
            ? wait("Surface temperature")
            : showT == null
              ? { name: "Surface temperature", level: "fail", value: "--", detail: "Sensor returned NaN / no value" }
              : { name: "Surface temperature", level: showT < 28 || showT > 41 ? "warn" : "pass", value: `${showT.toFixed(1)} °C`, detail: showT < 28 ? "Low: sensor may not be on skin" : "Skin surface reading. Not core temperature, so it is not used for NEWS2." },
          !last
            ? wait("Ambient temperature")
            : last.ambient == null
              ? { name: "Ambient temperature", level: "warn", value: "--", detail: "No ambient value" }
              : { name: "Ambient temperature", level: last.ambient < 10 || last.ambient > 45 ? "warn" : "pass", value: `${last.ambient.toFixed(1)} °C`, detail: "Sensor die / room temperature" },
          sd == null
            ? { name: "Pulse stability", level: "wait", value: "–", detail: "Needs a few heart-rate readings" }
            : { name: "Pulse stability", level: sd < 8 ? "pass" : sd < 20 ? "warn" : "fail", value: `±${sd.toFixed(1)} bpm`, detail: sd < 8 ? "Steady over the last minute" : "Jumping values: movement or loose finger?" },
        ];
  const fails = checks.filter((c) => c.level === "fail").length;
  const warns = checks.filter((c) => c.level === "warn").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bedside unit check"
        subtitle={
          <>
            Reads the ESP32 / MAX30102 board over USB in this browser and checks every parameter it monitors. Same format as <code className="font-mono text-xs">scripts/vitals_monitor.py</code>. Demonstration only, not a medical device. <Link className="underline" href="/devices">All devices</Link>
          </>
        }
        right={
          <div className="flex flex-wrap gap-2">
            {mode === "off" ? (
              <>
                <button className={btnPrimary} onClick={connect} disabled={!supported}>
                  Connect board (USB)
                </button>
                <button
                  className={btnSecondary}
                  onClick={() => {
                    setReadings([]);
                    setLines([]);
                    setMode("sim");
                  }}
                >
                  Simulate (no board)
                </button>
              </>
            ) : (
              <button className={btnSecondary} onClick={stop}>
                Disconnect
              </button>
            )}
          </div>
        }
      />
      {!supported && (
        <p className="rounded-xl bg-[var(--g1-bg)] px-3 py-2 text-sm text-[var(--g1-ink)]">
          This browser has no Web Serial. Use Chrome or Edge on a laptop, or run <code className="font-mono">.venv/bin/python scripts/vitals_monitor.py</code>. Simulation works everywhere.
        </p>
      )}
      {mode === "sim" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <b className="text-[var(--g3-ink)]">SIMULATED DATA.</b> Test the checks:
          {(
            [
              ["normal", "Normal"],
              ["nofinger", "No finger"],
              ["motion", "Movement"],
              ["unplugged", "Cable unplugged"],
            ] as [SimKind, string][]
          ).map(([k, l]) => (
            <button key={k} onClick={() => setSim(k)} className={sim === k ? btnPrimary : btnSecondary}>
              {l}
            </button>
          ))}
        </div>
      )}

      {/* tiles as on the board's screen */}
      <div className="grid gap-3 md:grid-cols-3">
        <Tile title="Heart rate (bpm)" value={showHr != null ? String(showHr) : "--"} color="#b3261e" pts={recent.map((r) => r.hr)} />
        <Tile title="SpO₂ (%)" value={showSp != null ? String(showSp) : "--"} color="#0f766e" pts={recent.map((r) => r.spo2)} />
        <Tile title="Surface temperature (°C)" value={showT != null ? showT.toFixed(1) : "--"} color="#a65a00" pts={recent.map((r) => r.temp)} />
      </div>
      <p className="text-center text-sm text-ink-2">
        {mode === "off"
          ? (openError ?? (supported ? "Waiting for the board: click “Connect board (USB)” and choose the “USB JTAG/serial debug unit” port." : "Waiting for the board: this browser cannot read USB serial; open the page in Chrome or Edge."))
          : live
            ? `${mode === "sim" ? "SIMULATED DATA. " : ""}Sensor status: ${last?.status ?? "–"}`
            : errLine
              ? errLine.text.slice(4)
              : infoLine && lastLineAt === 0
                ? `Board says: ${infoLine.text.slice(5)}`
                : lines.length && lastLineAt === 0
                  ? "Board connected and talking, waiting for the first DATA line…"
                  : "No data from the board. Check the USB cable."}
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card
          title="Parameter checks"
          subtitle={mode === "off" ? "Connect the board or start the simulation" : fails ? `${fails} failing, ${warns} warning` : warns ? `${warns} warning` : "All checks passing"}
        >
          {checks.length === 0 ? (
            <p className="text-sm text-ink-2">No device connected.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {checks.map((c) => (
                  <tr key={c.name} className="border-t border-line first:border-0">
                    <td className="py-2 pr-2">
                      <LevelBadge l={c.level} />
                    </td>
                    <td className="py-2 pr-3 font-semibold">{c.name}</td>
                    <td className="py-2 pr-3 tabular">{c.value}</td>
                    <td className="py-2 text-xs text-ink-2">{c.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="space-y-4">
          <Card title="Send to the dashboard" subtitle="Posts HR and SpO₂ to the monitor API for the chosen bed (max every 5 s). Surface temperature is never sent: it is not a core temperature.">
            <select value={forward} onChange={(e) => setForward(e.target.value)} className="w-full rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-sm">
              <option value="">Do not send</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            {forward && <p className="mt-2 text-xs text-ink-2">{lastPost ?? "Waiting for a reading with both HR and SpO₂…"}</p>}
          </Card>
          <Card title="Serial log" subtitle="Last 40 lines from the board">
            <pre className="max-h-64 overflow-auto rounded-lg bg-surface-2 p-2 font-mono text-[11px] leading-relaxed">
              {lines.length === 0
                ? "–"
                : lines
                    .slice()
                    .reverse()
                    .map((l) => `${new Date(l.t).toLocaleTimeString("en-IN", { hour12: false })}  ${l.ok ? "" : /^(ERR|INFO),/.test(l.text) ? "! " : "? "}${l.text}`)
                    .join("\n")}
            </pre>
          </Card>
        </div>
      </div>
      <Card title="If the board is not found" subtitle="Linux (this laptop runs EndeavourOS)">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            USB serial ports belong to the <code className="font-mono">uucp</code> group. Add your user once, then log out and back in: <code className="font-mono">sudo usermod -aG uucp $USER</code>
          </li>
          <li>Check the cable carries data (some cables are charge-only) and that the board shows up as /dev/ttyACM0 or /dev/ttyUSB0.</li>
          <li>Close the Arduino serial monitor or the Python screen first: only one program can open the port at a time.</li>
        </ul>
      </Card>
    </div>
  );
}

function LevelBadge({ l }: { l: Level }) {
  const s = {
    pass: ["✓ Pass", "var(--g0-bg)", "var(--g0-ink)"],
    warn: ["! Check", "var(--g1-bg)", "var(--g1-ink)"],
    fail: ["✗ Fail", "var(--g4-bg)", "var(--g4-ink)"],
    wait: ["… Wait", "var(--surface-3)", "var(--ink-3)"],
  }[l];
  return (
    <span className="inline-block w-16 rounded-md px-1.5 py-0.5 text-center text-xs font-bold" style={{ background: s[1], color: s[2] }}>
      {s[0]}
    </span>
  );
}

function Tile({ title, value, color, pts }: { title: string; value: string; color: string; pts: (number | null)[] }) {
  const xs = pts.filter((x): x is number => x != null);
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const path = xs.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(1, xs.length - 1)) * 200).toFixed(1)},${(36 - ((v - lo) / (hi - lo || 1)) * 32).toFixed(1)}`).join("");
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 text-center shadow-card">
      <div className="text-sm text-ink-2">{title}</div>
      <div key={value} className="tick text-6xl font-bold tabular" style={{ color }}>
        {value}
      </div>
      <svg viewBox="0 0 200 40" className="mt-2 h-10 w-full" preserveAspectRatio="none" aria-hidden>
        {xs.length > 1 && <path d={path} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      </svg>
    </div>
  );
}
