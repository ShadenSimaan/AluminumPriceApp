// Small RTL document kit for the internal production PDFs (glass order, hardware order, cutting list,
// cost report): page header with the company logo, Hebrew-safe text, tables with repeated headers and
// page numbers. Built on the same font handling as the customer quotation and supplier RFQ.
import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { drawLine, measure, wrap, type PdfFonts } from "../../rfq/pdf/pdfText";
import { drawCompanyLogoHeader, embedCompanyLogo } from "../../brand/logoAsset";

export const INK: RGB = rgb(0.09, 0.12, 0.18);
export const MUTED: RGB = rgb(0.38, 0.43, 0.5);
export const ACCENT: RGB = rgb(0.03, 0.4, 0.62);
export const RULE: RGB = rgb(0.78, 0.82, 0.87);
export const FILL: RGB = rgb(0.94, 0.97, 1);
export const FILL_ALT: RGB = rgb(0.975, 0.98, 0.985);
export const WARN: RGB = rgb(0.71, 0.33, 0.04);
export const WARN_FILL: RGB = rgb(1, 0.97, 0.9);

export type Column = {
  header: string;
  /** Relative width; the table is scaled to the content width. */
  width: number;
  align?: "start" | "end" | "center";
  /** Numbers and codes are laid out left-to-right. */
  ltr?: boolean;
};

export type TableRow = {
  cells: string[];
  bold?: boolean;
  fill?: RGB;
  color?: RGB;
  /** Optional photo per cell (same index as cells), drawn fitted inside the cell. */
  images?: (PDFImage | undefined)[];
  /** Row height reserved for photos (pt); default 46. */
  imageH?: number;
  /** Optional vector drawing per cell (same index as cells), e.g. a cutting shape. */
  drawings?: (CellDrawing | undefined)[];
};

/** Vector content of a table cell: `height` is reserved in the row, `draw` gets the cell box (PDF units, y = bottom). */
export type CellDrawing = { height: number; draw: (page: PDFPage, box: { x: number; y: number; w: number; h: number }) => void };

export type DocKit = {
  doc: PDFDocument;
  fonts: PdfFonts;
  page: PDFPage;
  W: number;
  H: number;
  M: number;
  contentW: number;
  y: number;
  addPage(): void;
  ensure(h: number): boolean;
  text(text: string, opts?: { size?: number; bold?: boolean; color?: RGB; align?: "start" | "end" | "center"; indent?: number }): void;
  heading(text: string, size?: number): void;
  meta(pairs: [string, string][]): void;
  table(columns: Column[], rows: TableRow[], opts?: { size?: number }): void;
  gap(h: number): void;
  finish(footer: string): Promise<Uint8Array>;
};

export async function createDoc(opts: { title: string; subtitle?: string; landscape?: boolean; internal?: boolean }): Promise<DocKit> {
  const fontBytes = await (await import("../../buildPdfWithPdfLib")).loadHebrewFontBytes();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const hebrew = await doc.embedFont(fontBytes, { subset: false });
  const fonts: PdfFonts = {
    hebrew,
    latin: doc.embedStandardFont(StandardFonts.Helvetica),
    latinBold: doc.embedStandardFont(StandardFonts.HelveticaBold),
    hebrewChars: new Set(hebrew.getCharacterSet()),
  };
  doc.setTitle(opts.title);
  doc.setLanguage("he-IL");
  doc.setCreator("AluPrice");
  const [W, H] = opts.landscape ? [841.89, 595.28] : [595.28, 841.89];
  const M = 32;
  const BOTTOM = M + 18;
  const contentW = W - 2 * M;
  const right = W - M;

  const kit: DocKit = {
    doc,
    fonts,
    page: doc.addPage([W, H]),
    W,
    H,
    M,
    contentW,
    y: H - M,
    addPage() {
      kit.page = doc.addPage([W, H]);
      kit.y = H - M;
      drawLine(kit.page, fonts, `${opts.title}${opts.subtitle ? ` · ${opts.subtitle}` : ""} — המשך`, right, kit.y - 8, { size: 8, color: MUTED, align: "right", docRtl: true });
      kit.page.drawLine({ start: { x: M, y: kit.y - 13 }, end: { x: right, y: kit.y - 13 }, thickness: 0.5, color: RULE });
      kit.y -= 22;
    },
    ensure(h) {
      if (kit.y - h >= BOTTOM) return false;
      kit.addPage();
      return true;
    },
    text(t, o = {}) {
      const size = o.size ?? 9.5;
      const indent = o.indent ?? 0;
      for (const line of wrap(t, fonts, size, contentW - indent, o.bold)) {
        kit.ensure(size * 1.4);
        const align = o.align === "center" ? "center" : o.align === "end" ? "left" : "right";
        const x = align === "center" ? W / 2 : align === "left" ? M : right - indent;
        drawLine(kit.page, fonts, line, x, kit.y - size, { size, bold: o.bold, color: o.color ?? INK, align, docRtl: true });
        kit.y -= size * 1.4;
      }
    },
    heading(t, size = 12) {
      kit.ensure(size + 30);
      kit.y -= 6;
      drawLine(kit.page, fonts, t, right, kit.y - size, { size, bold: true, color: ACCENT, align: "right", docRtl: true });
      kit.y -= size + 5;
      kit.page.drawLine({ start: { x: M, y: kit.y }, end: { x: right, y: kit.y }, thickness: 0.8, color: ACCENT });
      kit.y -= 8;
    },
    meta(pairs) {
      // Label: value pairs laid out in two columns from the right.
      const colW = contentW / 2;
      for (let i = 0; i < pairs.length; i += 2) {
        kit.ensure(16);
        for (let j = 0; j < 2 && i + j < pairs.length; j++) {
          const [label, value] = pairs[i + j];
          const x = right - j * colW;
          const lw = drawLine(kit.page, fonts, `${label}:`, x, kit.y - 10, { size: 9.5, bold: true, color: MUTED, align: "right", docRtl: true });
          drawLine(kit.page, fonts, value || "—", x - lw - 5, kit.y - 10, { size: 9.5, align: "right", docRtl: true });
        }
        kit.y -= 15;
      }
    },
    table(columns, rows, o = {}) {
      const size = o.size ?? 8.5;
      const total = columns.reduce((s, c) => s + c.width, 0);
      const widths = columns.map((c) => (c.width / total) * contentW);
      const pad = 3;
      const lh = size * 1.3;
      const drawHeader = () => {
        const hh = Math.max(
          ...columns.map((c, i) => wrap(c.header, fonts, size, widths[i] - 2 * pad, true).length)
        ) * lh + 6;
        kit.ensure(hh + lh + 6);
        kit.page.drawRectangle({ x: M, y: kit.y - hh, width: contentW, height: hh, color: FILL });
        let x = right;
        columns.forEach((c, i) => {
          wrap(c.header, fonts, size, widths[i] - 2 * pad, true).forEach((line, li) =>
            drawLine(kit.page, fonts, line, x - widths[i] / 2, kit.y - 4 - size - li * lh, { size, bold: true, color: ACCENT, align: "center", docRtl: true })
          );
          x -= widths[i];
        });
        kit.y -= hh;
      };
      drawHeader();
      rows.forEach((row, ri) => {
        const wrapped = row.cells.map((cell, i) => wrap(cell ?? "", fonts, size, widths[i] - 2 * pad, row.bold));
        const imgH = row.images?.some(Boolean) ? row.imageH ?? 46 : 0;
        const drawH = Math.max(0, ...(row.drawings ?? []).map((d) => d?.height ?? 0));
        const rh = Math.max(Math.max(1, ...wrapped.map((w) => w.length)) * lh + 5, imgH ? imgH + 6 : 0, drawH ? drawH + 6 : 0);
        if (kit.ensure(rh)) drawHeader();
        const fill = row.fill ?? (ri % 2 === 1 ? FILL_ALT : undefined);
        if (fill) kit.page.drawRectangle({ x: M, y: kit.y - rh, width: contentW, height: rh, color: fill });
        let x = right;
        columns.forEach((c, i) => {
          const w = widths[i];
          const img = row.images?.[i];
          if (img) {
            const scale = Math.min((w - 2 * pad) / img.width, imgH / img.height);
            const iw = img.width * scale;
            const ih = img.height * scale;
            kit.page.drawImage(img, { x: x - w / 2 - iw / 2, y: kit.y - 3 - ih - (imgH - ih) / 2, width: iw, height: ih });
          }
          const drawing = row.drawings?.[i];
          if (drawing) drawing.draw(kit.page, { x: x - w + pad, y: kit.y - rh + 3, w: w - 2 * pad, h: rh - 6 });
          wrapped[i].forEach((line, li) => {
            const by = kit.y - 3 - size - li * lh;
            const a = c.align ?? "start";
            const align = a === "center" ? "center" : a === "start" ? "right" : "left";
            const ax = align === "center" ? x - w / 2 : align === "right" ? x - pad : x - w + pad;
            drawLine(kit.page, fonts, line, ax, by, {
              size,
              bold: row.bold,
              color: row.color ?? INK,
              align,
              docRtl: true,
              forceRtl: c.ltr ? false : undefined,
            });
          });
          x -= w;
        });
        kit.y -= rh;
        kit.page.drawLine({ start: { x: M, y: kit.y }, end: { x: right, y: kit.y }, thickness: 0.3, color: RULE });
      });
      kit.y -= 6;
    },
    gap(h) {
      kit.y -= h;
    },
    async finish(footer) {
      const pages = doc.getPages();
      pages.forEach((p, i) => {
        p.drawLine({ start: { x: M, y: 26 }, end: { x: right, y: 26 }, thickness: 0.4, color: RULE });
        drawLine(p, fonts, footer, right, 14, { size: 7.5, color: MUTED, align: "right", docRtl: true });
        const pageText = `עמוד ${i + 1} מתוך ${pages.length}`;
        drawLine(p, fonts, pageText, M + measure(pageText, fonts, 7.5), 14, { size: 7.5, color: MUTED, align: "right", docRtl: true });
      });
      return doc.save();
    },
  };

  // First-page header: logo, title, internal marker.
  kit.y = drawCompanyLogoHeader(kit.page, await embedCompanyLogo(doc), kit.y);
  drawLine(kit.page, fonts, opts.title, right, kit.y - 18, { size: 18, bold: true, color: ACCENT, align: "right", docRtl: true });
  if (opts.internal) {
    const label = "מסמך פנימי — לא להעברה ללקוח";
    const w = measure(label, fonts, 8.5, true) + 12;
    kit.page.drawRectangle({ x: M, y: kit.y - 21, width: w, height: 15, color: WARN_FILL, borderColor: WARN, borderWidth: 0.6 });
    drawLine(kit.page, fonts, label, M + w / 2, kit.y - 17, { size: 8.5, bold: true, color: WARN, align: "center", docRtl: true });
  }
  kit.y -= 26;
  if (opts.subtitle) {
    drawLine(kit.page, fonts, opts.subtitle, right, kit.y - 10, { size: 10, color: MUTED, align: "right", docRtl: true });
    kit.y -= 16;
  }
  kit.page.drawLine({ start: { x: M, y: kit.y }, end: { x: right, y: kit.y }, thickness: 1.1, color: ACCENT });
  kit.y -= 12;
  return kit;
}

export const fmtMm = (n: number | null | undefined) => (n == null || !isFinite(n) ? "—" : Number.isInteger(n) ? String(n) : n.toFixed(1));
export const fmtNum = (n: number, digits = 2) =>
  new Intl.NumberFormat("he-IL", { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
export const fmtMoney = (n: number) =>
  `₪${new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 }).format(Math.round(n))}`;
export const fmtDate = (ms: number) => new Intl.DateTimeFormat("he-IL", { day: "2-digit", month: "2-digit", year: "numeric" }).format(ms);
