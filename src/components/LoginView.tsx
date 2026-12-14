"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { notify } from "./toast";
import { btnSecondary, Card, PageHeader } from "./ui";
import { send } from "./usePoll";

interface U {
  id: string;
  name: string;
  role: string;
}
const ROLE_NOTE: Record<string, string> = {
  nurse: "Enter rounds, labs, cultures, confirm monitor values",
  doctor: "Everything a nurse can, plus acknowledge or dismiss alerts",
  admin: "Settings (design choices) and Silent mode",
};

export function LoginView() {
  const router = useRouter();
  const next = useSearchParams().get("next") ?? "/";
  const [users, setUsers] = useState<U[]>([]);
  const [me, setMe] = useState<U | null>(null);
  useEffect(() => {
    fetch("/api/auth").then((r) => r.json()).then((j) => {
      setUsers(j.users);
      setMe(j.user);
    });
  }, []);
  const login = async (u: U) => {
    await send("/api/auth", "POST", { userId: u.id });
    window.dispatchEvent(new Event("authchange"));
    notify(`Logged in as ${u.name} (${u.role})`);
    router.push(next);
  };
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Log in" subtitle="Role-based demo logins (nurse, doctor, admin). Every entry and edit is written to the audit log with this name." />
      <div className="grid gap-3 sm:grid-cols-2">
        {users.map((u) => (
          <button key={u.id} onClick={() => login(u)} className={`rounded-2xl border bg-surface p-4 text-left shadow-card transition-all hover:-translate-y-0.5 hover:shadow-raised ${me?.id === u.id ? "border-accent" : "border-line"}`}>
            <div className="text-xs font-bold tracking-wide text-accent-ink uppercase">{u.role}</div>
            <div className="text-lg font-semibold">{u.name}</div>
            <div className="text-xs text-ink-2">{ROLE_NOTE[u.role]}</div>
            {me?.id === u.id && <div className="mt-1 text-xs font-semibold text-[var(--g0-ink)]">Current user</div>}
          </button>
        ))}
      </div>
      {me && (
        <Card title="Signed in">
          <button
            className={btnSecondary}
            onClick={async () => {
              await send("/api/auth", "DELETE");
              window.dispatchEvent(new Event("authchange"));
              setMe(null);
            }}
          >
            Log out {me.name}
          </button>
        </Card>
      )}
      <p className="text-xs text-ink-3">Prototype: demo accounts without passwords. A real deployment needs hospital single sign-on.</p>
    </div>
  );
}
