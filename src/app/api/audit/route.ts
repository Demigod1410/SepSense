import type { NextRequest } from "next/server";
import { handle, requireUser } from "@/lib/api";
import { store } from "@/lib/store";

export async function GET(req: NextRequest) {
  return handle(() => {
    requireUser(req, ["admin", "doctor", "nurse"]);
    return { entries: [...store().audit].reverse().slice(0, 300) };
  });
}
