import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { ingestMonitor, now } from "@/lib/store";
import { BadInput, errorResponse, parseObservation } from "@/lib/validate";

/**
 * Monitor / bedside device feed. Body: one reading or an array (≤500): {deviceId, hr, rr, spo2, sbp, dbp, temp, t?}.
 * Optional MONITOR_API_KEY env var, sent as x-api-key.
 */
export async function POST(req: NextRequest) {
  const key = process.env.MONITOR_API_KEY;
  if (key && req.headers.get("x-api-key") !== key) return Response.json({ error: "bad api key" }, { status: 401 });
  return handle(async () => {
    const body = await req.json().catch(() => null);
    const items = Array.isArray(body) ? body : [body];
    if (!items.length || items.length > 500 || items.some((x) => !x || typeof x !== "object")) throw new BadInput("body must be a reading or an array of up to 500");
    const results = [];
    for (const it of items as Record<string, unknown>[]) {
      try {
        const dev = String(it.deviceId ?? it.monitorId ?? "");
        const o = parseObservation({ ...it, confirmImplausible: true }, now());
        const r = ingestMonitor(dev, o);
        results.push(r ?? { deviceId: dev, error: "unknown device id" });
      } catch (e) {
        results.push({ error: (await errorResponse(e).json()).error });
      }
    }
    return Response.json({ accepted: results.filter((r) => !("error" in r)).length, results }, { status: 202 });
  });
}
