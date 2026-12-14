import { Suspense } from "react";
import { RoundEntry } from "@/components/RoundEntry";

export default function Page() {
  return (
    <Suspense fallback={<p className="text-ink-2">Loading…</p>}>
      <RoundEntry />
    </Suspense>
  );
}
