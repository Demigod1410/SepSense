import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { dismissAlert } from "@/lib/store";
import { readJson } from "@/lib/validate";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/alerts/[id]/dismiss">) {
  return handle(async () => {
    const u = requireUser(req, ["doctor", "admin"]);
    const b = await readJson(req);
    return dismissAlert((await ctx.params).id, String(b.reason ?? "").slice(0, 120), u) ?? Response.json({ error: "alert not open" }, { status: 409 });
  });
}
