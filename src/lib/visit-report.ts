// The PDF report of one visit: its details, the notes written during it, and the before/after photos.
import logo from "@/assets/threewire-logo.png.asset.json";
import type { Photo, VisitRow } from "@/lib/db";
import { KIND_LABEL, PHOTO_KINDS, PHOTO_SLOTS, type PhotoKind } from "@/lib/photos";

/** Largest size that fits a w×h picture inside a box without stretching it. */
export function fitInside(w: number, h: number, boxW: number, boxH: number): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w: 0, h: 0 };
  const scale = Math.min(boxW / w, boxH / h);
  return { w: w * scale, h: h * scale };
}

type Positioned = { kind: PhotoKind; slot: number | null };

/** The photo shown at each of the four positions; older photos without a position fill the free ones. */
export function photosByPosition<T extends Positioned>(photos: readonly T[], kind: PhotoKind): (T | null)[] {
  const group = photos.filter((p) => p.kind === kind);
  const loose = group.filter((p) => p.slot === null || !PHOTO_SLOTS.includes(p.slot));
  return PHOTO_SLOTS.map((slot) => group.find((p) => p.slot === slot) ?? loose.shift() ?? null);
}

export const reportFileName = (v: { visitId: string; serial: string }) =>
  `visit-report-${`${v.visitId}-${v.serial}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.pdf`;

const stamp = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—");

function el(tag: string, css: string, text?: string) {
  const node = document.createElement(tag);
  node.style.cssText = css;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return img;
}

/** Downloads a photo and shrinks it so the report stays a reasonable size. */
async function photoData(url: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const objectUrl = URL.createObjectURL(await res.blob());
    try {
      const img = await loadImage(objectUrl);
      const size = fitInside(img.naturalWidth, img.naturalHeight, Math.min(img.naturalWidth, 1400), Math.min(img.naturalHeight, 1400));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(size.w);
      canvas.height = Math.round(size.h);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { data: canvas.toDataURL("image/jpeg", 0.85), w: canvas.width, h: canvas.height };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

/** The top of the report as a DOM block, turned into an image so Arabic names and notes render correctly. */
async function detailsBlock(v: VisitRow): Promise<HTMLElement> {
  const block = el("div", 'width:900px;padding:8px 4px 4px;background:#fff;color:#0f172a;font-family:"Plus Jakarta Sans",Arial,sans-serif;font-size:15px;');

  const head = el("div", "display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:3px solid #0b192e;margin-bottom:18px;");
  const brand = el("div", "display:flex;align-items:center;gap:12px;");
  try {
    const img = await loadImage(logo.url);
    img.style.cssText = "height:46px;width:auto;";
    brand.appendChild(img);
  } catch {
    // The report is still complete without the logo.
  }
  const names = el("div", "");
  names.append(el("div", "font-size:22px;font-weight:700;", "Visit Report"), el("div", "font-size:13px;color:#64748b;margin-top:2px;", "Three Wire ATM"));
  brand.appendChild(names);
  const idBox = el("div", "text-align:right;");
  idBox.append(el("div", "font-size:20px;font-weight:700;", v.visitId), el("div", "font-size:13px;color:#64748b;margin-top:2px;", `Generated ${stamp(new Date().toISOString())}`));
  head.append(brand, idBox);
  block.appendChild(head);

  const rows: [string, string][] = [
    ["Visit Type", v.visitType || v.category], ["Visit Date", v.date],
    ["Client", v.client], ["Governorate", v.location],
    ["Machine Serial", v.serial], ["Machine Name", v.machine],
    ["Inspector", v.inspector || "—"], ["Created By", v.user || "—"],
    ["Status", v.status], ["Verification Code", v.code],
    ["Confirmed", stamp(v.confirmedAt)], ["Reviewed", stamp(v.verifiedAt)],
  ];
  const grid = el("div", "display:grid;grid-template-columns:1fr 1fr;gap:0 24px;margin-bottom:18px;");
  for (const [label, value] of rows) {
    const cell = el("div", "display:flex;gap:10px;padding:8px 0;border-bottom:1px solid #e2e8f0;");
    const val = el("div", "font-weight:600;flex:1;", value);
    val.dir = "auto";
    cell.append(el("div", "width:140px;color:#64748b;font-size:13px;", label), val);
    grid.appendChild(cell);
  }
  block.appendChild(grid);

  block.appendChild(el("div", "font-size:16px;font-weight:700;margin-bottom:8px;", "Visit Notes"));
  const notes = v.notes.trim();
  const box = el(
    "div",
    `padding:12px 14px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;white-space:pre-wrap;line-height:1.6;${notes ? "" : "color:#64748b;"}`,
    notes || "No notes were written for this visit.",
  );
  box.dir = "auto";
  block.appendChild(box);
  return block;
}

export async function buildVisitReport(v: VisitRow, photos: readonly Photo[]): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const margin = 12;
  const width = 210 - margin * 2;
  const bottom = 297 - margin;

  const host = el("div", "position:fixed;left:-20000px;top:0;width:908px;background:#fff;");
  document.body.appendChild(host);
  let y = margin;
  try {
    const block = await detailsBlock(v);
    host.appendChild(block);
    const canvas = await html2canvas(block, { scale: 2, backgroundColor: "#ffffff" });
    const size = fitInside(canvas.width, canvas.height, width, bottom - margin);
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, size.w, size.h);
    y += size.h + 8;
  } finally {
    host.remove();
  }

  const gap = 6;
  const cellW = (width - gap) / 2;
  const cellH = 58;
  const caption = 6;
  const groupH = 9 + 2 * (cellH + caption) + gap;
  for (const kind of PHOTO_KINDS) {
    if (y + groupH > bottom) {
      pdf.addPage();
      y = margin;
    }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${KIND_LABEL[kind]} Photos`, margin, y + 5);
    const placed = photosByPosition(photos, kind);
    const loaded = await Promise.all(placed.map((p) => (p ? photoData(p.url) : null)));
    PHOTO_SLOTS.forEach((slot, i) => {
      const x = margin + (i % 2) * (cellW + gap);
      const top = y + 9 + Math.floor(i / 2) * (cellH + caption + gap / 2);
      pdf.setDrawColor(203, 213, 225);
      pdf.setFillColor(248, 250, 252);
      pdf.rect(x, top, cellW, cellH, "FD");
      const photo = loaded[i];
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      if (photo) {
        const fit = fitInside(photo.w, photo.h, cellW - 1, cellH - 1);
        pdf.addImage(photo.data, "JPEG", x + (cellW - fit.w) / 2, top + (cellH - fit.h) / 2, fit.w, fit.h);
      } else {
        pdf.text(placed[i] ? "Photo could not be loaded" : "No photo", x + cellW / 2, top + cellH / 2, { align: "center" });
      }
      pdf.text(`${KIND_LABEL[kind]} ${slot}`, x, top + cellH + 4);
    });
    y += groupH + 4;
  }
  return pdf.output("blob");
}
