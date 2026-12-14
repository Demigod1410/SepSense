import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { addHomeReading, homeSnapshot, store } from "@/lib/store";
import { readJson } from "@/lib/validate";

/** "Simulate wristband": posts one reading (normal, moderate or high risk) through the same path as the device. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/home/[id]/simulate">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const h = store().home.get(id);
    if (!h) return null;
    const b = await readJson(req).catch(() => ({}) as Record<string, unknown>);
    const j = (x: number) => Math.round((x + (Math.random() * 2 - 1) * 2) * 10) / 10;
    const pat = String(b.pattern ?? "normal");
    const r = pat === "high" ? { hr: j(136), spo2: 93, temp: j(38.6) } : pat === "moderate" ? { hr: j(104), spo2: 95, temp: j(38.2) } : { hr: j(80), spo2: 98, temp: 36.9 };
    if (!h.wristbandId) h.wristbandId = `WB-${id.toUpperCase()}`;
    addHomeReading(h.wristbandId, r);
    return homeSnapshot(id);
  });
}
