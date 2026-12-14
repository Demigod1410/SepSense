import type { NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { episodesCsv } from "@/lib/quality";
import type { WardId } from "@/lib/types";
import { qualityView } from "@/lib/views";

/** CSV export of every episode with its time stamps, for the study team (fictional demo data). */
export async function GET(req: NextRequest) {
  return handle(() => {
    const q = qualityView((req.nextUrl.searchParams.get("ward") ?? "all") as WardId | "all");
    return new Response(episodesCsv(q.episodes), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="sepsense-episodes.csv"' },
    });
  });
}
