import { Suspense } from "react";
import { HomePatientPage } from "@/components/HomePatientPage";

export default function Page({ params }: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<p className="text-ink-2">Loading…</p>}>
      {params.then(({ id }) => (
        <HomePatientPage id={id} />
      ))}
    </Suspense>
  );
}
