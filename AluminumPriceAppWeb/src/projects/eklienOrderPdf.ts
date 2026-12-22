// The file sent to EKLIEN for a confirmed job: the full supplier request (every window as agreed with the customer)
// and, at the end, "Amount to pay" — the supplier prices we calculated, in USD. Customer prices never appear.
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { RfqLanguage, SupplierRequest } from "../rfq/types";
import { drawLine, wrap, type PdfFonts } from "../rfq/pdf/pdfText";
import { formatRfqNumber } from "../rfq/rfqState";
import type { EklienPaymentRow, EklienPaymentTotals } from "./eklienOrder";

const W = 595.28;
const H = 841.89;
const M = 36;
const INK = rgb(0.09, 0.12, 0.18);
const MUTED = rgb(0.38, 0.43, 0.5);
const ACCENT = rgb(0.03, 0.4, 0.62);
const RULE = rgb(0.82, 0.86, 0.9);
const HEAD = rgb(0.93, 0.96, 0.99);
const WARN = rgb(0.7, 0.42, 0.05);

const usd = (n: number | null) => (n == null ? "—" : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

const T = {
  en: {
    title: "Amount to pay — EKLIEN",
    sub: "Supplier prices for this order, as calculated from the approved specification.",
    cols: ["Ref.", "Product (approved specification)", "Size cm", "Qty", "Unit USD", "Total USD"],
    total: "Total to pay",
    units: "units",
    confirm: "To confirm",
    missing: "price to confirm",
    note: "Prices before packing, shipping and import costs unless your quotation states otherwise. Please confirm the amount, availability and delivery date.",
  },
  he: {
    title: "סכום לתשלום ל-EKLIEN",
    sub: "מחירי הספק להזמנה זו, כפי שחושבו מהמפרט שאושר.",
    cols: ["מס׳", "מוצר (המפרט שאושר)", "מידה ס״מ", "כמות", "ליח׳ USD", "סה״כ USD"],
    total: "סה״כ לתשלום",
    units: "יחידות",
    confirm: "לאישור",
    missing: "מחיר לאישור",
    note: "המחירים לפני אריזה, הובלה והוצאות יבוא, אלא אם כתוב אחרת בהצעת הספק. נא לאשר את הסכום, הזמינות ומועד האספקה.",
  },
};

/** Appends the payment page(s) to a PDF document. */
export async function appendEklienPaymentPage(
  doc: PDFDocument,
  req: Pick<SupplierRequest, "number" | "projectName" | "projectReference" | "requestDate">,
  rows: EklienPaymentRow[],
  totals: EklienPaymentTotals,
  lang: RfqLanguage
): Promise<void> {
  const t = T[lang];
  const rtl = lang === "he";
  doc.registerFontkit(fontkit);
  const fontBytes = await (await import("../buildPdfWithPdfLib")).loadHebrewFontBytes();
  const hebrew = await doc.embedFont(fontBytes, { subset: false });
  const fonts: PdfFonts = {
    hebrew,
    latin: await doc.embedFont(StandardFonts.Helvetica),
    latinBold: await doc.embedFont(StandardFonts.HelveticaBold),
    hebrewChars: new Set(hebrew.getCharacterSet()),
  };
  // Column widths in reading order; positions are mirrored for Hebrew.
  const widths = [52, 233, 70, 34, 67, 67];
  const starts = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0));
  const colLeft = (i: number) => (rtl ? W - M - starts[i] - widths[i] : M + starts[i]);
  const text = (page: PDFPage, s: string, i: number, y: number, o: { size?: number; bold?: boolean; color?: typeof INK; num?: boolean } = {}) => {
    const left = colLeft(i);
    const numeric = o.num;
    const align = numeric ? (rtl ? "left" : "right") : rtl ? "right" : "left";
    const x = align === "left" ? left + 4 : left + widths[i] - 4;
    drawLine(page, fonts, s, x, y, { size: o.size ?? 9, bold: o.bold, color: o.color ?? INK, align, docRtl: rtl });
  };

  let page = doc.addPage([W, H]);
  let y = H - M;
  const start = rtl ? W - M : M;
  const align = rtl ? ("right" as const) : ("left" as const);
  drawLine(page, fonts, t.title, start, y - 18, { size: 18, bold: true, color: ACCENT, align, docRtl: rtl });
  y -= 34;
  const ref = [formatRfqNumber(req.number), req.projectName, req.projectReference, req.requestDate].filter(Boolean).join(" · ");
  drawLine(page, fonts, ref, start, y, { size: 10, color: MUTED, align, docRtl: rtl });
  y -= 14;
  drawLine(page, fonts, t.sub, start, y, { size: 10, color: MUTED, align, docRtl: rtl });
  y -= 14;

  const header = () => {
    page.drawRectangle({ x: M, y: y - 20, width: W - 2 * M, height: 20, color: HEAD });
    t.cols.forEach((c, i) => text(page, c, i, y - 14, { size: 8.5, bold: true, color: MUTED, num: i >= 3 }));
    y -= 20;
  };
  header();

  for (const r of rows) {
    const specLines = wrap(r.spec || "—", fonts, 8.5, widths[1] - 8);
    const extra = [
      ...(r.location ? [r.location] : []),
      ...(r.unitUsd == null ? [t.missing] : []),
      ...r.confirm.map((c) => `${t.confirm}: ${c}`),
    ];
    const extraLines = extra.flatMap((e) => wrap(e, fonts, 7.5, widths[1] - 8));
    const h = Math.max(20, 8 + specLines.length * 11 + extraLines.length * 10);
    if (y - h < M + 70) {
      page = doc.addPage([W, H]);
      y = H - M;
      header();
    }
    const base = y - 13;
    text(page, r.reference, 0, base, { bold: true });
    specLines.forEach((l, k) => text(page, l, 1, base - k * 11, { size: 8.5 }));
    extraLines.forEach((l, k) => text(page, l, 1, base - specLines.length * 11 - k * 10, { size: 7.5, color: l.startsWith(t.confirm) || l === t.missing ? WARN : MUTED }));
    text(page, r.size, 2, base, { num: true });
    text(page, String(r.units), 3, base, { num: true });
    text(page, usd(r.unitUsd), 4, base, { num: true });
    text(page, usd(r.totalUsd), 5, base, { num: true, bold: true });
    y -= h;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: RULE });
  }

  // Total
  y -= 6;
  page.drawRectangle({ x: M, y: y - 26, width: W - 2 * M, height: 26, color: rgb(0.9, 0.95, 1), borderColor: ACCENT, borderWidth: 0.8 });
  text(page, `${t.total} · ${totals.units} ${t.units}`, 1, y - 17, { size: 11, bold: true });
  text(page, usd(totals.usd), 5, y - 17, { size: 11, bold: true, num: true, color: ACCENT });
  y -= 40;
  for (const line of wrap(t.note, fonts, 8.5, W - 2 * M)) {
    drawLine(page, fonts, line, start, y, { size: 8.5, color: MUTED, align, docRtl: rtl });
    y -= 12;
  }
}

/** The whole file for EKLIEN: the request PDF followed by the amount to pay. */
export async function buildEklienJobPdf(req: SupplierRequest, rows: EklienPaymentRow[], totals: EklienPaymentTotals, lang: RfqLanguage): Promise<Uint8Array> {
  const { buildRfqPdfBytes } = await import("../rfq/pdf/rfqPdf");
  const doc = await PDFDocument.load(await buildRfqPdfBytes(req, { lang }));
  await appendEklienPaymentPage(doc, req, rows, totals, lang);
  return doc.save();
}
