"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

type Tone = "ok" | "bad" | "info";
interface Toast {
  id: number;
  msg: string;
  tone: Tone;
  link?: { href: string; label: string };
}

export function notify(msg: string, tone: Tone = "ok", link?: Toast["link"]) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("toast", { detail: { msg, tone, link } }));
}

export function Toaster() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as Omit<Toast, "id">;
      const id = ++n;
      setList((l) => [...l.slice(-3), { ...d, id }]);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 5000);
    };
    window.addEventListener("toast", on);
    return () => window.removeEventListener("toast", on);
  }, []);
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          className="animate-in pointer-events-auto rounded-xl border px-3.5 py-2.5 text-sm shadow-float"
          style={{
            background: "var(--surface)",
            borderColor: t.tone === "bad" ? "var(--g4)" : t.tone === "ok" ? "var(--g0)" : "var(--line)",
          }}
        >
          <span style={{ color: t.tone === "bad" ? "var(--g4-ink)" : t.tone === "ok" ? "var(--g0-ink)" : "var(--ink)" }}>{t.msg}</span>
          {t.link && (
            <Link href={t.link.href} className="ml-2 font-semibold text-accent-ink underline">
              {t.link.label}
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
