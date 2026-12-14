import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { setSilent } from "@/lib/store";
import type { WardId } from "@/lib/types";
import { BadInput, readJson } from "@/lib/validate";

/** Silent mode: the engine calculates and stores flags but shows nothing to staff (admin only). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/wards/[id]/silent">) {
  return handle(async () => {
    const u = requireUser(req, ["admin"]);
    const { id } = await ctx.params;
    if (!["medical", "surgical", "icu"].includes(id)) throw new BadInput("unknown ward");
    const b = await readJson(req);
    return setSilent(id as WardId, Boolean(b.silent), u);
  });
}
