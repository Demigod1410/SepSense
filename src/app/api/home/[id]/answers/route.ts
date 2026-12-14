import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { addHomeAnswers, homeSnapshot } from "@/lib/store";
import { readJson } from "@/lib/validate";

/** Daily questions from the patient's phone (no login for the demo). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/home/[id]/answers">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const b = await readJson(req);
    const yes = (k: string) => b[k] === true || b[k] === "yes";
    const hrs = b.hoursSinceUrine == null || b.hoursSinceUrine === "" ? null : Math.max(0, Math.min(72, Number(b.hoursSinceUrine)));
    const h = addHomeAnswers(id, {
      confusion: yes("confusion"),
      hoursSinceUrine: Number.isFinite(hrs as number) ? hrs : null,
      skin: b.skin === "mottled" ? "mottled" : "normal",
      redness: yes("redness"),
      swelling: yes("swelling"),
      pain: yes("pain"),
      warmth: yes("warmth"),
      pus: yes("pus"),
      opening: yes("opening"),
    });
    return h ? homeSnapshot(id) : null;
  });
}
