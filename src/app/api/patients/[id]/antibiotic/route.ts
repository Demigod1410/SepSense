import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { giveAntibiotic } from "@/lib/store";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/antibiotic">) {
  return handle(async () => {
    const u = requireUser(req);
    return giveAntibiotic((await ctx.params).id, u);
  });
}
