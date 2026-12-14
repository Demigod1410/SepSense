import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { confirmCall } from "@/lib/store";

/** Mock provider: the patient "pressed 1". */
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/home/calls/[id]/confirm">) {
  return handle(async () => confirmCall((await ctx.params).id) ?? Response.json({ error: "call not ringing" }, { status: 409 }));
}
