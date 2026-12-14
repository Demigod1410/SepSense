import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { addObservation, now } from "@/lib/store";
import { parseObservation, readJson } from "@/lib/validate";

/** Nurse round from the bedside tablet. Time and nurse name are added automatically. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/observations">) {
  return handle(async () => {
    const u = requireUser(req, ["nurse", "doctor", "admin"]);
    const { id } = await ctx.params;
    const b = await readJson(req);
    const o = parseObservation(b, now());
    const ob = addObservation(id, { ...o, source: b.source === "device" ? "device" : "nurse", syncedLate: Boolean(b.syncedLate) }, u);
    return ob ? Response.json(ob, { status: 201 }) : null;
  });
}
