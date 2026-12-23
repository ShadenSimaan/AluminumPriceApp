// FILE: src/pdfExporter.ts
// Handles PDF export for the aluminum quote app

import type { PdfEklienCatalog } from "./quote/eklienCatalogPdf";
import type { DocumentType, PdfDocumentKind, SeriesAppendixSettings } from "./types";
import type { RfqItem } from "./rfq/types";
import type { DiscountMode, PriceBasis } from "./quote/pricing";
import { ADDITION_PROFILE_LABEL, normalizeDocumentType, pdfFolderSegments } from "./types";

// Check if running in Tauri
function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

// Get save path and create folder structure for PDFs
// If customFolder is provided, use it; otherwise use Desktop
async function getPdfSavePath(
  filename: string,
  year: number,
  customFolder?: string,
  documentType?: PdfDocumentKind,
  group?: string
): Promise<string | null> {
  if (!isTauri()) {
    return null; // Browser - use download
  }
  
  try {
    console.log("Starting getPdfSavePath...");
    console.log("Parameters - filename:", filename, "year:", year);
    
    // Import path API - try different import methods
    let pathApi: any;
    try {
      pathApi = await import("@tauri-apps/api/path");
      console.log("Path API imported successfully");
      console.log("Path API keys:", Object.keys(pathApi));
    } catch (importError: any) {
      console.error("Failed to import @tauri-apps/api/path:", importError);
      throw new Error(`Failed to import path API: ${importError?.message || importError}`);
    }
    
    const fsApi = await import("@tauri-apps/plugin-fs");
    console.log("FS API imported successfully");
    console.log("FS API keys:", Object.keys(fsApi));
    
    // If using custom folder, request permission scope for it
    if (customFolder && customFolder.trim()) {
      try {
        // Request scope for the custom folder and all subdirectories
        const folderPath = customFolder.trim();
        console.log("Requesting scope for custom folder:", folderPath);
        
        // In Tauri 2.0, we need to scope the folder for access
        // The scope API allows us to add paths dynamically
        const fsApiAny = fsApi as any;
        if (typeof fsApiAny.scope === "function") {
          await fsApiAny.scope(folderPath, { recursive: true });
          console.log("Scope granted for folder:", folderPath);
        } else if (fsApiAny.allowScope) {
          // Alternative API name
          await fsApiAny.allowScope(folderPath, { recursive: true });
          console.log("Scope granted for folder (via allowScope):", folderPath);
        }
      } catch (scopeError: any) {
        console.warn("Could not set scope (may already be scoped):", scopeError);
        // Continue anyway - the folder might already be in scope from dialog selection
      }
    }
    
    // Determine base path: use custom folder if provided, otherwise Desktop
    let basePath: string;
    
    if (customFolder && customFolder.trim()) {
      // Use custom folder (path shown in UI)
      console.log("Using custom folder:", customFolder);
      basePath = customFolder.trim();
      // Skip exists check - user selected this folder; permission may block exists() even when folder is valid
    } else {
      // Get desktop directory - try multiple methods
      try {
        // Method 1: Try desktopDir() function
        if (typeof pathApi.desktopDir === "function") {
          console.log("Trying desktopDir()...");
          basePath = await pathApi.desktopDir();
          console.log("Desktop path (from desktopDir):", basePath);
        } 
        // Method 2: Try using path.join with known Windows paths
        else {
          console.log("desktopDir not found, trying alternative method...");
          // On Windows, Desktop is typically at %USERPROFILE%\Desktop
          // We'll use the home directory and append Desktop
          try {
            console.log("Trying homeDir()...");
            const homeDir = await pathApi.homeDir();
            console.log("Home directory:", homeDir);
            basePath = await pathApi.join(homeDir, "Desktop");
            console.log("Desktop path (from homeDir + Desktop):", basePath);
          } catch (homeError: any) {
            console.error("Failed to get home directory:", homeError);
            console.error("Home error details:", JSON.stringify(homeError, null, 2));
            throw new Error(`Could not get desktop path: ${homeError?.message || homeError}`);
          }
      }
    } catch (desktopError: any) {
      console.error("Failed to get desktop directory:", desktopError);
      console.error("Desktop error details:", JSON.stringify(desktopError, null, 2));
      throw new Error(`Failed to get desktop directory: ${desktopError?.message || desktopError}`);
    }
    }
    
    if (!basePath || basePath.trim() === "") {
      throw new Error("Base path is empty or undefined");
    }
    
    // [BASE_PATH]/[document type]/[YEAR]/[customer or supplier]/filename.pdf
    // Every kind of PDF gets its own folder, in the Settings folder as well as on the Desktop.
    const targetFolder = await pathApi.join(basePath, ...pdfFolderSegments(documentType, year, group));
    const fullPath = await pathApi.join(targetFolder, filename);

    console.log("Target folder:", targetFolder);
    console.log("Full path:", fullPath);
    
    // Create folders if they don't exist
    // In Tauri 2.0 plugin-fs, we'll use a workaround: create a temp file in each directory
    // This forces the directory to be created, then we remove the temp file
    try {
      // Helper function to create a directory recursively
      const ensureDirectory = async (dirPath: string) => {
        console.log(`Checking if directory exists: ${dirPath}`);
        const exists = await fsApi.exists(dirPath);
        if (exists) {
          console.log(`Directory already exists: ${dirPath}`);
          return; // Directory already exists
        }
        
        console.log(`Directory does not exist, creating: ${dirPath}`);
        
        // Create parent directory first if it doesn't exist
        const parentDir = await pathApi.dirname(dirPath);
        console.log(`Parent directory: ${parentDir}`);
        if (parentDir !== dirPath && parentDir !== "." && !(await fsApi.exists(parentDir))) {
          console.log(`Parent directory doesn't exist, creating it first: ${parentDir}`);
          await ensureDirectory(parentDir);
        }
        
        // Try using fs.mkdir if available (Tauri 2.0 plugin-fs)
        try {
          if (fsApi.mkdir) {
            console.log(`Using fs.mkdir to create: ${dirPath}`);
            await fsApi.mkdir(dirPath, { recursive: true });
            if (await fsApi.exists(dirPath)) {
              console.log(`Directory created successfully via mkdir: ${dirPath}`);
              return;
            }
          }
        } catch (mkdirError: any) {
          console.warn(`fs.mkdir failed:`, mkdirError);
        }
        
        // Fallback: Use shell command (Windows)
        try {
          console.log(`Attempting to create directory using shell command: ${dirPath}`);
          const shellModule = await import("@tauri-apps/plugin-shell");
          const { Command } = shellModule;
          
          // On Windows, use 'mkdir' command - pass path as separate argument
          // The path should be passed directly, not quoted in the array
          let mkdirCommand;
          if (typeof Command.create === "function") {
            mkdirCommand = Command.create("cmd", ["/c", "mkdir", dirPath]);
          } else {
            mkdirCommand = new (Command as any)("cmd", ["/c", "mkdir", dirPath]);
          }
          
          const result = await mkdirCommand.execute();
          console.log(`Shell mkdir executed, result:`, result);
          
          // Wait a bit for the directory to be created
          await new Promise(resolve => setTimeout(resolve, 100));
          
          // Verify the directory was created
          if (await fsApi.exists(dirPath)) {
            console.log(`Directory created successfully via shell: ${dirPath}`);
            return;
          } else {
            // Try one more time after a longer wait
            await new Promise(resolve => setTimeout(resolve, 200));
            if (await fsApi.exists(dirPath)) {
              console.log(`Directory created successfully via shell (after retry): ${dirPath}`);
              return;
            }
            throw new Error("Directory was not created after shell command");
          }
        } catch (shellError: any) {
          console.error(`Shell method failed:`, shellError);
          throw new Error(`Failed to create directory ${dirPath}: ${shellError?.message || shellError}. Make sure you have write permissions.`);
        }
      };
      
      // Create the target folder (and its type / year parents)
      await ensureDirectory(targetFolder);
    } catch (folderError: any) {
      console.error("Failed to create folders:", folderError);
      if (customFolder && customFolder.trim()) {
        console.warn("Returning path anyway so export can try scope and write");
        return fullPath;
      }
      throw new Error(`Failed to create folders: ${folderError?.message || folderError}`);
    }
    
    console.log("Returning full path:", fullPath);
    return fullPath;
  } catch (error: any) {
    console.error("Error getting Desktop path:", error);
    console.error("Error name:", error?.name);
    console.error("Error message:", error?.message);
    console.error("Error stack:", error?.stack);
    if (error?.cause) {
      console.error("Error cause:", error.cause);
    }
    // Show more details about the error
    if (error?.message) {
      console.error("Detailed error message:", error.message);
    }
    return null;
  }
}

const PDF_FONT_NAME = "NotoHebrew";
const PDF_FONT_FILE_REGULAR = "NotoSansHebrew-Regular.ttf";
const PDF_FONT_FILE_BOLD = "NotoSansHebrew-Bold.ttf";
const HEBREW_REGEX = /[\u0590-\u05FF]/;

// --- Public types this module expects (structural typing, no need to import your own) ---

export interface PdfAddon {
  name: string;
  price: string;
  checked: boolean;
  custom?: boolean;
}

export interface PdfLineItem {
  id?: string;
  widthCm: string;
  heightCm: string;
  qty: string;
  location?: string;
  details?: string;
  unitPrice: string;
  manualUnitPrice?: string;
  priceBasis?: PriceBasis;
  subtotal?: number;
  addons: PdfAddon[];
  profileName?: string; // make sure this exists on your items
  customerDescription?: string;
  configuration?: RfqItem;
  /** Estimator's explicit series for this line (see LineItem.seriesRefs). */
  seriesRefs?: string[];
  /** Company of the line's profile; its logo is shown in the PDF. */
  manufacturer?: PdfManufacturer;
}

export interface PdfManufacturer {
  id: string;
  name: string;
  logoUrl?: string;
}

export interface PdfFreeFormAddition {
  id?: string;
  name: string;
  price: string;
  qty: string;
}

export interface PdfQuotePayload {
  title: string;
  documentType?: DocumentType;
  documentNumber?: number;
  /** Running number of a הצעת מחיר. */
  quoteNumber?: number;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  pdfDateMs?: number;
  notes?: string;
  validityText?: string;
  paymentTerms?: string;
  installationTerms?: string;
  taxPercentText: string; // e.g. "18" or "0.18"
  discountPercentText?: string;
  discountMode?: DiscountMode;
  discountFinalText?: string;
  /** The price the customer pays including VAT, when the total was fixed; the items already add up to it. */
  finalTotalText?: string;
  items: PdfLineItem[];
  freeFormAdditions?: PdfFreeFormAddition[];
  pdfSaveFolder?: string; // Optional custom folder path for saving PDFs
  dimensionUnit?: "cm" | "mm"; // display dimensions in cm or mm (data is stored in cm)
  /** When false, do not draw the overall totals box (מחיר/מע״מ/סה״כ) */
  showTotals?: boolean;
  /** When false, skip the per-window drawings and specs after the items table. */
  includeProductDetails?: boolean;
  /** Series information sheets appended after the quotation (absent = off). */
  seriesAppendix?: SeriesAppendixSettings;
  /** True when the quote has not changed since it was last saved (shown in the "file exists" prompt). */
  quoteUnchanged?: boolean;
  /** "אפשרויות זכוכית" section at the end of the PDF: names and descriptions only, never prices. */
  glassOptions?: PdfGlassOption[];
  /** Adds the original Kalil hardware note on the main page. */
  originalHardwareNote?: boolean;
  /** EKLIEN "קטלוג המוצרים שלך" and "אפשרויות שדרוג" (customer-safe content only). */
  eklienCatalog?: PdfEklienCatalog;
}

export interface PdfGlassOption {
  /** Glass type id (built-in ones get a picture and a comparison row). */
  id?: string;
  name: string;
  nameEn?: string;
  description: string;
  /** "מתאים במיוחד ל…" — where this type fits best. */
  examples?: string;
  /** 1–3 for the quick comparison (built-in types only). */
  rating?: { light: number; sun: number; insulation: number };
}

export type PdfExportResult =
  | { success: true; savedPath: string; reusedExisting?: boolean }
  | { success: false; error: string };

// --- small helpers ---

function parseLooseNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") return isFinite(value) ? value : 0;
  if (value == null) return 0;
  const cleaned = String(value).replace(/[^0-9,\.\-]/g, "").replace(",", ".");
  const n = parseFloat(cleaned);
  return isFinite(n) ? n : 0;
}

function normalizeTaxPercent(raw: number): number {
  if (!isFinite(raw) || raw <= 0) return 0;
  if (raw > 1) return raw / 100;
  return raw;
}

// Simple number formatter for money (no bidi marks)
const moneyNumberFmt = new Intl.NumberFormat("he-IL", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
function formatMoneyPdf(value: number): string {
  // digits + ₪ at the end, LTR so it doesn't get reversed
  return `${moneyNumberFmt.format(value)} ₪`;
}

// Format number without currency symbol (for table columns)
function formatNumberPdf(value: number): string {
  // Just the number, no currency symbol
  return moneyNumberFmt.format(value);
}

const dateFmt = new Intl.DateTimeFormat("he-IL");

// Detect if a string is mostly RTL (Hebrew) or LTR (Latin/English)
function isRTLText(text: string): boolean {
  return HEBREW_REGEX.test(text);
}

// Draw text with smart direction:
//   Hebrew → RTL/right, English → LTR/left/center
function drawTextSmart(
  doc: any,
  text: string,
  x: number,
  y: number,
  opts: { align?: "left" | "right" | "center"; forceRtl?: boolean } = {}
) {
  const rtl = opts.forceRtl ?? isRTLText(text);
  const align = opts.align ?? (rtl ? "right" : "left");

  const prevR2L = (doc as any).R2L;
  try {
    (doc as any).setR2L?.(rtl);
  } catch {}
  doc.text(text, x, y, { align });
  try {
    (doc as any).setR2L?.(prevR2L);
  } catch {}
}

/** Possible base paths for fonts (browser and Tauri). */
function getFontBasePaths(): string[] {
  const paths: string[] = [];
  if (typeof document !== "undefined" && document.baseURI) {
    try {
      const base = new URL(document.baseURI);
      paths.push(new URL("fonts/", base).href);
      paths.push(new URL("./fonts/", base).href);
    } catch {
      paths.push("/fonts/");
    }
  } else {
    paths.push("/fonts/");
  }
  return paths;
}

/** Fetch font bytes; tries multiple URLs so it works in dev, production, and Tauri. */
async function fetchFontBytes(filename: string): Promise<ArrayBuffer> {
  const paths = getFontBasePaths();
  let lastError: Error | null = null;
  for (const base of paths) {
    const url = base.endsWith("/") ? `${base}${filename}` : `${base}/${filename}`;
    try {
      const resp = await fetch(url);
      if (resp.ok) return await resp.arrayBuffer();
      lastError = new Error(`HTTP ${resp.status}`);
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw lastError ?? new Error("font missing");
}

/** Register Noto Hebrew font (3-arg addFont so jsPDF uses default Unicode handling). Returns true if font was loaded. */
async function ensureHebrewFont(doc: any): Promise<boolean> {
  try {
    const buf = await fetchFontBytes(PDF_FONT_FILE_REGULAR);
    const base64Regular = arrayBufferToBase64(buf);

    doc.addFileToVFS(PDF_FONT_FILE_REGULAR, base64Regular);
    doc.addFont(PDF_FONT_FILE_REGULAR, PDF_FONT_NAME, "normal");

    try {
      const boldBuf = await fetchFontBytes(PDF_FONT_FILE_BOLD);
      const base64Bold = arrayBufferToBase64(boldBuf);
      doc.addFileToVFS(PDF_FONT_FILE_BOLD, base64Bold);
      doc.addFont(PDF_FONT_FILE_BOLD, PDF_FONT_NAME, "bold");
    } catch {
      doc.addFont(PDF_FONT_FILE_REGULAR, PDF_FONT_NAME, "bold");
    }
    doc.setFont(PDF_FONT_NAME, "bold");
    return true;
  } catch (e) {
    console.warn(
      "Hebrew font not found. Place NotoSansHebrew-Regular.ttf in public/fonts/. Proceeding with default font.",
      e
    );
    return false;
  }
}

/** Ensure PDF text is bold. Use built-in font if Hebrew font was not loaded (avoids 'widths' of undefined). */
function setPdfBold(doc: any, useHebrew: boolean) {
  if (useHebrew) {
    doc.setFont(PDF_FONT_NAME, "bold");
  } else {
    doc.setFont("Helvetica", "bold");
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result));
    fr.onerror = rej;
    fr.readAsDataURL(blob);
  });
}

// --------- MAIN PUBLIC API ---------

/** Distinct company names of the quote lines (Alumil, קליל, EKLEIN…), in first-seen order. */
export function pdfCompanyNames(items: Pick<PdfLineItem, "manufacturer">[]): string[] {
  const names: string[] = [];
  for (const it of items) {
    const name = it.manufacturer?.name?.trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/** Build filename for PDF (customer name + quote companies + optional doc number + date). */
export function getPdfFilename(
  customerName: string,
  pdfDateMs?: number,
  documentType?: DocumentType,
  documentNumber?: number,
  companyNames: string[] = []
): string {
  const sourceDate = pdfDateMs ? new Date(pdfDateMs) : new Date();
  const yyyy = sourceDate.getFullYear();
  const mm = String(sourceDate.getMonth() + 1).padStart(2, "0");
  const dd = String(sourceDate.getDate()).padStart(2, "0");
  const datePart = `${yyyy}-${mm}-${dd}`;
  const nameForFile = (customerName || "לקוח ללא שם").trim().replace(/^לכבוד\s+/, "");
  const companies = companyNames.length ? ` - ${companyNames.join(" + ")}` : "";
  const safeBase = `${nameForFile}${companies}`.replace(/[\\/:*?"<>|]/g, "_");
  const type = normalizeDocumentType(documentType);
  if (type === "payment_request" && documentNumber != null && documentNumber > 0) {
    const numPart = String(Math.floor(documentNumber)).padStart(4, "0");
    return `${safeBase} חשבון-${numPart} ${datePart}.pdf`;
  }
  return `${safeBase} ${datePart}.pdf`;
}

/** Builds the customer PDF in memory (same document as export / print) without saving or opening it. */
export async function buildQuotePdfForSharing(
  payload: PdfQuotePayload
): Promise<{ success: true; bytes: Uint8Array; filename: string } | { success: false; error: string }> {
  if (!payload.customerName.trim()) return { success: false, error: "אנא הזן/י שם לקוח לפני שליחה" };
  if (!payload.items.length && !payload.freeFormAdditions?.length) {
    return { success: false, error: "ההצעה ריקה. הוסף/י פריטים לפני שליחה." };
  }
  const filename = getPdfFilename(
    payload.customerName,
    payload.pdfDateMs,
    normalizeDocumentType(payload.documentType),
    payload.documentNumber,
    pdfCompanyNames(payload.items)
  );
  try {
    const { buildQuotePdfBytes } = await import("./buildPdfWithPdfLib");
    return { success: true, bytes: await buildQuotePdfBytes(payload), filename };
  } catch (e: any) {
    return { success: false, error: `שגיאה ביצירת PDF: ${e?.message || String(e)}` };
  }
}

/** `openAfterSave: false` saves the PDF in the usual place without opening it (used when sending on WhatsApp). */
export async function exportQuotePdf(payload: PdfQuotePayload, options: { openAfterSave?: boolean } = {}): Promise<PdfExportResult> {
  const { customerName, customerPhone, customerEmail, notes } = payload;

  if (!customerName.trim()) {
    return { success: false, error: "אנא הזן/י שם לקוח לפני יצוא PDF" };
  }
  if (!payload.items.length && (!payload.freeFormAdditions || payload.freeFormAdditions.length === 0)) {
    return { success: false, error: "ההצעה ריקה. הוסף/י פריטים לפני יצוא PDF." };
  }

  const pdfSourceDate = payload.pdfDateMs ? new Date(payload.pdfDateMs) : new Date();
  const yyyy = pdfSourceDate.getFullYear();
  const documentType = normalizeDocumentType(payload.documentType);
  const filename = getPdfFilename(
    customerName,
    payload.pdfDateMs,
    documentType,
    payload.documentNumber,
    pdfCompanyNames(payload.items)
  );
  // Each customer gets a folder of their own: הצעת מחיר/2026/משה כהן/...
  const group = pdfCustomerFolder(customerName);

  // Always write the PDF that הדפסה opens. Reusing an older file showed a different document.
  let replaceExisting = false;
  if (isTauri()) {
    try {
      const fsModule = await import("@tauri-apps/plugin-fs");
      let savePath = await getPdfSavePath(
        filename,
        yyyy,
        payload.pdfSaveFolder,
        documentType,
        group
      );
      if (!savePath && payload.pdfSaveFolder?.trim()) {
        const pathModule = await import("@tauri-apps/api/path");
        const base = payload.pdfSaveFolder.trim();
        savePath = await pathModule.join(base, ...pdfFolderSegments(documentType, yyyy, group), filename);
      }
      if (savePath && (await fsModule.exists(savePath))) replaceExisting = true;
    } catch (existingCheckErr: any) {
      console.warn("Existing PDF check failed, continuing with normal export:", existingCheckErr?.message || existingCheckErr);
    }
  }

  // Use pdf-lib for PDF generation - proper Unicode/Hebrew support (embeds font from CDN, no local fonts needed)
  let pdfArrayBuffer: ArrayBuffer;
  try {
    const { buildQuotePdfBytes } = await import("./buildPdfWithPdfLib");
    const pdfBytes = await buildQuotePdfBytes(payload);
    pdfArrayBuffer = pdfBytes.buffer.slice(
      pdfBytes.byteOffset,
      pdfBytes.byteOffset + pdfBytes.byteLength
    );
  } catch (e: any) {
    console.error("PDF generation failed (pdf-lib):", e);
    return {
      success: false,
      error: `שגיאה ביצוא PDF: ${e?.message || String(e)}`,
    };
  }

  return savePdfBytes(pdfArrayBuffer, {
    filename,
    year: yyyy,
    pdfSaveFolder: payload.pdfSaveFolder,
    documentType,
    group,
    replaceExisting,
    openAfterSave: options.openAfterSave,
  });
}

/** Customer folder name for quotes / payment requests ("לכבוד משה כהן" → "משה כהן"). */
export function pdfCustomerFolder(customerName: string): string {
  return (customerName || "").trim().replace(/^לכבוד\s+/, "");
}

/**
 * Save already-built PDF bytes: Tauri → [custom folder or Desktop]/{type}/[year]/[group]/filename and reveal it;
 * browser → open in a new tab and download. `group` is the customer / supplier / job folder inside the year.
 */
export async function savePdfBytes(
  pdfArrayBuffer: ArrayBuffer,
  opts: { filename: string; year: number; pdfSaveFolder?: string; documentType?: PdfDocumentKind; group?: string; replaceExisting?: boolean; openAfterSave?: boolean }
): Promise<PdfExportResult> {
  const { filename, documentType, group } = opts;
  const openAfterSave = opts.openAfterSave !== false;
  const yyyy = opts.year;
  const payload = { pdfSaveFolder: opts.pdfSaveFolder };

  // 🔹 IMPORTANT PART: Save PDF and open it
  // Check if we're in Tauri environment
  const isTauriEnv = isTauri();
  
  if (isTauriEnv) {
    try {
      console.log("=== PDF EXPORT START ===");
      console.log("Tauri environment detected, saving PDF...");
      
      // In Tauri: Save to Desktop/{document type}/[YEAR]/ and open with default viewer
      const fsModule = await import("@tauri-apps/plugin-fs");
      const openerModule = await import("@tauri-apps/plugin-opener");
      const pathModule = await import("@tauri-apps/api/path");
      const dialogModule = await import("@tauri-apps/plugin-dialog");
      
      console.log("All modules imported successfully");
      console.log("fsModule methods:", Object.keys(fsModule));
      
      // Get save path: [CUSTOM_FOLDER or Desktop]/[YEAR]/filename.pdf
      let savePath = await getPdfSavePath(
        filename,
        yyyy,
        payload.pdfSaveFolder,
        documentType,
        group
      );

      if (!savePath && payload.pdfSaveFolder && payload.pdfSaveFolder.trim()) {
        console.warn("getPdfSavePath returned null; using shown folder path");
        const base = payload.pdfSaveFolder.trim();
        const yearFolder = await pathModule.join(base, ...pdfFolderSegments(documentType, yyyy, group));
        savePath = await pathModule.join(yearFolder, filename);
        console.log("Built save path from shown folder:", savePath);
        // Scope and create year folder so the write can succeed
        try {
          const fsAny = fsModule as any;
          if (typeof fsAny.scope === "function") {
            await fsAny.scope(base, { recursive: true });
          } else if (typeof fsAny.allowScope === "function") {
            await fsAny.allowScope(base, { recursive: true });
          }
          if (fsModule.mkdir && !(await fsModule.exists(yearFolder))) {
            await fsModule.mkdir(yearFolder, { recursive: true });
          }
        } catch (fallbackErr: any) {
          console.warn("Fallback scope/mkdir:", fallbackErr?.message || fallbackErr);
        }
      }
      
      if (!savePath) {
        console.error("getPdfSavePath returned null");
        throw new Error("Failed to get save path - check console for details");
      }
      
      console.log("Got save path successfully:", savePath);
      
      // PDF already generated with pdf-lib (Unicode/Hebrew support)
      console.log("PDF array buffer ready, size:", pdfArrayBuffer.byteLength, "bytes");
      
      // Get the folder path (year folder) to open in Windows Explorer
      // Extract directory from the full file path
      const folderPath = await pathModule.dirname(savePath);
      console.log("Folder path (year folder):", folderPath);
      console.log("PDF array buffer generated, size:", pdfArrayBuffer.byteLength, "bytes");
      
      // Try alternative approach: Use save dialog to get explicit permission
      // This ensures Tauri grants permission for the specific file path
      let finalSavePath = savePath;
      
      // If using custom folder, try to use save dialog to get permission.
      // Skipped when replacing: the user already confirmed, and Windows would ask to overwrite a second time.
      if (payload.pdfSaveFolder && payload.pdfSaveFolder.trim() && !opts.replaceExisting) {
        try {
          console.log("Using custom folder, attempting to get permission via save dialog...");
          const saveResult = await dialogModule.save({
            defaultPath: savePath,
            title: "שמור PDF",
            filters: [{ name: "PDF", extensions: ["pdf"] }],
          });
          
          if (saveResult) {
            finalSavePath = typeof saveResult === "string" ? saveResult : savePath;
            console.log("Save dialog returned path:", finalSavePath);
            // Update the folder path if save dialog changed it
            const newFolderPath = await pathModule.dirname(finalSavePath);
            if (newFolderPath !== folderPath) {
              console.log("Folder path updated to:", newFolderPath);
            }
          } else {
            console.log("Save dialog was cancelled, using original path");
          }
        } catch (dialogError: any) {
          console.warn("Save dialog failed, using direct path:", dialogError);
          // Continue with original path
        }
      }
      
      // Ensure the directory path is in scope before writing
      // This is critical for custom folders in Tauri 2.0
      const finalFolderPath = await pathModule.dirname(finalSavePath);
      console.log("Final folder path:", finalFolderPath);
      console.log("Final save path:", finalSavePath);
      console.log("Available fsModule methods:", Object.keys(fsModule));
      
      // Try multiple methods to request scope
      let scopeGranted = false;
      try {
        const fsModuleAny = fsModule as any;
        // Method 1: Try scope function
        if (typeof fsModuleAny.scope === "function") {
          console.log("Attempting Method 1: fsModule.scope()");
          await fsModuleAny.scope(finalFolderPath, { recursive: true });
          console.log("✓ Method 1: Scope granted via scope()");
          scopeGranted = true;
        }
        // Method 2: Try allowScope
        else if (typeof fsModuleAny.allowScope === "function") {
          console.log("Attempting Method 2: fsModule.allowScope()");
          await fsModuleAny.allowScope(finalFolderPath, { recursive: true });
          console.log("✓ Method 2: Scope granted via allowScope()");
          scopeGranted = true;
        }
        // Method 3: Check if there's a requestPermission method
        else if (typeof fsModuleAny.requestPermission === "function") {
          console.log("Attempting Method 3: fsModule.requestPermission()");
          await fsModuleAny.requestPermission(finalFolderPath);
          console.log("✓ Method 3: Permission granted via requestPermission()");
          scopeGranted = true;
        } else {
          console.warn("⚠ No scope method found. Available methods:", Object.keys(fsModule));
        }
      } catch (scopeError: any) {
        console.error("❌ SCOPE ERROR DETAILS:");
        console.error("Error name:", scopeError?.name);
        console.error("Error message:", scopeError?.message);
        console.error("Error stack:", scopeError?.stack);
        console.error("Error cause:", scopeError?.cause);
        console.error("Full error:", JSON.stringify(scopeError, Object.getOwnPropertyNames(scopeError), 2));
        // Continue anyway - try to write
      }
      
      // Save PDF to the folder
      console.log("=== ATTEMPTING TO WRITE FILE ===");
      console.log("Save path:", finalSavePath);
      console.log("Folder path:", finalFolderPath);
      console.log("Scope granted:", scopeGranted);
      console.log("PDF size:", pdfArrayBuffer.byteLength, "bytes");
      
      try {
        console.log("Calling fsModule.writeFile()...");
        // Try to write the file - Tauri will handle permissions
        await fsModule.writeFile(finalSavePath, new Uint8Array(pdfArrayBuffer));
        console.log("✓✓✓ PDF SAVED SUCCESSFULLY! ✓✓✓");
      } catch (writeError: any) {
        console.error("❌❌❌ FULL WRITE ERROR DETAILS ❌❌❌");
        console.error("Error type:", typeof writeError);
        console.error("Error name:", writeError?.name);
        console.error("Error message:", writeError?.message);
        console.error("Error stack:", writeError?.stack);
        console.error("Error cause:", writeError?.cause);
        console.error("Error code:", writeError?.code);
        console.error("Error toString():", writeError?.toString());
        console.error("Error valueOf():", writeError?.valueOf?.());
        console.error("Error keys:", Object.keys(writeError));
        console.error("Full error JSON:", JSON.stringify(writeError, Object.getOwnPropertyNames(writeError), 2));
        
        // Log all enumerable properties
        for (const key in writeError) {
          try {
            console.error(`Error.${key}:`, writeError[key]);
          } catch (e) {
            console.error(`Error.${key}: [cannot access]`);
          }
        }
        
        // Get error message
        const errorMsg = writeError?.message || String(writeError) || "Unknown error";
        const errorName = writeError?.name || "Error";
        const errorCode = writeError?.code || "N/A";
        
        console.error("=== ERROR SUMMARY ===");
        console.error(`Name: ${errorName}`);
        console.error(`Message: ${errorMsg}`);
        console.error(`Code: ${errorCode}`);
        console.error(`Path: ${finalSavePath}`);
        
        // If it's a permission error, provide helpful message with full details
        if (errorMsg.includes("forbidden") || errorMsg.includes("permission") || errorMsg.includes("denied") || errorMsg.includes("not allowed")) {
          const fullErrorDetails = `
שגיאה מלאה ביצוא PDF:

שם שגיאה: ${errorName}
הודעה: ${errorMsg}
קוד שגיאה: ${errorCode}
נתיב קובץ: ${finalSavePath}
תיקיית בסיס: ${payload.pdfSaveFolder || "Desktop (default)"}
תיקיית שנה: ${finalFolderPath}
Scope הוענק: ${scopeGranted ? "כן" : "לא"}

פתרונות אפשריים:
1. ודא שהתיקייה קיימת וניתנת לכתיבה
2. נסה לבחור תיקייה אחרת בהגדרות
3. ודא שיש לך הרשאות כתיבה לתיקייה
          `.trim();
          throw new Error(fullErrorDetails);
        }
        throw writeError;
      }
      
      // Open the file that was just written — the same PDF הדפסה shows — and select it in the folder.
      if (openAfterSave) try {
        await openerModule.openPath(finalSavePath);
      } catch (openErr: any) {
        console.warn("Could not open exported PDF:", openErr?.message || openErr);
      }
      if (openAfterSave) try {
        await revealPdfFile(finalSavePath);
        console.log("✓ Revealed PDF in file manager");
      } catch (revealErr: any) {
        console.warn("⚠ Could not reveal PDF in file manager:", revealErr?.message || revealErr);
      }
      
      console.log("=== PDF EXPORT COMPLETE ===");
      return { success: true, savedPath: finalSavePath };
      
    } catch (error: any) {
      console.error("❌ Error in Tauri PDF export:", error);
      console.error("Error details:", {
        name: error?.name,
        message: error?.message,
        stack: error?.stack
      });
      throw error;
    }
  } else {
    // In browser: open in new window and download
    console.log("Browser environment, using standard download...");
    const blob = new Blob([pdfArrayBuffer], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    if (openAfterSave) window.open(url, "_blank");
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    // Revoking immediately can blank the tab opened above before it has loaded.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { success: true, savedPath: "" };
  }
}

export type PdfPrintResult = { success: true } | { success: false; error: string };

/**
 * Build the quote PDF and open it in a viewer so the user can print
 * and choose a printer (system print dialog / PDF app Print).
 */
export async function printQuotePdf(payload: PdfQuotePayload): Promise<PdfPrintResult> {
  const { customerName } = payload;

  if (!customerName.trim()) {
    return { success: false, error: "אנא הזן/י שם לקוח לפני הדפסה" };
  }
  if (!payload.items.length && (!payload.freeFormAdditions || payload.freeFormAdditions.length === 0)) {
    return { success: false, error: "ההצעה ריקה. הוסף/י פריטים לפני הדפסה." };
  }

  let pdfArrayBuffer: ArrayBuffer;
  try {
    const { buildQuotePdfBytes } = await import("./buildPdfWithPdfLib");
    const pdfBytes = await buildQuotePdfBytes(payload);
    pdfArrayBuffer = pdfBytes.buffer.slice(
      pdfBytes.byteOffset,
      pdfBytes.byteOffset + pdfBytes.byteLength
    );
  } catch (e: any) {
    console.error("PDF generation failed (print):", e);
    return {
      success: false,
      error: `שגיאה ביצירת PDF להדפסה: ${e?.message || String(e)}`,
    };
  }

  const filename = getPdfFilename(
    customerName,
    payload.pdfDateMs,
    normalizeDocumentType(payload.documentType),
    payload.documentNumber,
    pdfCompanyNames(payload.items)
  );

  return printPdfBytes(pdfArrayBuffer, filename);
}

/** Open already-built PDF bytes for printing (Tauri: temp file in the default viewer; browser: print dialog). */
export async function printPdfBytes(pdfArrayBuffer: ArrayBuffer, filename: string): Promise<PdfPrintResult> {
  if (isTauri()) {
    try {
      // Write to TEMP only — avoids Desktop/subfolder scope issues (exists/mkdir).
      // Print does not need the permanent export folder; export handles that.
      const fsModule = await import("@tauri-apps/plugin-fs");
      const openerModule = await import("@tauri-apps/plugin-opener");
      const pathModule = await import("@tauri-apps/api/path");

      const temp = await pathModule.tempDir();
      const printDir = await pathModule.join(temp, "AluPrice-print");
      try {
        await fsModule.mkdir(printDir, { recursive: true });
      } catch {
        // Directory may already exist
      }
      const filePath = await pathModule.join(printDir, filename);

      await fsModule.writeFile(filePath, new Uint8Array(pdfArrayBuffer));
      await openerModule.openPath(filePath);
      return { success: true };
    } catch (error: any) {
      console.error("Error opening PDF for print:", error);
      return {
        success: false,
        error: error?.message || String(error) || "לא ניתן לפתוח את ה-PDF להדפסה",
      };
    }
  }

  // Browser: open PDF in a new tab and show the print dialog
  try {
    const blob = new Blob([pdfArrayBuffer], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const printWindow = window.open(url, "_blank");
    if (!printWindow) {
      URL.revokeObjectURL(url);
      return { success: false, error: "הדפדפן חסם את חלון ההדפסה. אפשר חלונות קופצים ונסה שוב." };
    }
    const tryPrint = () => {
      try {
        printWindow.focus();
        printWindow.print();
      } catch (err) {
        console.warn("Could not auto-open print dialog:", err);
      }
    };
    // PDF viewers often don't fire load reliably — retry shortly after open
    printWindow.addEventListener("load", () => setTimeout(tryPrint, 400));
    setTimeout(tryPrint, 800);
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return { success: true };
  } catch (error: any) {
    return {
      success: false,
      error: error?.message || String(error) || "שגיאה בהדפסת PDF",
    };
  }
}

/** Returns the folder path where PDFs are (or will be) saved. Null if not in Tauri. */
export async function getPdfSaveFolderPath(
  customFolder?: string,
  documentType?: PdfDocumentKind
): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const pathApi = await import("@tauri-apps/api/path");
    const year = new Date().getFullYear();
    let basePath: string;
    if (customFolder && customFolder.trim()) {
      basePath = customFolder.trim();
    } else if (typeof pathApi.desktopDir === "function") {
      basePath = await pathApi.desktopDir();
    } else {
      const homeDir = await pathApi.homeDir();
      basePath = await pathApi.join(homeDir, "Desktop");
    }
    return await pathApi.join(basePath, ...pdfFolderSegments(documentType, year));
  } catch {
    return null;
  }
}

/** Opens the folder where PDF files are saved (year subfolder that actually contains the PDFs). */
export async function openPdfSaveFolder(
  customFolder?: string,
  documentType?: PdfDocumentKind
): Promise<{ success: boolean; error?: string }> {
  if (!isTauri()) {
    return { success: false, error: "זמין רק באפליקציה" };
  }

  // Always resolve to the **year folder** that holds the PDFs
  const folderPath = await getPdfSaveFolderPath(
    customFolder && customFolder.trim() ? customFolder.trim() : undefined,
    documentType
  );

  if (!folderPath) return { success: false, error: "לא ניתן לקבוע את נתיב התיקייה" };

  try {
    const opener = await import("@tauri-apps/plugin-opener");
    await opener.openPath(folderPath);
    return { success: true };
  } catch (e: any) {
    const msg = e?.message || String(e);
    if (msg.includes("Not allowed") || msg.includes("not allowed")) {
      try {
        const shell = await import("@tauri-apps/plugin-shell");
        const { Command } = shell;
        const cmd = typeof Command.create === "function"
          ? Command.create("explorer", [folderPath])
          : new (Command as any)("explorer", [folderPath]);
        await cmd.execute();
        return { success: true };
      } catch (shellErr: any) {
        return { success: false, error: shellErr?.message || String(shellErr) };
      }
    }
    return { success: false, error: msg };
  }
}

/** Reveal a specific PDF file in the OS file manager (Windows: selects the file). */
export async function revealPdfFile(savedPath: string): Promise<{ success: boolean; error?: string }> {
  if (!isTauri()) return { success: false, error: "זמין רק באפליקציה" };
  const filePath = (savedPath ?? "").trim();
  if (!filePath) return { success: false, error: "נתיב קובץ לא תקין" };

  try {
    const opener = await import("@tauri-apps/plugin-opener");
    await opener.revealItemInDir(filePath);
    return { success: true };
  } catch (revealErr: any) {
    console.warn("⚠ revealItemInDir failed, trying explorer:", revealErr?.message || revealErr);
  }

  try {
    // Best UX on Windows: open Explorer with the file selected
    const shell = await import("@tauri-apps/plugin-shell");
    const { Command } = shell;

    const cmd =
      typeof Command.create === "function"
        ? Command.create("explorer", ["/select,", filePath])
        : new (Command as any)("explorer", ["/select,", filePath]);
    await cmd.execute();
    return { success: true };
  } catch (e: any) {
    // Fallback: open the containing folder
    try {
      const pathApi = await import("@tauri-apps/api/path");
      const opener = await import("@tauri-apps/plugin-opener");
      const folder = await pathApi.dirname(filePath);
      await opener.openPath(folder);
      return { success: true };
    } catch (fallbackErr: any) {
      return { success: false, error: fallbackErr?.message || e?.message || String(fallbackErr ?? e) };
    }
  }
}

// ---- internal: table drawing (columns are RTL, with profile + wrapped text) ----

function drawItemsTable(
  doc: any,
  items: PdfLineItem[],
  freeFormAdditions: PdfFreeFormAddition[],
  startY: number,
  marginX: number,
  pageWidth: number,
  pageHeight: number,
  marginTop: number,
  marginBottom: number,
  dimensionUnit: "cm" | "mm" = "cm",
  fontName: string = PDF_FONT_NAME
): number {
  const right = pageWidth - marginX;
  const left = marginX;

  // Columns from RIGHT to LEFT:
  // מס׳ | פרופיל | מידות | מיקום | פרטים | מחיר ליח׳ | כמות | סה״כ
  const colWidths = {
    num: 25,
    profile: 78,
    dims: 78,
    location: 58,
    details: 111,
    unitPrice: 65,
    qty: 30,
    total: 70,
  };

  const colX = {
    num: right,
    profile: right - colWidths.num,
    dims: right - colWidths.num - colWidths.profile,
    location:
      right - colWidths.num - colWidths.profile - colWidths.dims,
    details:
      right -
      colWidths.num -
      colWidths.profile -
      colWidths.dims -
      colWidths.location,
    unitPrice:
      right -
      colWidths.num -
      colWidths.profile -
      colWidths.dims -
      colWidths.location -
      colWidths.details,
    qty:
      right -
      colWidths.num -
      colWidths.profile -
      colWidths.dims -
      colWidths.location -
      colWidths.details -
      colWidths.unitPrice,
    total:
      right -
      colWidths.num -
      colWidths.profile -
      colWidths.dims -
      colWidths.location -
      colWidths.details -
      colWidths.unitPrice -
      colWidths.qty,
  };

  const headerHeight = 36;
  const rowLineHeight = 14;
  let y = startY;

  const drawHeader = () => {
    if (y + headerHeight > pageHeight - marginBottom) {
      doc.addPage();
      y = marginTop;
    }

    doc.setFillColor(236, 248, 255);
    doc.roundedRect(left, y, right - left, headerHeight, 6, 6, "F");
    doc.setDrawColor(210);
    doc.setLineWidth(0.3);
    doc.roundedRect(left, y, right - left, headerHeight, 6, 6);

    const centerY = y + headerHeight / 2 + 4;
    const dimsCenterX = colX.dims - colWidths.dims / 2;

    doc.setFont(fontName, "bold");
    doc.setFontSize(13);
    drawTextSmart(doc, "מס׳", colX.num - colWidths.num / 2, centerY, {
      align: "center",
    });
    drawTextSmart(doc, "פרופיל", colX.profile - colWidths.profile / 2, centerY, {
      align: "center",
    });
    // מידות: title + order hint (width × height)
    doc.setFontSize(11);
    drawTextSmart(
      doc,
      dimensionUnit === "mm" ? "מידות (מ״מ)" : "מידות (ס״מ)",
      dimsCenterX,
      y + 14,
      { align: "center" }
    );
    doc.setFontSize(8);
    // Keep LTR order so רוחב sits with the left number and גובה with the right (matches WxH values)
    drawTextSmart(doc, "רוחב × גובה", dimsCenterX, y + 26, {
      align: "center",
      forceRtl: false,
    });
    doc.setFontSize(13);
    drawTextSmart(doc, "מיקום", colX.location - colWidths.location / 2, centerY, {
      align: "center",
    });
    drawTextSmart(doc, "פרטים", colX.details - colWidths.details / 2, centerY, {
      align: "center",
    });
    drawTextSmart(
      doc,
      "מחיר ליח׳",
      colX.unitPrice - colWidths.unitPrice / 2,
      centerY,
      { align: "center" }
    );
    drawTextSmart(doc, "כמות", colX.qty - colWidths.qty / 2, centerY, {
      align: "center",
    });
    drawTextSmart(doc, "סה״כ", colX.total - colWidths.total / 2, centerY, {
      align: "center",
    });
    doc.setFont(fontName, "bold");
    doc.setFontSize(12);

    y += headerHeight;
  };

  const drawRowBorders = (rowHeight: number, startYRow: number) => {
    doc.setDrawColor(230);
    doc.setLineWidth(0.3);
    doc.rect(left, startYRow, right - left, rowHeight);

    const xs = [
      colX.num - colWidths.num,
      colX.profile - colWidths.profile,
      colX.dims - colWidths.dims,
      colX.location - colWidths.location,
      colX.details - colWidths.details,
      colX.unitPrice - colWidths.unitPrice,
      colX.qty - colWidths.qty,
    ];
    xs.forEach((x) => {
      doc.line(x, startYRow, x, startYRow + rowHeight);
    });
  };

  const allItemsCount = items.length + freeFormAdditions.length;
  if (allItemsCount === 0) return y;

  drawHeader();

  items.forEach((it, idx) => {
    const w = parseLooseNumber(it.widthCm);
    const h = parseLooseNumber(it.heightCm);
    const dims =
      dimensionUnit === "mm"
        ? `${Math.round(w * 10)}×${Math.round(h * 10)}`
        : `${Math.round(w)}×${Math.round(h)}`;

    const addonsText = it.addons
      .filter((a) => a.checked)
      .map((a) => `${a.name} (${formatMoneyPdf(parseLooseNumber(a.price))})`)
      .join(" • ");

    const detailsFull = [it.details, addonsText].filter(Boolean).join(" — ");

    const qty = Math.max(0, parseLooseNumber(it.qty));
    const area = (w * h) / 10000;
    const addonsSum = it.addons.reduce(
      (s, a) => s + (a.checked ? parseLooseNumber(a.price) : 0),
      0
    );
    const manual = (it.manualUnitPrice ?? "").trim();
    const perItemPrice = manual
      ? parseLooseNumber(manual) + addonsSum
      : area * parseLooseNumber(it.unitPrice) + addonsSum;
    const lineTotal = perItemPrice * qty;

    const numStr = String(idx + 1);
    const locStr = it.location || "";
    const profileStr = it.profileName || "";
    const unitPriceStr = formatNumberPdf(perItemPrice); // No ₪ symbol
    const qtyStr = moneyNumberFmt.format(qty);
    const totalStr = formatNumberPdf(lineTotal); // No ₪ symbol

    // Wrap long text inside each column so cells never spill into neighbors
    const profileMaxWidth = colWidths.profile - 8;
    const profileLines = profileStr
      ? doc.splitTextToSize(profileStr, profileMaxWidth)
      : [];

    const locationMaxWidth = colWidths.location - 8;
    const locationLines = locStr
      ? doc.splitTextToSize(locStr, locationMaxWidth)
      : [];

    const detailsMaxWidth = colWidths.details - 8;
    const detailsLines = detailsFull
      ? doc.splitTextToSize(detailsFull, detailsMaxWidth)
      : [];

    // Wrap unit price and total text to prevent overflow
    const unitPriceMaxWidth = colWidths.unitPrice - 8;
    const unitPriceLines = unitPriceStr
      ? doc.splitTextToSize(unitPriceStr, unitPriceMaxWidth)
      : [];

    const qtyMaxWidth = colWidths.qty - 8;
    const qtyLines = qtyStr ? doc.splitTextToSize(qtyStr, qtyMaxWidth) : [];

    const totalMaxWidth = colWidths.total - 8;
    const totalLines = totalStr
      ? doc.splitTextToSize(totalStr, totalMaxWidth)
      : [];

    const linesCount = Math.max(
      1,
      profileLines.length,
      locationLines.length,
      detailsLines.length,
      unitPriceLines.length,
      qtyLines.length,
      totalLines.length
    );
    const rowHeight = linesCount * rowLineHeight + 6;

    if (y + rowHeight > pageHeight - marginBottom) {
      doc.addPage();
      y = marginTop;
      drawHeader();
    }

    const rowTop = y;
    let baseline = y + rowLineHeight + 2;

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(left, rowTop, right - left, rowHeight, "F");
    }

    drawRowBorders(rowHeight, rowTop);

    doc.setFont(fontName, "bold");
    doc.setFontSize(12);

    const drawColLines = (lines: string[], x: number, opts?: { forceRtl?: boolean }) => {
      let py = baseline;
      lines.forEach((line: string) => {
        drawTextSmart(doc, line, x, py, { align: "right", ...opts });
        py += rowLineHeight;
      });
    };

    // מס'
    drawTextSmart(doc, numStr, colX.num - 4, baseline, { align: "right" });

    // פרופיל (wrapped)
    drawColLines(profileLines, colX.profile - 4);

    // מידות – keep on one line so WxH is easy to read
    if (dims) {
      drawTextSmart(doc, dims, colX.dims - 4, baseline, { align: "right" });
    }

    // מיקום (wrapped)
    drawColLines(locationLines, colX.location - 4);

    // פרטים (wrapped)
    drawColLines(detailsLines, colX.details - 4);

    // מחיר ליח׳ – wrapped text
    drawColLines(unitPriceLines, colX.unitPrice - 4, { forceRtl: false });

    // כמות (wrapped)
    drawColLines(qtyLines, colX.qty - 4, { forceRtl: false });

    // סה"כ – wrapped text
    drawColLines(totalLines, colX.total - 4, { forceRtl: false });

    y += rowHeight;
  });

  // Add free-form additions as rows
  freeFormAdditions.forEach((add, addIdx) => {
    const price = parseLooseNumber(add.price);
    const qty = Math.max(0, parseLooseNumber(add.qty));
    const total = price * qty;

    // Calculate wrapped lines for name, unit price and total
    const freeFormUnitPriceStr = formatNumberPdf(price);
    const unitPriceMaxWidth = colWidths.unitPrice - 8;
    const freeFormUnitPriceLines = freeFormUnitPriceStr
      ? doc.splitTextToSize(freeFormUnitPriceStr, unitPriceMaxWidth)
      : [];

    const freeFormQtyStr = moneyNumberFmt.format(qty);
    const qtyMaxWidth = colWidths.qty - 8;
    const freeFormQtyLines = freeFormQtyStr
      ? doc.splitTextToSize(freeFormQtyStr, qtyMaxWidth)
      : [];

    const freeFormTotalStr = formatNumberPdf(total);
    const totalMaxWidth = colWidths.total - 8;
    const freeFormTotalLines = freeFormTotalStr
      ? doc.splitTextToSize(freeFormTotalStr, totalMaxWidth)
      : [];

    const freeFormProfileLines = doc.splitTextToSize(ADDITION_PROFILE_LABEL, colWidths.profile - 8);
    const freeFormDetailsMaxWidth = colWidths.details - 8;
    const freeFormDetailsLines = add.name
      ? doc.splitTextToSize(add.name, freeFormDetailsMaxWidth)
      : [];

    // Calculate row height based on wrapped text
    const freeFormLinesCount = Math.max(
      1,
      freeFormProfileLines.length,
      freeFormDetailsLines.length,
      freeFormUnitPriceLines.length,
      freeFormQtyLines.length,
      freeFormTotalLines.length
    );
    const rowHeight = freeFormLinesCount * rowLineHeight + 6;
    if (y + rowHeight > pageHeight - marginBottom) {
      doc.addPage();
      y = marginTop;
      drawHeader();
    }

    const rowTop = y;
    const baseline = y + rowLineHeight + 2;

    if ((items.length + addIdx) % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(left, rowTop, right - left, rowHeight, "F");
    }

    drawRowBorders(rowHeight, rowTop);
    doc.setFont(fontName, "bold");

    const drawColLines = (lines: string[], x: number, opts?: { forceRtl?: boolean }) => {
      let py = baseline;
      lines.forEach((line: string) => {
        drawTextSmart(doc, line, x, py, { align: "right", ...opts });
        py += rowLineHeight;
      });
    };

    // מס'
    const numStr = String(items.length + addIdx + 1);
    drawTextSmart(doc, numStr, colX.num - 4, baseline, { align: "right" });

    drawColLines(freeFormProfileLines, colX.profile - 4);

    // מידות - empty for free-form
    // מיקום - empty for free-form

    // פרטים - show the name (wrapped)
    drawColLines(freeFormDetailsLines, colX.details - 4);

    // מחיר ליח׳ – wrapped text, no ₪ symbol
    drawColLines(freeFormUnitPriceLines, colX.unitPrice - 4, { forceRtl: false });

    // כמות
    drawColLines(freeFormQtyLines, colX.qty - 4, { forceRtl: false });

    // סה"כ – wrapped text, no ₪ symbol
    drawColLines(freeFormTotalLines, colX.total - 4, { forceRtl: false });

    y += rowHeight;
  });

  return y;
}
