import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { addCulture, now } from "@/lib/store";
import type { CultureSite } from "@/lib/types";
import { BadInput, readJson, SITES, time } from "@/lib/validate";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/cultures">) {
  return handle(async () => {
    const u = requireUser(req);
    const { id } = await ctx.params;
    const b = await readJson(req);
    if (!SITES.includes(b.site as CultureSite)) throw new BadInput(`site must be one of ${SITES.join(", ")}`);
    const c = addCulture(id, { site: b.site as CultureSite, collectedAt: time(b, now()) }, u);
    return c ? Response.json(c, { status: 201 }) : null;
  });
}
