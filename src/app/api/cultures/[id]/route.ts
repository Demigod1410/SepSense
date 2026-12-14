import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { updateCulture } from "@/lib/store";
import { BadInput, readJson } from "@/lib/validate";

/** Culture result. A negative result is recorded but never lowers the sepsis grade. */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/cultures/[id]">) {
  return handle(async () => {
    const u = requireUser(req);
    const { id } = await ctx.params;
    const b = await readJson(req);
    if (!["pending", "positive", "negative"].includes(String(b.status))) throw new BadInput("status must be pending, positive or negative");
    return updateCulture(id, { status: b.status as "pending" | "positive" | "negative", organism: b.organism ? String(b.organism).slice(0, 80) : undefined, sensitivities: b.sensitivities ? String(b.sensitivities).slice(0, 200) : undefined }, u);
  });
}
