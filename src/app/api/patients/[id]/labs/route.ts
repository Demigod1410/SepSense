import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { addLab, now } from "@/lib/store";
import { parseLab, readJson } from "@/lib/validate";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/labs">) {
  return handle(async () => {
    const u = requireUser(req);
    const { id } = await ctx.params;
    const lab = addLab(id, parseLab(await readJson(req), now()), u);
    return lab ? Response.json(lab, { status: 201 }) : null;
  });
}
