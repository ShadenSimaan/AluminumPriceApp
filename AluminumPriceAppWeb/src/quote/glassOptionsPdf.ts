// "אפשרויות זכוכית" — a short, customer-facing explanation of the glass types at the end of the
// quotation PDF: a small picture, the description, where each type fits best, and a short comparison.
// Wording only: purchase prices are never passed to the customer document.
import { rgb, type PDFDocument, type PDFPage, type RGB } from "pdf-lib";
import { drawLine, wrap, type PdfFonts } from "../rfq/pdf/pdfText";
import type { PdfGlassOption } from "../pdfExporter";

/** Optional note on the main quotation page (per quotation). */
export const ORIGINAL_HARDWARE_NOTE =
  "כל מוצרי הפרזול והאביזרים המסופקים במסגרת הצעת המחיר הינם מוצרים מקוריים של קליל ו/או הספקים המקוריים של המערכות הרלוונטיות.";


const W = 595.28;
const H = 841.89;
const M = 40;
const ACCENT = rgb(0.03, 0.4, 0.62);
const INK = rgb(0.09, 0.12, 0.18);
const MUTED = rgb(0.38, 0.43, 0.5);
const GOOD = rgb(0.08, 0.45, 0.27);
const CARD = rgb(0.965, 0.98, 0.995);
const LINE = rgb(0.86, 0.9, 0.95);
const BAR_COLORS = [rgb(0.55, 0.78, 0.93), rgb(0.96, 0.66, 0.25), rgb(0.3, 0.69, 0.5), rgb(0.6, 0.55, 0.85)];

/** A small window pane with the type's sign: clear (reflection lines), anti-sun (sun with rays bouncing off), Low-E (heat kept inside). */
function drawIcon(page: PDFPage, id: string | undefined, x: number, y: number, s: number, color: RGB) {
  const frame = rgb(0.2, 0.25, 0.32);
  page.drawRectangle({ x, y, width: s, height: s, color: rgb(0.94, 0.97, 1), borderColor: frame, borderWidth: 1.6 });
  page.drawRectangle({ x: x + 4, y: y + 4, width: s - 8, height: s - 8, color: rgb(0.86, 0.93, 0.99) });
  if (id === "anti_sun") {
    const cx = x - 2;
    const cy = y + s - 2;
    page.drawCircle({ x: cx + 9, y: cy - 9, size: 6, color: rgb(0.97, 0.7, 0.2) });
    // rays hitting the glass and bouncing back
    page.drawLine({ start: { x: cx + 15, y: cy - 15 }, end: { x: x + s * 0.55, y: y + s * 0.45 }, thickness: 1.4, color: rgb(0.95, 0.6, 0.15) });
    page.drawLine({ start: { x: x + s * 0.55, y: y + s * 0.45 }, end: { x: x + s * 0.3, y: y + s * 0.2 }, thickness: 1.4, color: rgb(0.95, 0.6, 0.15), dashArray: [2, 2] });
  } else if (id === "low_e") {
    // coating line + heat arrow turned back inside
    page.drawLine({ start: { x: x + s * 0.62, y: y + 5 }, end: { x: x + s * 0.62, y: y + s - 5 }, thickness: 2, color: rgb(0.3, 0.69, 0.5) });
    page.drawLine({ start: { x: x + s * 0.2, y: y + s * 0.5 }, end: { x: x + s * 0.55, y: y + s * 0.5 }, thickness: 1.6, color: rgb(0.9, 0.3, 0.25) });
    page.drawLine({ start: { x: x + s * 0.2, y: y + s * 0.5 }, end: { x: x + s * 0.3, y: y + s * 0.58 }, thickness: 1.6, color: rgb(0.9, 0.3, 0.25) });
    page.drawLine({ start: { x: x + s * 0.2, y: y + s * 0.5 }, end: { x: x + s * 0.3, y: y + s * 0.42 }, thickness: 1.6, color: rgb(0.9, 0.3, 0.25) });
  } else {
    page.drawLine({ start: { x: x + s * 0.25, y: y + s * 0.35 }, end: { x: x + s * 0.5, y: y + s * 0.7 }, thickness: 1.4, color: rgb(1, 1, 1) });
    page.drawLine({ start: { x: x + s * 0.45, y: y + s * 0.25 }, end: { x: x + s * 0.7, y: y + s * 0.6 }, thickness: 1.4, color: rgb(1, 1, 1) });
  }
  page.drawRectangle({ x: x + s - 6, y: y + 3, width: 3, height: 3, color });
}

function dots(page: PDFPage, xRight: number, y: number, n: number) {
  for (let i = 0; i < 3; i++) {
    page.drawCircle({ x: xRight - 5 - i * 11, y, size: 3.6, color: i < n ? ACCENT : rgb(0.85, 0.88, 0.92) });
  }
}

export function drawGlassOptionsPage(doc: PDFDocument, fonts: PdfFonts, options: PdfGlassOption[]): void {
  if (!options.length) return;
  let page = doc.addPage([W, H]);
  const right = W - M;
  let y = H - M - 10;
  drawLine(page, fonts, "אפשרויות זכוכית", right, y - 18, { size: 20, bold: true, color: ACCENT, align: "right", docRtl: true });
  y -= 30;
  for (const line of wrap("לבחירתכם — הסבר קצר על סוגי הזכוכית, עם דוגמאות למקום שבו כל סוג מתאים במיוחד.", fonts, 10.5, W - 2 * M)) {
    drawLine(page, fonts, line, right, y - 10.5, { size: 10.5, color: MUTED, align: "right", docRtl: true });
    y -= 15;
  }
  y -= 6;
  page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 1, color: ACCENT });
  y -= 16;

  const ICON = 54;
  const textRight = right - 16;
  const textW = W - 2 * M - 16 - ICON - 28;
  options.forEach((opt, i) => {
    const color = BAR_COLORS[i % BAR_COLORS.length];
    const title = opt.nameEn ? `${opt.name} (${opt.nameEn})` : opt.name;
    const lines = wrap(opt.description, fonts, 10.5, textW);
    const ex = opt.examples ? wrap(`מתאים במיוחד ל: ${opt.examples}`, fonts, 10, textW) : [];
    const h = Math.max(ICON + 20, 26 + lines.length * 14.5 + (ex.length ? 6 + ex.length * 14 : 0) + 10);
    if (y - h < M + 40) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
    page.drawRectangle({ x: M, y: y - h, width: W - 2 * M, height: h, color: CARD, borderColor: LINE, borderWidth: 0.6 });
    page.drawRectangle({ x: right - 5, y: y - h, width: 5, height: h, color });
    drawIcon(page, opt.id, M + 12, y - 10 - ICON, ICON, color);
    drawLine(page, fonts, title, textRight, y - 20, { size: 13, bold: true, color: INK, align: "right", docRtl: true });
    let ty = y - 38;
    for (const line of lines) {
      drawLine(page, fonts, line, textRight, ty, { size: 10.5, color: INK, align: "right", docRtl: true });
      ty -= 14.5;
    }
    if (ex.length) {
      ty -= 4;
      for (const line of ex) {
        drawLine(page, fonts, line, textRight, ty, { size: 10, color: GOOD, align: "right", docRtl: true });
        ty -= 14;
      }
    }
    y -= h + 10;
  });

  // Short comparison of the types that have one (built-in types).
  const rated = options.filter((o) => o.rating);
  if (rated.length >= 2) {
    const rowH = 20;
    const need = 30 + rowH * (rated.length + 1) + 30;
    if (y - need < M) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
    y -= 6;
    drawLine(page, fonts, "השוואה מהירה", right, y - 13, { size: 13, bold: true, color: INK, align: "right", docRtl: true });
    y -= 24;
    const cols = [
      { label: "סוג הזכוכית", x: right - 8 },
      { label: "כניסת אור", x: right - 210 },
      { label: "הפחתת חום השמש", x: right - 310 },
      { label: "בידוד חום וקור", x: right - 420 },
    ];
    page.drawRectangle({ x: M, y: y - rowH, width: W - 2 * M, height: rowH, color: rgb(0.93, 0.96, 0.99) });
    cols.forEach((c) => drawLine(page, fonts, c.label, c.x, y - 14, { size: 9.5, bold: true, color: MUTED, align: "right", docRtl: true }));
    y -= rowH;
    rated.forEach((o) => {
      page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 0.5, color: LINE });
      drawLine(page, fonts, o.name, cols[0].x, y - 14, { size: 10.5, bold: true, color: INK, align: "right", docRtl: true });
      dots(page, cols[1].x, y - 10, o.rating!.light);
      dots(page, cols[2].x, y - 10, o.rating!.sun);
      dots(page, cols[3].x, y - 10, o.rating!.insulation);
      y -= rowH;
    });
    page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 0.5, color: LINE });
    y -= 8;
    drawLine(page, fonts, "יותר נקודות = יותר מהתכונה. השוואה כללית בלבד; הנתונים המדויקים משתנים לפי היצרן ומבנה הזכוכית.", right, y - 9, {
      size: 8.5,
      color: MUTED,
      align: "right",
      docRtl: true,
    });
    y -= 18;
  }
  y -= 4;
  for (const line of wrap("נשמח לייעץ בבחירת סוג הזכוכית המתאים לכל חלון ודלת.", fonts, 10, W - 2 * M)) {
    drawLine(page, fonts, line, right, y - 10, { size: 10, color: MUTED, align: "right", docRtl: true });
    y -= 14;
  }
}
