import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { patientEvent } from "@/lib/store";
import { BadInput, readJson } from "@/lib/validate";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/events">) {
  return handle(async () => {
    const u = requireUser(req);
    const b = await readJson(req);
    if (!["icu-transfer", "discharge", "death"].includes(String(b.event))) throw new BadInput("event must be icu-transfer, discharge or death");
    return patientEvent((await ctx.params).id, b.event as "icu-transfer" | "discharge" | "death", u);
  });
}
