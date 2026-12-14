import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { bloodsAction } from "@/lib/store";
import { BadInput, readJson } from "@/lib/validate";

/** "Requested" / "Sample sent" / "Results entered" buttons on the Send-sepsis-bloods banner. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/bloods">) {
  return handle(async () => {
    const u = requireUser(req);
    const { id } = await ctx.params;
    const b = await readJson(req);
    if (!["requested", "sent", "results"].includes(String(b.action))) throw new BadInput("action must be requested, sent or results");
    return bloodsAction(id, b.action as "requested" | "sent" | "results", u) ?? Response.json({ error: "no bloods flag for this patient" }, { status: 409 });
  });
}
