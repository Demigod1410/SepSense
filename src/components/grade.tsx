import type { Grade } from "@/lib/types";

export const GRADE_NAMES = ["Stable", "Watch", "SIRS", "Pre-sepsis", "Sepsis", "Septic shock"] as const;
export const GRADE_ACTION_SHORT = [
  "Routine observations",
  "Recheck in 4–6 h",
  "Doctor: infection?",
  "Send sepsis bloods now",
  "Sepsis care now",
  "Critical care now",
] as const;

/** Each grade has its own shape and number, so colour is never the only cue. */
export function GradeIcon({ grade, size = 18 }: { grade: Grade; size?: number }) {
  const fill = `var(--g${grade})`;
  const ink = grade === 1 || grade === 2 ? "#3d2a00" : "#fff";
  const shape = [
    <circle key="0" cx="12" cy="12" r="10" fill={fill} />,
    <path key="1" d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill={fill} />,
    <rect key="2" x="3" y="3" width="18" height="18" rx="9" ry="4" fill={fill} />,
    <path key="3" d="M12 2 23 21.5H1Z" fill={fill} />,
    <rect key="4" x="2" y="2" width="20" height="20" rx="3" fill={fill} />,
    <path key="5" d="M7.6 1.5h8.8l6.1 6.1v8.8l-6.1 6.1H7.6l-6.1-6.1V7.6Z" fill={fill} />,
  ][grade];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      {shape}
      <text x="12" y={grade === 3 ? 18 : 16.5} textAnchor="middle" fontSize="11" fontWeight="700" fill={ink}>
        {grade}
      </text>
    </svg>
  );
}

export function GradeBadge({ grade, label, big }: { grade: Grade; label?: string | null; big?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${big ? "px-3 py-1.5 text-base" : "px-2 py-0.5 text-xs"}`}
      style={{ background: `var(--g${grade}-bg)`, color: `var(--g${grade}-ink)` }}
    >
      <GradeIcon grade={grade} size={big ? 22 : 16} />
      Grade {grade} · {label ?? GRADE_NAMES[grade]}
    </span>
  );
}

/** Colour legend shown at the top of the ward page (Prompt 3). */
export function GradeLegend({ counts, onPick, active }: { counts?: number[]; onPick?: (g: Grade) => void; active?: Grade | null }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="list" aria-label="Grade legend">
      {([0, 1, 2, 3, 4, 5] as Grade[]).map((g) => (
        <button
          key={g}
          role="listitem"
          onClick={() => onPick?.(g)}
          className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
            active === g ? "border-accent ring-3 ring-[var(--accent-soft)]" : "border-line hover:border-line-strong"
          }`}
          style={{ background: `var(--g${g}-bg)` }}
        >
          <GradeIcon grade={g} size={20} />
          <span className="leading-tight">
            <span className="block text-sm font-semibold" style={{ color: `var(--g${g}-ink)` }}>
              {g} {GRADE_NAMES[g]}
              {counts && <span className="tabular ml-1.5 font-bold">· {counts[g]}</span>}
            </span>
            <span className="block text-[11px] text-ink-2">{GRADE_ACTION_SHORT[g]}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

export function news2BandLabel(total: number, red: boolean) {
  if (total >= 7) return { text: "High", grade: 4 as Grade };
  if (total >= 5) return { text: "Medium", grade: 3 as Grade };
  if (red) return { text: "Low–medium (red param)", grade: 3 as Grade };
  return { text: total > 0 ? "Low" : "Very low", grade: (total > 0 ? 1 : 0) as Grade };
}
