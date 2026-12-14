import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { now, updateContext } from "@/lib/store";
import { parseContext, readJson } from "@/lib/validate";
import { patientView } from "@/lib/views";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/patients/[id]">) {
  return handle(async () => patientView((await ctx.params).id));
}

/** Clinical context: infection tick, skin, wound, masking (beta-blocker, antipyretic, pregnancy), sources… */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/patients/[id]">) {
  return handle(async () => {
    const u = requireUser(req);
    const { id } = await ctx.params;
    const p = updateContext(id, parseContext(await readJson(req), now()), u);
    return p ? patientView(id) : null;
  });
}
