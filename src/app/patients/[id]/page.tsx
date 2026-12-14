import { Suspense } from "react";
import { PatientView } from "@/components/PatientView";

export default function Page({ params }: PageProps<"/patients/[id]">) {
  return (
    <Suspense fallback={<p className="text-ink-2">Loading patient…</p>}>
      {params.then(({ id }) => (
        <PatientView id={id} />
      ))}
    </Suspense>
  );
}
