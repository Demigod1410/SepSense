import { handle } from "@/lib/api";
import { wardView } from "@/lib/views";

export async function GET() {
  return handle(() => wardView());
}
