import type { CSSProperties, ReactNode } from "react";

// Shared class strings so forms and buttons look the same everywhere.
export const inputCls =
  "w-full rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-sm tabular text-ink outline-none transition-colors placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:bg-surface focus:ring-3 focus:ring-[var(--accent-soft)]";
export const labelCls = "mb-1 block text-[11px] font-medium text-ink-2";
export const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-surface shadow-card transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50";
/** Solid accent button; same size as btnSecondary so it lines up in toolbars. */
export const btnAccent =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-transparent bg-accent-fill px-3 py-1 text-xs font-semibold text-white shadow-card transition-all hover:bg-accent-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] disabled:cursor-wait disabled:opacity-60";
export const btnSecondary =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-2 shadow-card transition-all hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:opacity-50";

/** Stagger index for `.animate-in`. */
export const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

export function Card({
  title,
  subtitle,
  right,
  children,
  className = "",
  pad = true,
  style,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
  style?: CSSProperties;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-surface shadow-card ${pad ? "p-4" : ""} ${className}`} style={style}>
      {(title || right) && (
        <div className={`flex items-start justify-between gap-3 ${pad ? "mb-3" : "px-4 pt-4 pb-3"}`}>
          <div>
            {title && <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, right }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="animate-in flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-ink-2">{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

/** "Live" pill with a pinging dot; turns red while the connection is down. */
export function LiveBadge({ at, error }: { at: number; error?: string | null }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium ${
        error ? "border-[var(--g3)]/40 bg-[var(--g3-bg)] text-[var(--g3-ink)]" : "border-line bg-surface text-ink-2 shadow-card"
      }`}
    >
      <span className={`ping h-2 w-2 rounded-full ${error ? "bg-[var(--g3)]" : "bg-[var(--g0)]"}`} />
      {error ? "Connection lost · retrying" : "Live"}
      <span className="tabular text-ink-3">{new Date(at).toLocaleTimeString("en-IN", { hour12: false })}</span>
    </span>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-2xl ${className}`} />;
}

export function SectionLabel({ children, count, tone }: { children: ReactNode; count?: number; tone?: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      {tone && <span className="h-2 w-2 rounded-full" style={{ background: tone }} />}
      <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-2">{children}</h2>
      {count != null && <span className="tabular rounded-full bg-surface-3 px-1.5 text-[11px] font-semibold text-ink-2">{count}</span>}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** Re-keys on value so the `.tick` animation replays when the number changes. */
export function Num({ v, className = "" }: { v: string | number; className?: string }) {
  return (
    <span key={String(v)} className={`tick tabular ${className}`}>
      {v}
    </span>
  );
}
