// "קטלוג המוצרים שלך" and "אפשרויות שדרוג" — the EKLIEN pages at the end of the customer's quotation PDF.
// They get only customer-safe content (names, descriptions, pictures, window numbers and, for upgrades, the selling
// price): see eklienCustomerCatalog() in eklienOptions.ts and toCustomerPdfPayload().
import { rgb, type PDFDocument, type PDFImage, type PDFPage } from "pdf-lib";
import { drawLine, wrap, type PdfFonts } from "../rfq/pdf/pdfText";
import { imageKind, loadLogoBytes } from "./manufacturers";
import { compactLabels, type CustomerCatalogEntry, type CustomerGuideBlock } from "./eklienOptions";

const W = 595.28;
const H = 841.89;
const M = 36;
const BOTTOM = M + 30;
const ACCENT = rgb(0.03, 0.4, 0.62);
const INK = rgb(0.09, 0.12, 0.18);
const MUTED = rgb(0.38, 0.43, 0.5);
const CARD = rgb(0.975, 0.984, 0.994);
const BORDER = rgb(0.86, 0.9, 0.95);
const GOOD = rgb(0.05, 0.45, 0.3);

export type PdfEklienCatalog = { guide?: CustomerGuideBlock[]; entries: CustomerCatalogEntry[]; upgrades: CustomerCatalogEntry[] };

/** PNG / JPG bytes of a picture; drawn SVG diagrams are rasterised (in the browser only). */
async function pictureBytes(url: string): Promise<Uint8Array | null> {
  if (!url.startsWith("data:image/svg")) return loadLogoBytes(url);
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("svg"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || 240;
    canvas.height = img.naturalHeight || 180;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/png").split(",")[1] ?? "";
    const bin = atob(data);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function embed(doc: PDFDocument, cache: Map<string, PDFImage | null>, url: string | undefined): Promise<PDFImage | null> {
  if (!url) return null;
  if (cache.has(url)) return cache.get(url)!;
  let image: PDFImage | null = null;
  try {
    const bytes = await pictureBytes(url);
    const kind = bytes ? imageKind(bytes) : null;
    if (bytes && kind) image = kind === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  } catch {
    image = null;
  }
  cache.set(url, image);
  return image;
}

/** Draws both sections (each only when it has entries). */
export async function drawEklienCatalog(doc: PDFDocument, fonts: PdfFonts, catalog: PdfEklienCatalog): Promise<void> {
  const cache = new Map<string, PDFImage | null>();
  if (catalog.guide?.length) await drawGuide(doc, fonts, cache, catalog.guide);
  if (catalog.entries.length) {
    await drawSection(doc, fonts, cache, "קטלוג המוצרים שלך", "המוצרים, המנגנונים והתוספות שנבחרו בהצעה זו, וליד כל אחד — החלונות שבהם הוא מותקן.", catalog.entries, false);
  }
  if (catalog.upgrades.length) {
    await drawSection(
      doc,
      fonts,
      cache,
      "אפשרויות שדרוג",
      "שדרוגים המתאימים לחלונות שבהצעה. הם אינם כלולים במחיר ההצעה ואינם משנים את הסכום — אפשר להוסיף כל אחד מהם לפי בקשה.",
      catalog.upgrades,
      true
    );
  }
}

/** "המערכות שבחרתם": a photo, a short explanation and the facts of each system in the quotation. */
async function drawGuide(doc: PDFDocument, fonts: PdfFonts, cache: Map<string, PDFImage | null>, blocks: CustomerGuideBlock[]): Promise<void> {
  const right = W - M;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  drawLine(page, fonts, "המערכות שבחרתם", right, y - 20, { size: 20, bold: true, color: ACCENT, align: "right", docRtl: true });
  y -= 34;
  page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 1, color: ACCENT });
  y -= 14;
  const IMG_W = 190;
  const LABEL_W = 82;
  for (const b of blocks) {
    const img = await embed(doc, cache, b.image);
    const imgH = img ? Math.min(150, (img.height / img.width) * IMG_W) : 0;
    const imgW = img ? (img.width / img.height) * imgH : 0;
    const textW = W - 2 * M - (img ? IMG_W + 16 : 0);
    const text = wrap(b.text, fonts, 10.5, textW);
    const facts = b.facts.map((f) => ({ label: wrap(f.label, fonts, 9.5, LABEL_W, true), value: wrap(f.value, fonts, 9.5, textW - LABEL_W - 6) }));
    const factsH = facts.reduce((s, f) => s + Math.max(f.label.length, f.value.length) * 13 + 5, 0);
    const h = Math.max(imgH, 22 + text.length * 14.5 + (facts.length ? 6 + factsH : 0)) + 20;
    if (y - h < BOTTOM) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
    if (img) page.drawImage(img, { x: M, y: y - imgH, width: imgW, height: imgH });
    let ty = y;
    drawLine(page, fonts, b.title, right, ty - 13, { size: 14, bold: true, color: INK, align: "right", docRtl: true });
    ty -= 22;
    for (const l of text) {
      drawLine(page, fonts, l, right, ty - 10.5, { size: 10.5, color: INK, align: "right", docRtl: true });
      ty -= 14.5;
    }
    if (facts.length) ty -= 6;
    for (const f of facts) {
      f.label.forEach((l, i) => drawLine(page, fonts, l, right, ty - 9.5 - i * 13, { size: 9.5, bold: true, color: ACCENT, align: "right", docRtl: true }));
      f.value.forEach((l, i) => drawLine(page, fonts, l, right - LABEL_W - 6, ty - 9.5 - i * 13, { size: 9.5, color: INK, align: "right", docRtl: true }));
      ty -= Math.max(f.label.length, f.value.length) * 13 + 5;
    }
    y -= h;
    page.drawLine({ start: { x: M, y: y + 9 }, end: { x: right, y: y + 9 }, thickness: 0.5, color: BORDER });
  }
}

async function drawSection(
  doc: PDFDocument,
  fonts: PdfFonts,
  cache: Map<string, PDFImage | null>,
  title: string,
  intro: string,
  entries: CustomerCatalogEntry[],
  withPrice: boolean
): Promise<void> {
  const right = W - M;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  drawLine(page, fonts, title, right, y - 20, { size: 20, bold: true, color: ACCENT, align: "right", docRtl: true });
  y -= 32;
  for (const line of wrap(intro, fonts, 10, W - 2 * M)) {
    drawLine(page, fonts, line, right, y - 10, { size: 10, color: MUTED, align: "right", docRtl: true });
    y -= 14;
  }
  y -= 4;
  page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 1, color: ACCENT });
  y -= 12;

  const IMG_W = 92;
  const IMG_H = 70;
  const textW = W - 2 * M - IMG_W - 30;
  let lastCategory = "";
  for (const e of entries) {
    const name = e.model && !e.name.includes(e.model) ? `${e.name} · ${e.model}` : e.name;
    const nameLines = wrap(name, fonts, 11.5, textW, true);
    const descLines = wrap(e.description, fonts, 9.5, textW);
    const benefitLines = e.benefit ? wrap(`היתרון: ${e.benefit}`, fonts, 9.5, textW) : [];
    // The label and the numbers are drawn apart: one mixed Hebrew / Latin line this long runs into itself.
    const windowsLabel = withPrice ? "מתאים לחלונות:" : "בחלונות:";
    const windowsLabelW = 66;
    const windowLines = e.windows.length ? wrap(compactLabels(e.windows), fonts, 9, textW - windowsLabelW) : [];
    const textH = nameLines.length * 15 + descLines.length * 12.5 + benefitLines.length * 12.5 + windowLines.length * 12 + (withPrice && e.price ? 15 : 0) + 10;
    const cardH = Math.max(IMG_H + 12, textH);
    const headH = e.categoryLabel !== lastCategory ? 22 : 0;
    if (y - headH - cardH < BOTTOM) {
      page = doc.addPage([W, H]);
      y = H - M;
      lastCategory = "";
    }
    if (e.categoryLabel !== lastCategory) {
      drawLine(page, fonts, e.categoryLabel, right, y - 13, { size: 12, bold: true, color: INK, align: "right", docRtl: true });
      y -= 22;
      lastCategory = e.categoryLabel;
    }
    page.drawRectangle({ x: M, y: y - cardH, width: W - 2 * M, height: cardH, color: CARD, borderColor: BORDER, borderWidth: 0.6 });
    const img = await embed(doc, cache, e.image);
    const imgRight = right - 6;
    if (img) {
      const scale = Math.min(IMG_W / img.width, IMG_H / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      page.drawImage(img, { x: imgRight - IMG_W + (IMG_W - w) / 2, y: y - 6 - IMG_H + (IMG_H - h) / 2, width: w, height: h });
    }
    const tx = imgRight - IMG_W - 12;
    let ty = y - 6;
    for (const l of nameLines) {
      drawLine(page, fonts, l, tx, ty - 11.5, { size: 11.5, bold: true, color: INK, align: "right", docRtl: true });
      ty -= 15;
    }
    for (const l of descLines) {
      drawLine(page, fonts, l, tx, ty - 9.5, { size: 9.5, color: INK, align: "right", docRtl: true });
      ty -= 12.5;
    }
    for (const l of benefitLines) {
      drawLine(page, fonts, l, tx, ty - 9.5, { size: 9.5, color: GOOD, align: "right", docRtl: true });
      ty -= 12.5;
    }
    if (windowLines.length) drawLine(page, fonts, windowsLabel, tx, ty - 9, { size: 9, color: MUTED, align: "right", docRtl: true });
    for (const l of windowLines) {
      drawLine(page, fonts, l, tx - windowsLabelW, ty - 9, { size: 9, color: MUTED, align: "right", docRtl: true, forceRtl: /[א-ת]/.test(l) ? undefined : false });
      ty -= 12;
    }
    if (withPrice && e.price) drawLine(page, fonts, e.price, tx, ty - 11, { size: 11, bold: true, color: ACCENT, align: "right", docRtl: true });
    y -= cardH + 8;
  }
}
