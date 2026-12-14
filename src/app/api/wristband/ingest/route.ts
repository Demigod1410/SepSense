import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { addHomeReading, now } from "@/lib/store";
import { BadInput, readJson, time } from "@/lib/validate";

/** Home wristband feed: {wristbandId, hr, spo2, temp, rr?, irregular?, t?} every few minutes. */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const b = await readJson(req);
    const n = (k: string, lo: number, hi: number) => {
      if (b[k] == null || b[k] === "") return undefined;
      const v = Number(b[k]);
      if (!(v >= lo && v <= hi)) throw new BadInput(`${k} must be ${lo}–${hi}`);
      return v;
    };
    const h = addHomeReading(String(b.wristbandId ?? ""), { hr: n("hr", 20, 250), spo2: n("spo2", 50, 100), temp: n("temp", 30, 43), rr: n("rr", 4, 60), irregular: b.irregular ? true : undefined, t: time(b, now()) });
    return h ? Response.json({ ok: true, homeId: h.id, flag: h.lastFlag }, { status: 202 }) : Response.json({ error: "unknown wristband id" }, { status: 404 });
  });
}
