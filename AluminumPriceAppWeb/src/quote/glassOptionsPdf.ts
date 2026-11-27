// "אפשרויות זכוכית" — a short, customer-facing explanation of the glass types at the end of the
// quotation PDF. Wording only: purchase prices are never passed to the customer document.
import { rgb, type PDFDocument } from "pdf-lib";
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
const CARD = rgb(0.965, 0.98, 0.995);
const BAR_COLORS = [rgb(0.55, 0.78, 0.93), rgb(0.96, 0.66, 0.25), rgb(0.3, 0.69, 0.5), rgb(0.6, 0.55, 0.85)];

export function drawGlassOptionsPage(doc: PDFDocument, fonts: PdfFonts, options: PdfGlassOption[]): void {
  if (!options.length) return;
  const page = doc.addPage([W, H]);
  const right = W - M;
  let y = H - M - 10;
  drawLine(page, fonts, "אפשרויות זכוכית", right, y - 18, { size: 20, bold: true, color: ACCENT, align: "right", docRtl: true });
  y -= 30;
  for (const line of wrap("לבחירתכם — הסבר קצר על סוגי הזכוכית הזמינים, כדי לבחור את המתאים ביותר לכל חלל בבית.", fonts, 10.5, W - 2 * M)) {
    drawLine(page, fonts, line, right, y - 10.5, { size: 10.5, color: MUTED, align: "right", docRtl: true });
    y -= 15;
  }
  y -= 6;
  page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 1, color: ACCENT });
  y -= 18;

  const textW = W - 2 * M - 30;
  options.forEach((opt, i) => {
    const title = opt.nameEn ? `${opt.name} (${opt.nameEn})` : opt.name;
    const lines = wrap(opt.description, fonts, 11, textW);
    const h = 22 + lines.length * 16 + 14;
    page.drawRectangle({ x: M, y: y - h, width: W - 2 * M, height: h, color: CARD, borderColor: rgb(0.86, 0.9, 0.95), borderWidth: 0.6 });
    page.drawRectangle({ x: right - 5, y: y - h, width: 5, height: h, color: BAR_COLORS[i % BAR_COLORS.length] });
    drawLine(page, fonts, title, right - 16, y - 20, { size: 13, bold: true, color: INK, align: "right", docRtl: true });
    lines.forEach((line, k) => drawLine(page, fonts, line, right - 16, y - 40 - k * 16, { size: 11, color: INK, align: "right", docRtl: true }));
    y -= h + 12;
  });
  y -= 4;
  for (const line of wrap("נשמח לייעץ בבחירת סוג הזכוכית המתאים לכל חלון ודלת.", fonts, 10, W - 2 * M)) {
    drawLine(page, fonts, line, right, y - 10, { size: 10, color: MUTED, align: "right", docRtl: true });
    y -= 14;
  }
}
