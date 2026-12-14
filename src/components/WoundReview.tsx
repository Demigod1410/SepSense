"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SOUTHAMPTON, southamptonCategory, southamptonLevel, type HomePatient } from "@/lib/home";
import { dateTime } from "./format";
import { notify } from "./toast";
import { btnPrimary, btnSecondary, Card, PageHeader } from "./ui";
import { send, usePoll } from "./usePoll";
import { detectSticker, loadImage, measureRedness, type Pt } from "./woundTools";

interface HomeData {
  patients: { patient: HomePatient }[];
}
type Step = "ruler" | "incision" | "done";

export function WoundReview({ photoId }: { photoId: string }) {
  const { data, reload } = usePoll<HomeData>("/api/home", 30000);
  const canvas = useRef<HTMLCanvasElement>(null);
  const img = useRef<ImageData | null>(null);
  const [sticker, setSticker] = useState<{ ok: boolean; gain: { r: number; g: number; b: number } } | null>(null);
  const [ruler, setRuler] = useState<Pt[]>([]);
  const [line, setLine] = useState<Pt[]>([]);
  const [cm, setCm] = useState<number | null>(null);
  const [grade, setGrade] = useState<string>("");

  const owner = data?.patients.find((p) => p.patient.photos.some((x) => x.id === photoId))?.patient;
  const photo = owner?.photos.find((x) => x.id === photoId);
  const prev = owner?.photos.filter((x) => photo && x.t < photo.t && x.review?.southampton).at(-1);

  function draw(hits: Pt[] = []) {
    const c = canvas.current;
    const d = img.current;
    if (!c || !d) return;
    const ctx = c.getContext("2d")!;
    ctx.putImageData(d, 0, 0);
    ctx.fillStyle = "rgba(0,120,255,.35)";
    for (const h of hits) ctx.fillRect(h.x, h.y, 2, 2);
    ctx.strokeStyle = "#1e6fd6";
    ctx.lineWidth = 3;
    const pts = (a: Pt[], col: string) => {
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      a.forEach((p) => ctx.fillRect(p.x - 4, p.y - 4, 8, 8));
      if (a.length === 2) {
        ctx.beginPath();
        ctx.moveTo(a[0].x, a[0].y);
        ctx.lineTo(a[1].x, a[1].y);
        ctx.stroke();
      }
    };
    pts(ruler, "#7b1fa2");
    pts(line, "#00897b");
  }
  useEffect(() => draw(), [ruler, line]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!photo) return;
    let live = true;
    void loadImage(photo.dataUrl).then(({ canvas: c, data: d }) => {
      if (!live || !canvas.current) return;
      img.current = d;
      canvas.current.width = c.width;
      canvas.current.height = c.height;
      const s = detectSticker(d);
      setSticker(s);
      draw();
    });
    return () => {
      live = false;
    };
  }, [photo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const step: Step = ruler.length < 2 ? "ruler" : line.length < 2 ? "incision" : "done";
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    const p = { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
    if (step === "ruler") setRuler([...ruler, p]);
    else if (step === "incision") setLine([...line, p]);
  };
  const measure = () => {
    if (!img.current || ruler.length < 2 || line.length < 2 || !sticker) return;
    const pxPerCm = Math.hypot(ruler[1].x - ruler[0].x, ruler[1].y - ruler[0].y) / 10;
    const stickerTop = Math.min(ruler[0].y, ruler[1].y) - 2.5 * pxPerCm;
    const m = measureRedness(img.current, [line[0], line[1]], pxPerCm, sticker.gain, stickerTop);
    setCm(m.cm);
    draw(m.hits);
  };
  const save = async () => {
    if (!grade) return notify("Pick a Southampton grade first", "bad");
    const r = await send(`/api/home/photos/${photoId}/review`, "POST", { southampton: grade, rednessCm: cm ?? undefined });
    notify(`Saved: Southampton ${grade} → ${southamptonCategory(grade)}${r.worsening ? " · WORSENING" : ""}${photo?.consent ? " · added to training dataset" : ""}`);
    reload();
  };

  if (!data) return <p className="text-ink-2">Loading…</p>;
  if (!photo || !owner) return <p>Photo not found. <Link className="underline" href="/home">Back to Home</Link></p>;
  const worsening = prev && grade && southamptonLevel(grade) > southamptonLevel(prev.review!.southampton!);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Wound photo grading (Southampton scale)"
        subtitle={
          <>
            {owner.name} · {owner.procedure} · photo {dateTime(photo.t)} · post-op day {Math.floor((photo.t - owner.surgeryAt) / 86400000)} ·{" "}
            <b>AI-assisted measurement, staff confirmed</b>. No trained AI model is used or claimed.
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <p className="mb-2 text-sm">
            {sticker == null ? "Checking for the calibration sticker…" : sticker.ok ? "✓ Calibration sticker detected; colours corrected from its grey patch." : <b className="text-[var(--g4-ink)]">Sticker not found: ask the patient to retake the photo with the sticker next to the wound.</b>}
          </p>
          <p className="mb-2 text-sm font-semibold text-accent-ink">
            {step === "ruler" ? "Step 1: click the 0 cm and the 10 cm marks on the sticker ruler." : step === "incision" ? "Step 2: click both ends of the incision line." : "Step 3: press Measure, then pick the grade."}
          </p>
          <canvas ref={canvas} onClick={click} className="w-full cursor-crosshair rounded-xl border border-line" />
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={btnSecondary} onClick={() => { setRuler([]); setLine([]); setCm(null); }}>
              Reset points
            </button>
            <button className={btnPrimary} disabled={step !== "done" || !sticker?.ok} onClick={measure}>
              Measure redness
            </button>
            {cm != null && <span className="self-center text-lg font-semibold">Maximum redness from incision: {cm} cm</span>}
          </div>
        </Card>
        <Card title="Nurse grade" subtitle="0–I Healing · II–III Watch (not healing well) · IV–V Likely infection (NICE wound criterion)">
          <div className="space-y-1">
            {SOUTHAMPTON.map((g) => (
              <label key={g.grade} className={`flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1 text-sm ${grade === g.grade ? "bg-[var(--accent-soft)]" : "hover:bg-surface-2"}`}>
                <input type="radio" name="g" checked={grade === g.grade} onChange={() => setGrade(g.grade)} className="mt-1" />
                <span>
                  <b>{g.grade}</b> {g.label} <span className="text-xs text-ink-3">→ {g.category === "watch" ? "Watch" : g.category === "likely" ? "Likely infection" : "Healing"}</span>
                </span>
              </label>
            ))}
          </div>
          {prev && (
            <p className="mt-2 text-sm">
              Previous photo: Southampton {prev.review!.southampton}
              {worsening && <b className="ml-2 rounded bg-[var(--g4)] px-2 py-0.5 text-white">Worsening</b>}
            </p>
          )}
          <p className="mt-2 text-xs text-ink-3">
            Consent for training: <b>{photo.consent ? "yes (saved to dataset when graded)" : "no (not saved to dataset)"}</b>. A &quot;Healing&quot; grade never cancels a flag from vitals or questions.
          </p>
          <button onClick={save} className={`${btnPrimary} mt-3 w-full`}>
            Save grade
          </button>
          {photo.review?.southampton && <p className="mt-2 text-sm text-ink-2">Current: Southampton {photo.review.southampton} by {photo.review.by}</p>}
        </Card>
      </div>
    </div>
  );
}
