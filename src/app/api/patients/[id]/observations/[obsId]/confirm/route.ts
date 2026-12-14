import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { confirmMonitor } from "@/lib/store";
import { readJson } from "@/lib/validate";

/** Nurse confirms (or rejects, e.g. probe slipped off) a monitor value marked "unconfirmed". */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/observations/[obsId]/confirm">) {
  return handle(async () => {
    const u = requireUser(req);
    const { id, obsId } = await ctx.params;
    const b = await readJson(req).catch(() => ({}) as Record<string, unknown>);
    return confirmMonitor(id, obsId, b.accept !== false, u) ? { ok: true } : null;
  });
}
