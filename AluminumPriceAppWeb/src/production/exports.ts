// Saving production documents: PDFs go to the PDF folder under their own sub-folder
// (הזמנות זכוכית / הזמנות פרזול / רשימות חיתוך / דוחות עלויות), then the year, then the
// supplier or job; CSV files use "Save as".
import { printPdfBytes, savePdfBytes, type PdfExportResult, type PdfPrintResult } from "../pdfExporter";
import { saveGeneratedFile } from "../rfq/rfqExport";
import type { ProductionDocumentKind } from "../types";

export function safeFilePart(s: string): string {
  const printable = Array.from(s, (ch) => (ch.charCodeAt(0) < 32 ? "_" : ch)).join("");
  return printable.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function productionFilename(kind: ProductionDocumentKind, customer: string, quoteNo: string, ext: "pdf" | "csv"): string {
  const label = { site_measure: "מדידה בשטח", glass_order: "הזמנת זכוכית", hardware_order: "הזמנת פרזול", profile_order: "הזמנת חומר", motor_order: "הזמנת מנועים", preframe_order: "הזמנת פריקסטים", box_order: "הזמנת ארגזים", shutter_order: "הזמנת תריסים", cutting_list: "מידות חיתוך", cost_report: "דוח עלויות", customer_costs: "פירוט הוצאות" }[kind];
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${[label, quoteNo, safeFilePart(customer), date].filter(Boolean).join(" ")}.${ext}`;
}

/** Folder inside the year for internal job documents (cutting lists, cost reports): "<quote no.> <customer>". */
export function jobFolderName(quoteNo: string, customer: string): string {
  return [quoteNo, safeFilePart(customer)].filter(Boolean).join(" ");
}

/**
 * Saves to <PDF folder>/<kind folder>/<year>/<group>/filename, where `group` is the supplier for
 * supplier orders (glass / profiles / hardware / motors) and the job for internal documents.
 */
export async function saveProductionPdf(
  bytes: Uint8Array,
  kind: ProductionDocumentKind,
  filename: string,
  pdfSaveFolder?: string,
  group?: string
): Promise<PdfExportResult> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return savePdfBytes(buffer, { filename, year: new Date().getFullYear(), pdfSaveFolder, documentType: kind, group, replaceExisting: true });
}

/** Opens a production PDF to print. */
export function printProductionPdf(bytes: Uint8Array, filename: string): Promise<PdfPrintResult> {
  return printPdfBytes(bytes.slice().buffer as ArrayBuffer, filename);
}

export function saveCsv(csv: string, filename: string): Promise<boolean> {
  return saveGeneratedFile(csv, filename, "text/csv;charset=utf-8");
}
