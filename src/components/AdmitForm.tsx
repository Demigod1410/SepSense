"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { btnPrimary, inputCls as input, labelCls, PageHeader } from "./ui";
import { send } from "./usePoll";

export function AdmitForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Admit patient" subtitle="Fictional data only. Link an ICU bed to its monitor or bedside unit id; readings posted with that id appear on the trend charts." />
      <form
        className="animate-in grid grid-cols-2 gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const v = (k: string) => String(f.get(k) ?? "").trim();
          setBusy(true);
          try {
            const p = await send("/api/patients", "POST", {
              ward: v("ward"),
              bed: v("bed"),
              name: v("name"),
              age: Number(v("age")),
              sex: v("sex"),
              weightKg: Number(v("weightKg")),
              diagnosis: v("diagnosis"),
              deviceId: v("deviceId"),
              procedure: v("procedure"),
              surgeryAt: v("surgeryAt"),
              usualSbp: v("usualSbp"),
              infectionSuspected: f.get("infection") === "on",
            });
            router.push(`/round?bed=${p.id}`);
          } catch {
            setBusy(false);
          }
        }}
      >
        <L t="Ward">
          <select name="ward" className={input}>
            <option value="medical">Medical ward</option>
            <option value="surgical">Surgical ward</option>
            <option value="icu">ICU</option>
          </select>
        </L>
        <L t="Bed">
          <input name="bed" required className={input} placeholder="M-09" />
        </L>
        <L t="Name (fictional)" span>
          <input name="name" required className={input} />
        </L>
        <L t="Age">
          <input name="age" required inputMode="numeric" className={input} />
        </L>
        <L t="Sex">
          <select name="sex" className={input}>
            <option value="F">F</option>
            <option value="M">M</option>
          </select>
        </L>
        <L t="Weight kg">
          <input name="weightKg" required inputMode="decimal" className={input} />
        </L>
        <L t="Usual systolic BP (if known)">
          <input name="usualSbp" inputMode="numeric" className={input} />
        </L>
        <L t="Diagnosis" span>
          <input name="diagnosis" required className={input} />
        </L>
        <L t="Monitor / device id (ICU or bedside unit)">
          <input name="deviceId" className={input} placeholder="MPM-ICU-03" />
        </L>
        <L t="Operation (if surgical)">
          <input name="procedure" className={input} />
        </L>
        <L t="Operation date and time" span>
          <input name="surgeryAt" type="datetime-local" className={input} />
        </L>
        <label className="col-span-2 flex items-center gap-2.5 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm">
          <input type="checkbox" name="infection" className="h-4 w-4" /> Suspected infection
        </label>
        <button disabled={busy} className={`${btnPrimary} col-span-2 py-2`}>
          {busy ? "Admitting…" : "Admit and enter first round"}
        </button>
      </form>
    </div>
  );
}

function L({ t, children, span }: { t: string; children: React.ReactNode; span?: boolean }) {
  return (
    <label className={span ? "col-span-2" : ""}>
      <span className={labelCls}>{t}</span>
      {children}
    </label>
  );
}
