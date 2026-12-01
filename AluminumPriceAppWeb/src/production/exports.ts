// Saving production documents: PDFs go to the PDF folder under their own sub-folder
// (הזמנות זכוכית / הזמנות פרזול / רשימות חיתוך / דוחות עלויות); CSV files use "Save as".
import { savePdfBytes, type PdfExportResult } from "../pdfExporter";
import { saveGeneratedFile } from "../rfq/rfqExport";
import type { ProductionDocumentKind } from "../types";

export function safeFilePart(s: string): string {
  const printable = Array.from(s, (ch) => (ch.charCodeAt(0) < 32 ? "_" : ch)).join("");
  return printable.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function productionFilename(kind: ProductionDocumentKind, customer: string, quoteNo: string, ext: "pdf" | "csv"): string {
  const label = { glass_order: "הזמנת זכוכית", hardware_order: "הזמנת פרזול", profile_order: "הזמנת פרופילים", cutting_list: "רשימת חיתוך", cost_report: "דוח עלויות" }[kind];
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${[label, quoteNo, safeFilePart(customer), date].filter(Boolean).join(" ")}.${ext}`;
}

export async function saveProductionPdf(
  bytes: Uint8Array,
  kind: ProductionDocumentKind,
  filename: string,
  pdfSaveFolder?: string
): Promise<PdfExportResult> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return savePdfBytes(buffer, { filename, year: new Date().getFullYear(), pdfSaveFolder, documentType: kind, replaceExisting: true });
}

export function saveCsv(csv: string, filename: string): Promise<boolean> {
  return saveGeneratedFile(csv, filename, "text/csv;charset=utf-8");
}
