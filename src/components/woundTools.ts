// Wound photo measurement (Prompt 10), all in the browser. No trained model: colour rules plus staff input.
// Sticker: white / grey / red / green / blue patches + cm ruler. Redness: corrected red pixels near the incision line.

export interface Rgb {
  r: number;
  g: number;
  b: number;
}
const near = (p: Rgb, q: Rgb, tol: number) => Math.abs(p.r - q.r) < tol && Math.abs(p.g - q.g) < tol && Math.abs(p.b - q.b) < tol;
const PATCH = { red: { r: 229, g: 57, b: 53 }, green: { r: 67, g: 160, b: 71 }, blue: { r: 30, g: 136, b: 229 }, grey: { r: 128, g: 128, b: 128 } };

export async function loadImage(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  const scale = Math.min(1, 900 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { canvas: c, data: ctx.getImageData(0, 0, c.width, c.height) };
}

/** Finds the calibration sticker by its saturated red, green and blue patches and its grey patch. */
export function detectSticker(d: ImageData) {
  const found = { red: [] as [number, number][], green: [] as [number, number][], blue: [] as [number, number][], grey: [] as [number, number][] };
  const px = d.data;
  for (let y = 0; y < d.height; y += 2)
    for (let x = 0; x < d.width; x += 2) {
      const i = (y * d.width + x) * 4;
      const p = { r: px[i], g: px[i + 1], b: px[i + 2] };
      for (const k of ["red", "green", "blue", "grey"] as const) if (near(p, PATCH[k], k === "grey" ? 14 : 45)) found[k].push([x, y]);
    }
  const enough = (a: [number, number][]) => a.length > (d.width * d.height) / 4 / 4000;
  const ok = enough(found.red) && enough(found.green) && enough(found.blue);
  const greyMean = found.grey.length
    ? found.grey.reduce((m, [x, y]) => {
        const i = (y * d.width + x) * 4;
        return { r: m.r + px[i], g: m.g + px[i + 1], b: m.b + px[i + 2] };
      }, { r: 0, g: 0, b: 0 })
    : null;
  const grey = greyMean ? { r: greyMean.r / found.grey.length, g: greyMean.g / found.grey.length, b: greyMean.b / found.grey.length } : null;
  // Per-channel gain so the grey patch reads neutral 128.
  const gain = grey ? { r: 128 / grey.r, g: 128 / grey.g, b: 128 / grey.b } : { r: 1, g: 1, b: 1 };
  return { ok, gain };
}

export interface Pt {
  x: number;
  y: number;
}

/** Maximum perpendicular distance (cm) of red skin pixels from the incision line, within 8 cm of it. */
export function measureRedness(d: ImageData, line: [Pt, Pt], pxPerCm: number, gain: Rgb, stickerTop?: number) {
  const [a, b] = line;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = d.data;
  let max = 0;
  const hits: Pt[] = [];
  for (let y = 0; y < d.height; y += 2) {
    if (stickerTop != null && y >= stickerTop) break;
    for (let x = 0; x < d.width; x += 2) {
      const t = ((x - a.x) * dx + (y - a.y) * dy) / (len * len);
      if (t < 0 || t > 1) continue;
      const dist = Math.abs((x - a.x) * dy - (y - a.y) * dx) / len;
      if (dist > 8 * pxPerCm || dist < 0.15 * pxPerCm) continue;
      const i = (y * d.width + x) * 4;
      const r = px[i] * gain.r;
      const g = px[i + 1] * gain.g;
      const bl = px[i + 2] * gain.b;
      if (r > 120 && r - g > 70 && r - bl > 60 && g < 150) {
        hits.push({ x, y });
        if (dist > max) max = dist;
      }
    }
  }
  return { cm: Math.round((max / pxPerCm) * 10) / 10, hits };
}
