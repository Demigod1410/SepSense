import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { addHomePhoto, homeSnapshot } from "@/lib/store";
import { BadInput, readJson } from "@/lib/validate";

/** Wound photo upload (resized JPEG data URL from the phone, max ~1.5 MB). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/home/[id]/photos">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const b = await readJson(req);
    const d = String(b.dataUrl ?? "");
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(d) || d.length > 2_000_000) throw new BadInput("dataUrl must be a JPEG/PNG/WebP data URL under 1.5 MB");
    return addHomePhoto(id, d, Boolean(b.consent)) ? homeSnapshot(id) : null;
  });
}
