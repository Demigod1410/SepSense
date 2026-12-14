import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { homeSnapshot } from "@/lib/store";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/home/[id]">) {
  return handle(async () => homeSnapshot((await ctx.params).id));
}
