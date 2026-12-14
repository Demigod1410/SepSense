import { Suspense } from "react";
import { WoundReview } from "@/components/WoundReview";

export default function Page({ params }: PageProps<"/home/review/[photoId]">) {
  return (
    <Suspense fallback={<p className="text-ink-2">Loading…</p>}>
      {params.then(({ photoId }) => (
        <WoundReview photoId={photoId} />
      ))}
    </Suspense>
  );
}
