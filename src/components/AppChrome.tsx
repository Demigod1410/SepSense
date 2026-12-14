"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

// ------------------------------------------------------------------ navigation

const LINKS = [
  { href: "/", label: "Ward", icon: "M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" },
  { href: "/round", label: "Enter round", icon: "M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" },
  { href: "/alerts", label: "Alerts", icon: "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9Zm4.3 13a1.94 1.94 0 0 0 3.4 0" },
  { href: "/home", label: "Home", icon: "M3 9.5 12 3l9 6.5M5 8v12h14V8M9 20v-6h6v6" },
  { href: "/quality", label: "Quality", icon: "M3 3v18h18M7 14l4-4 3 3 5-6" },
  { href: "/devices", label: "Devices", icon: "M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M6 5h12v14H6zM10 9h4v6h-4z" },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z" },
  { href: "/about", label: "About the criteria", icon: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14h.01M11 12h1v4h1" },
];

function NavLinks({ active }: { active: string | null }) {
  return (
    <nav className="flex gap-0.5 overflow-x-auto text-sm" aria-label="Main">
      {LINKS.map((l) => {
        const on = active === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={`relative flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition-colors ${
              on ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
            }`}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={l.icon} />
            </svg>
            <span className="hidden xl:inline">{l.label}</span>
            {on && <span className="absolute inset-x-2.5 -bottom-[9px] h-0.5 rounded-full bg-accent" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function Nav() {
  const path = usePathname();
  const active = path === "/" || path.startsWith("/patients") || path === "/admit" ? "/" : LINKS.find((l) => l.href !== "/" && path.startsWith(l.href))?.href ?? null;
  return <NavLinks active={active} />;
}

/** Shown while the pathname is unknown during prerendering. */
export function NavFallback() {
  return <NavLinks active={null} />;
}

// ------------------------------------------------------------------ live clock

export function LiveClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="tabular hidden text-sm font-medium text-ink-2 lg:inline" aria-label="Current time">
      {now == null ? "--:--:--" : new Date(now).toLocaleTimeString("en-IN", { hour12: false })}
    </span>
  );
}

// ------------------------------------------------------------------ theme

type Theme = "light" | "dark";
const KEY = "theme";
const EVENT = "themechange";

function readTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyTheme(t: Theme) {
  const el = document.documentElement;
  el.setAttribute("data-theme", t);
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Runs in <head> before first paint so the saved theme never flashes. Light unless the user picked dark. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");if(t==="dark")document.documentElement.setAttribute("data-theme","dark")}catch(e){}})()`;

const OPTIONS: { value: Theme; label: string; icon: React.ReactNode }[] = [
  {
    value: "light",
    label: "Light",
    icon: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    ),
  },
  { value: "dark", label: "Dark", icon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /> },
];

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "light" as Theme);

  // React's dev remount clears attributes the head script set on <html>; re-apply before paint.
  useLayoutEffect(() => applyTheme(readTheme()), []);

  function choose(next: Theme, e: React.MouseEvent<HTMLButtonElement>) {
    const commit = () => {
      try {
        localStorage.setItem(KEY, next);
      } catch {}
      applyTheme(next);
      window.dispatchEvent(new Event(EVENT));
    };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduce) return commit();
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const root = document.documentElement.style;
    root.setProperty("--vt-x", `${x}px`);
    root.setProperty("--vt-y", `${y}px`);
    root.setProperty("--vt-r", `${radius}px`);
    document.startViewTransition(() => flushSync(commit));
  }

  return (
    <div role="radiogroup" aria-label="Colour theme" className="flex rounded-lg border border-line bg-surface-2 p-0.5">
      {OPTIONS.map((o) => {
        const on = theme === o.value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={on}
            title={`${o.label} theme`}
            onClick={(e) => choose(o.value, e)}
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-all ${
              on ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink"
            }`}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {o.icon}
            </svg>
            <span className="sr-only">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ login chip

export function UserChip() {
  const [u, setU] = useState<{ name: string; role: string } | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/auth", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => live && setU(j.user))
        .catch(() => live && setU(null));
    load();
    window.addEventListener("authchange", load);
    return () => {
      live = false;
      window.removeEventListener("authchange", load);
    };
  }, []);
  if (u === undefined) return <span className="h-7 w-20" />;
  return (
    <Link
      href="/login"
      className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1 text-sm text-ink-2 shadow-card hover:text-ink"
      title={u ? "Switch user" : "Log in"}
    >
      <span className={`h-2 w-2 rounded-full ${u ? "bg-[var(--g0)]" : "bg-[var(--ink-3)]"}`} />
      <span className="max-w-36 truncate">{u ? u.name : "Log in"}</span>
      {u && <span className="hidden rounded bg-surface-3 px-1.5 text-[11px] font-medium uppercase md:inline">{u.role}</span>}
    </Link>
  );
}
