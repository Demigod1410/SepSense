import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { ackAlert } from "@/lib/store";

/** Doctor acknowledgement (time stamped as "doctor review"). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/alerts/[id]/ack">) {
  return handle(async () => {
    const u = requireUser(req, ["doctor", "admin"]);
    return ackAlert((await ctx.params).id, u) ?? Response.json({ error: "alert not open" }, { status: 409 });
  });
}
