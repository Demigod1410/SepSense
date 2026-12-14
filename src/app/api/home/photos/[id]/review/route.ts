import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { reviewPhoto } from "@/lib/store";
import { BadInput, readJson } from "@/lib/validate";
import { SOUTHAMPTON } from "@/lib/home";

/** Staff review of a wound photo: Healing / Possible / Likely infection, or a Southampton grade (Prompt 10). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/home/photos/[id]/review">) {
  return handle(async () => {
    const u = requireUser(req);
    const b = await readJson(req);
    const cat = b.category as string | undefined;
    if (cat && !["healing", "possible", "likely"].includes(cat)) throw new BadInput("category must be healing, possible or likely");
    const sg = b.southampton ? String(b.southampton) : undefined;
    if (sg && !SOUTHAMPTON.some((x) => x.grade === sg)) throw new BadInput("unknown Southampton grade");
    const cm = b.rednessCm == null ? undefined : Number(b.rednessCm);
    return reviewPhoto((await ctx.params).id, { category: cat as "healing" | "possible" | "likely" | undefined, southampton: sg, rednessCm: Number.isFinite(cm) ? cm : undefined }, u);
  });
}
