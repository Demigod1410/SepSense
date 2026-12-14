import { handle } from "@/lib/api";
import { resetStore } from "@/lib/store";

/** Re-seed the fictional demo data and reset the simulated clock. */
export async function POST() {
  return handle(() => {
    resetStore();
    return { ok: true };
  });
}
