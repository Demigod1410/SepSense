import { handle } from "@/lib/api";
import { homeSnapshot, store } from "@/lib/store";

export async function GET() {
  return handle(() => {
    const s = store();
    return { patients: [...s.home.keys()].map((id) => homeSnapshot(id)), trainingSet: s.trainingSet };
  });
}
