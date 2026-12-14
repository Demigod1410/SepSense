import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import type { WardId } from "@/lib/types";
import { qualityView } from "@/lib/views";

export async function GET(req: NextRequest) {
  return handle(() => qualityView((req.nextUrl.searchParams.get("ward") ?? "all") as WardId | "all"));
}
