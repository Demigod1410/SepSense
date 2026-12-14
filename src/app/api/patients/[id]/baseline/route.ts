import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { setBaseline } from "@/lib/store";
import type { VitalKey } from "@/lib/types";
import { BadInput, readJson } from "@/lib/validate";

/** Staff can edit a personal baseline, with a reason (Prompt 12). value null = back to automatic. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/patients/[id]/baseline">) {
  return handle(async () => {
    const u = requireUser(req, ["nurse", "doctor", "admin"]);
    const { id } = await ctx.params;
    const b = await readJson(req);
    const key = String(b.key);
    if (!["hr", "rr", "sbp", "spo2", "temp", "sofa"].includes(key)) throw new BadInput("unknown baseline");
    const reason = String(b.reason ?? "").trim();
    if (!reason) throw new BadInput("a reason is required");
    const value = b.value == null || b.value === "" ? null : Number(b.value);
    if (value != null && !Number.isFinite(value)) throw new BadInput("value must be a number");
    return setBaseline(id, key as VitalKey | "sofa", value, reason.slice(0, 200), u);
  });
}
