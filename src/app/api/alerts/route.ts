import { handle } from "@/lib/api";
import { alertsView } from "@/lib/views";

export async function GET() {
  return handle(() => alertsView());
}
