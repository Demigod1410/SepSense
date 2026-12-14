import { Suspense } from "react";
import { LoginView } from "@/components/LoginView";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <LoginView />
    </Suspense>
  );
}
