import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";
import { store, updateSettings } from "@/lib/store";
import { BadInput, readJson } from "@/lib/validate";

export async function GET() {
  return handle(() => ({ settings: store().settings, defaults: DEFAULT_SETTINGS, wards: Object.values(store().wards) }));
}

export async function PATCH(req: NextRequest) {
  return handle(async () => {
    const u = requireUser(req, ["admin"]);
    const b = await readJson(req);
    const patch: Partial<Settings> = {};
    for (const [k, v] of Object.entries(b)) {
      if (!(k in DEFAULT_SETTINGS)) throw new BadInput(`unknown setting ${k}`);
      if (k === "hospitalName") patch.hospitalName = String(v).slice(0, 80);
      else if (k === "cusumSigma") {
        const o = v as Record<string, unknown>;
        const sig = {} as Settings["cusumSigma"];
        for (const kk of Object.keys(DEFAULT_SETTINGS.cusumSigma) as (keyof Settings["cusumSigma"])[]) {
          const n = Number(o?.[kk] ?? store().settings.cusumSigma[kk]);
          if (!(n > 0 && n < 100)) throw new BadInput(`cusumSigma.${kk} must be > 0`);
          sig[kk] = n;
        }
        patch.cusumSigma = sig;
      } else {
        const n = Number(v);
        if (!(n > 0 && n <= 1000)) throw new BadInput(`${k} must be a positive number`);
        (patch as Record<string, number>)[k] = k === "slopeWindow" || k === "homeComeNowConsecutive" ? Math.max(2, Math.round(n)) : n;
      }
    }
    return { settings: updateSettings(patch, u) };
  });
}
