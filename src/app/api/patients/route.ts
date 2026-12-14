import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { admit } from "@/lib/store";
import type { WardId } from "@/lib/types";
import { BadInput, readJson } from "@/lib/validate";

export async function POST(req: NextRequest) {
  return handle(async () => {
    const u = requireUser(req);
    const b = await readJson(req);
    const str = (k: string) => {
      const v = String(b[k] ?? "").trim();
      if (!v) throw new BadInput(`${k} is required`);
      return v.slice(0, 120);
    };
    const ward = str("ward") as WardId;
    if (!["medical", "surgical", "icu"].includes(ward)) throw new BadInput("ward must be medical, surgical or icu");
    const age = Number(b.age);
    const weightKg = Number(b.weightKg);
    if (!(age >= 0 && age <= 120)) throw new BadInput("age must be 0–120");
    if (!(weightKg >= 1 && weightKg <= 300)) throw new BadInput("weightKg must be 1–300");
    if (b.sex !== "M" && b.sex !== "F") throw new BadInput("sex must be M or F");
    const surgeryAt = b.surgeryAt ? Date.parse(String(b.surgeryAt)) : NaN;
    const p = admit(
      {
        ward,
        bed: str("bed"),
        name: str("name"),
        diagnosis: str("diagnosis"),
        age,
        weightKg,
        sex: b.sex,
        deviceId: String(b.deviceId ?? "").trim() || null,
        surgery: b.procedure && Number.isFinite(surgeryAt) ? { procedure: String(b.procedure).slice(0, 120), at: surgeryAt } : null,
        context: { infectionSuspected: Boolean(b.infectionSuspected), usualSbp: b.usualSbp ? Number(b.usualSbp) : null },
      },
      u,
    );
    if (!p) throw new BadInput("bed already in use", 409);
    return Response.json(p, { status: 201 });
  });
}
