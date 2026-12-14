import type { NextRequest } from "next/server";
import { handle, currentUser } from "@/lib/api";
import { advanceRound, SYSTEM } from "@/lib/store";

/** Demo mode: advance simulated time by one round and record that round for every inpatient. */
export async function POST(req: NextRequest) {
  return handle(() => ({ now: advanceRound(currentUser(req) ?? SYSTEM) }));
}
