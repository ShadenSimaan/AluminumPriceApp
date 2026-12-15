import { canonicalCurrency, roundMoney } from "../../quote/pricing";
import type { RfqItem, RfqItemSupplierPrice, SupplierQuotationInfo, SupplierRequest } from "../types";
import { ImportFileError, parseImportBytes } from "./importer";
import type { Sheet } from "./xlsx";

export type QuotationLine = {
  reference: string;
  productType: string;
  profileSeries: string;
  widthMm: number | null;
  heightMm: number | null;
  quantity: number | null;
  unitPriceOriginal: number;
  screenPriceOriginal: number;
  lineTotalOriginal: number;
  remarks: string;
  currency: string;
};

export type QuotationSummary = {
  quotationNumber: string;
  quotationDate: string;
  customer: string;
  project: string;
  currency: string;
  validityDays: number | null;
  productSubtotalOriginal: number | null;
  packagingOriginal: number | null;
  inlandTransportOriginal: number | null;
  grandTotalOriginal: number | null;
};

export type ParsedSupplierQuotation = {
  lines: QuotationLine[];
  summary: QuotationSummary;
  currency: string;
  itemsSheetName: string;
};

export type QuotationMatchResult = {
  request: SupplierRequest;
  matched: string[];
  unmatchedFile: string[];
  unmatchedRequest: string[];
};

const num = (v: string | undefined): number | null => {
  if (v == null || !String(v).trim()) return null;
  const cleaned = String(v).replace(/[^\d.,-]/g, "").replace(",", ".");
  const n = Number(cleaned);
  return isFinite(n) ? n : null;
};

const cell = (row: string[], idx: number | undefined): string => (idx == null ? "" : String(row[idx] ?? "").trim());

function headerMap(headers: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headers.forEach((h, i) => {
    const key = h.trim().toLowerCase().replace(/\s+/g, "_");
    if (key && !map.has(key)) map.set(key, i);
  });
  return map;
}

function pick(map: Map<string, number>, ...aliases: string[]): number | undefined {
  for (const a of aliases) {
    const i = map.get(a.toLowerCase());
    if (i != null) return i;
  }
  return undefined;
}

function findItemsSheet(sheets: Sheet[]): Sheet {
  const byName = sheets.find((s) => /^items$/i.test(s.name.trim()));
  if (byName) return byName;
  const withRef = sheets.find((s) => {
    const hdr = s.rows.find((r) => r.some((c) => c.trim())) ?? [];
    const map = headerMap(hdr);
    return pick(map, "item_reference", "reference") != null;
  });
  if (withRef) return withRef;
  throw new ImportFileError("noRows", "no Items sheet with item_reference");
}

function findSummarySheet(sheets: Sheet[]): Sheet | undefined {
  return sheets.find((s) => /^quotation$/i.test(s.name.trim()));
}

function parseSummarySheet(sheet: Sheet | undefined, fallbackCurrency: string): QuotationSummary {
  const empty: QuotationSummary = {
    quotationNumber: "",
    quotationDate: "",
    customer: "",
    project: "",
    currency: fallbackCurrency,
    validityDays: null,
    productSubtotalOriginal: null,
    packagingOriginal: null,
    inlandTransportOriginal: null,
    grandTotalOriginal: null,
  };
  if (!sheet) return empty;
  const values = new Map<string, string>();
  for (const row of sheet.rows) {
    const key = String(row[0] ?? "")
      .trim()
      .toLowerCase();
    if (!key || key === "field") continue;
    values.set(key, String(row[1] ?? "").trim());
  }
  const currency = canonicalCurrency(values.get("currency") || fallbackCurrency) || fallbackCurrency;
  return {
    quotationNumber: values.get("quotation_number") ?? "",
    quotationDate: values.get("quotation_date") ?? "",
    customer: values.get("customer") ?? "",
    project: values.get("project") ?? "",
    currency,
    validityDays: num(values.get("validity_days")),
    productSubtotalOriginal: num(values.get("quoted_product_subtotal_usd") ?? values.get("product_subtotal")),
    packagingOriginal: num(values.get("packaging_usd") ?? values.get("packaging")),
    inlandTransportOriginal: num(values.get("inland_transport_usd") ?? values.get("inland_transport")),
    grandTotalOriginal: num(values.get("quoted_grand_total_usd") ?? values.get("grand_total")),
  };
}

function parseLines(sheet: Sheet): QuotationLine[] {
  const headerIdx = sheet.rows.findIndex((r) => r.some((c) => c.trim()));
  if (headerIdx < 0) return [];
  const map = headerMap(sheet.rows[headerIdx]);
  const refCol = pick(map, "item_reference", "reference", "ref");
  if (refCol == null) throw new ImportFileError("readFailed", "missing item_reference column");
  const unitCol = pick(map, "quoted_unit_price_usd", "unit_price_usd", "unit_price", "quoted_unit_price");
  const screenCol = pick(map, "screen_price_usd", "screen_price");
  const totalCol = pick(map, "line_total_usd", "line_total");
  const currencyCol = pick(map, "currency");
  const productCol = pick(map, "product_type");
  const profileCol = pick(map, "profile_series");
  const widthCol = pick(map, "width_mm", "width");
  const heightCol = pick(map, "height_mm", "height");
  const qtyCol = pick(map, "quantity", "qty");
  const remarksCol = pick(map, "remarks", "notes");

  const lines: QuotationLine[] = [];
  for (let i = headerIdx + 1; i < sheet.rows.length; i++) {
    const row = sheet.rows[i];
    const reference = cell(row, refCol);
    if (!reference) continue;
    const currency = canonicalCurrency(cell(row, currencyCol) || "USD") || "USD";
    const unitPriceOriginal = num(cell(row, unitCol)) ?? 0;
    const screenPriceOriginal = num(cell(row, screenCol)) ?? 0;
    let lineTotalOriginal = num(cell(row, totalCol));
    if (lineTotalOriginal == null) lineTotalOriginal = unitPriceOriginal + screenPriceOriginal;
    lines.push({
      reference,
      productType: cell(row, productCol),
      profileSeries: cell(row, profileCol),
      widthMm: num(cell(row, widthCol)),
      heightMm: num(cell(row, heightCol)),
      quantity: num(cell(row, qtyCol)),
      unitPriceOriginal,
      screenPriceOriginal,
      lineTotalOriginal,
      remarks: cell(row, remarksCol),
      currency,
    });
  }
  return lines;
}

/** Header the supplier-price importer reads. Width and height are millimeters. */
export const SUPPLIER_QUOTATION_CSV_HEADER =
  "item_reference,product_type,profile_series,width_mm,height_mm,quantity,quoted_unit_price_usd,screen_price_usd,line_total_usd,currency,remarks";

export type SupplierQuotationPromptItem = {
  reference: string;
  productType: string;
  widthMm: number | null;
  heightMm: number | null;
  quantity: number;
};

function quotationFileName(projectName: string): string {
  const name = projectName.replace(/[\\/:*?"<>|]/g, "").trim();
  return name ? `${name}.csv` : "";
}

function sizeCell(mm: number | null): string {
  return mm != null && isFinite(mm) ? String(mm) : "";
}

/**
 * Instructions to paste into ChatGPT, followed by the supplier quotation.
 * The CSV it returns is what "import supplier quotation prices" reads.
 */
export function supplierQuotationChatPrompt(
  lang: "en" | "he",
  projectName: string,
  items: SupplierQuotationPromptItem[]
): string {
  const fileName = quotationFileName(projectName);
  const windows = items
    .filter((item) => item.reference.trim())
    .map((item) => `${item.reference} | ${item.productType} | ${sizeCell(item.widthMm)} x ${sizeCell(item.heightMm)} mm | qty ${item.quantity > 0 ? item.quantity : 1}`)
    .join("\n");
  const windowBlock = windows || (lang === "he" ? "(אין חלונות בבקשה)" : "(no windows on this request)");

  if (lang === "he") {
    const fileRule = fileName
      ? `צור עכשיו קובץ CSV להורדה בשם "${fileName}" וצרף אותו כקובץ. אל תקרא לקובץ windows.csv.`
      : "צור עכשיו קובץ CSV להורדה וצרף אותו כקובץ. שם הקובץ הוא שם הלקוח כפי שהוא מופיע בהצעה. אל תקרא לקובץ windows.csv. אם אין שם לקוח, שאל לפני יצירת הקובץ.";
    return [
      `${fileRule} אל תדביק טבלה במקום הקובץ. הקובץ צריך להיפתח ב-Excel.`,
      "השורה הראשונה היא הכותרת, בדיוק כך:",
      SUPPLIER_QUOTATION_CSV_HEADER,
      "",
      "כללים:",
      "- שורה אחת לכל חלון או דלת שיש לו מחיר.",
      "- item_reference מועתק בדיוק מרשימת הבקשה למטה. אל תמציא מזהה ואל תשנה אותו.",
      "- quoted_unit_price_usd הוא מחיר יחידה אחת, בלי רשת.",
      "- screen_price_usd הוא מחיר הרשת ליחידה אחת. כתוב 0 אם אין חיוב רשת.",
      "- quantity היא הכמות שבהצעת הספק.",
      "- line_total_usd שווה (quoted_unit_price_usd + screen_price_usd) * quantity.",
      "- currency הוא USD או ILS, אותו ערך בכל השורות. אל תמיר מטבע. השאר את שמות העמודות גם כשהמטבע הוא ILS.",
      "- מספרים עם נקודה עשרונית. בלי סימן מטבע ובלי מפריד אלפים.",
      "- אם בתא טקסט יש פסיק, עטוף את התא במרכאות.",
      "- width_mm ו-height_mm הם מידות הספק במילימטרים. אם ההצעה בסנטימטרים, הכפל ב-10.",
      "- profile_series הוא קוד הפרופיל של הספק, או ריק.",
      "- remarks הערה קצרה מההצעה, או ריק.",
      "- השמט חלון בלי מחיר. אל תכתוב 0 כניחוש.",
      "- אל תשנה מספר של הספק כדי שיתאים לבקשה. כתוב את המספרים של הספק בקובץ, ואת אי-ההתאמה בדוח הבדיקה.",
      "",
      "אחרי הקובץ, דוח בדיקה. אם הכול תואם כתוב: אין אי-התאמות. אחרת רק את הבעיות:",
      "מזהים",
      "- בהצעה אבל לא בבקשה.",
      "- בבקשה אבל בלי מחיר.",
      "- אותו מזהה פעמיים.",
      "רוחב וגובה",
      "- סמן שורה כשהרוחב או הגובה שונים ביותר מ-10 מ״מ. כתוב: מזהה, מידת הבקשה, מידת הספק, וההפרש.",
      "- אם הרוחב והגובה נראים הפוכים, כתוב שהוחלפו.",
      "- אם מספר נראה כמו סנטימטרים שנכתבו כמילימטרים, או להפך, כתוב זאת.",
      "- סמן מידה חסרה, אפס, שלילית, או לא סבירה (מתחת ל-200 מ״מ או מעל 10000 מ״מ).",
      "כמות וכסף",
      "- סמן כמות שונה מהכמות בבקשה. המחיר ליחידה הוא quoted_unit_price_usd + screen_price_usd, והמערכת מכפילה בכמות שכבר רשומה בבקשה.",
      "- סמן סה״כ מודפס שאינו (מחיר יחידה + רשת) × כמות. בקובץ ייכתב הסכום המחושב.",
      "- סמן מחיר שלילי, או מחיר שנראה כמחיר למטר מרובע ולא לחלון.",
      "אחר",
      "- אריזה, הובלה פנימית, מספר הצעה ותאריך הצעה, כל אחד בשורה נפרדת. אל תכניס אותם לשורות החלונות.",
      "",
      "החלונות בבקשה זו:",
      windowBlock,
      "",
      "הצעת הספק:",
    ].join("\n");
  }

  const fileRule = fileName
    ? `Create a CSV file for download named "${fileName}" and attach it. Do not name it windows.csv.`
    : "Create a CSV file for download and attach it. Name the file after the customer written in the quotation. Do not name it windows.csv. If no customer name appears, ask before creating the file.";
  return [
    `${fileRule} Do not paste a table instead of the file. The file must open in Excel.`,
    "The first row must be exactly:",
    SUPPLIER_QUOTATION_CSV_HEADER,
    "",
    "Rules:",
    "- One row per window or door that has a price.",
    "- item_reference is copied exactly from the request list below. Do not invent or change a reference.",
    "- quoted_unit_price_usd is the price of ONE unit, excluding the insect screen.",
    "- screen_price_usd is the insect-screen price of ONE unit. Use 0 when there is no screen charge.",
    "- quantity is the quantity on the supplier quote.",
    "- line_total_usd equals (quoted_unit_price_usd + screen_price_usd) * quantity.",
    "- currency is USD or ILS, the same value on every row. Do not convert currencies. Keep these column names even when currency is ILS.",
    "- Numbers use a dot as the decimal point. No currency symbols and no thousands separators.",
    "- If a text field contains a comma, wrap that field in double quotes.",
    "- width_mm and height_mm are the supplier dimensions in millimeters. If the quote uses centimeters, multiply by 10.",
    "- profile_series is the supplier profile code, or empty.",
    "- remarks is a short note from the quote, or empty.",
    "- Omit a window that has no price. Do not write 0 as a guessed price.",
    "- Do not change a supplier number so that it matches the request. Put the supplier numbers in the CSV and describe every disagreement in the check report.",
    "",
    "After the CSV, write a check report. If everything matches, write: No mismatches. Otherwise list only the problems:",
    "References",
    "- In the quote but not in the request.",
    "- In the request but missing a price.",
    "- The same reference twice.",
    "Width and height",
    "- Flag a row when width or height differs by more than 10 mm. Write the reference, the request size, the supplier size, and the difference.",
    "- If width and height look swapped, say so.",
    "- If a number looks like centimeters written as millimeters, or the reverse, say so.",
    "- Flag a size that is missing, zero, negative, or implausible (under 200 mm or over 10000 mm).",
    "Quantity and money",
    "- Flag a quantity that differs from the request. One unit is quoted_unit_price_usd + screen_price_usd, and the app multiplies by the quantity already on the request.",
    "- Flag a printed total that is not (unit price + screen) × quantity. The CSV must contain the calculated line_total_usd.",
    "- Flag a negative price, or a price that looks like a rate per square meter rather than a price per window.",
    "Other",
    "- Packaging, inland transport, quotation number, and quotation date, each on its own line. Do not put these amounts in the window rows.",
    "",
    "Windows on this request:",
    windowBlock,
    "",
    "Supplier quotation:",
  ].join("\n");
}

/** Parse a supplier quotation CSV/XLSX (Items + optional Quotation summary). */
export function parseSupplierQuotationFile(fileName: string, bytes: Uint8Array): ParsedSupplierQuotation {
  const file = parseImportBytes(fileName, bytes);
  const itemsSheet = findItemsSheet(file.sheets);
  const lines = parseLines(itemsSheet);
  if (!lines.length) throw new ImportFileError("noRows", "no quotation lines");
  const currency = canonicalCurrency(lines[0]?.currency || "USD") || "USD";
  const summary = parseSummarySheet(findSummarySheet(file.sheets), currency);
  if (!summary.currency) summary.currency = currency;
  return { lines, summary, currency: summary.currency || currency, itemsSheetName: itemsSheet.name };
}

export function normalizeReferenceKey(ref: string): string {
  return ref.trim().toUpperCase().replace(/\s+/g, "");
}

function toIls(amount: number, rate: number): number {
  return roundMoney(amount * rate);
}

function priceFromLine(line: QuotationLine, rate: number): RfqItemSupplierPrice {
  return {
    currency: line.currency || "USD",
    unitPriceOriginal: line.unitPriceOriginal,
    screenPriceOriginal: line.screenPriceOriginal,
    lineTotalOriginal: line.lineTotalOriginal,
    unitPriceIls: toIls(line.unitPriceOriginal, rate),
    screenPriceIls: toIls(line.screenPriceOriginal, rate),
    lineTotalIls: toIls(line.lineTotalOriginal, rate),
    profileSeries: line.profileSeries || undefined,
    remarks: line.remarks || undefined,
    quoted: {
      reference: line.reference,
      productType: line.productType || undefined,
      profileSeries: line.profileSeries || undefined,
      widthMm: line.widthMm,
      heightMm: line.heightMm,
      quantity: line.quantity,
      unitPrice: line.unitPriceOriginal,
      screenPrice: line.screenPriceOriginal,
      lineTotal: line.lineTotalOriginal,
      currency: line.currency || "USD",
      remarks: line.remarks || undefined,
    },
  };
}

function buildQuotationInfo(
  summary: QuotationSummary,
  currency: string,
  rate: number,
  sourceFileName: string,
  now: number
): SupplierQuotationInfo {
  const convert = (v: number | null) => (v == null ? null : toIls(v, rate));
  return {
    quotationNumber: summary.quotationNumber,
    quotationDate: summary.quotationDate,
    currency,
    exchangeRateToIls: rate,
    productSubtotalOriginal: summary.productSubtotalOriginal,
    packagingOriginal: summary.packagingOriginal,
    inlandTransportOriginal: summary.inlandTransportOriginal,
    grandTotalOriginal: summary.grandTotalOriginal,
    productSubtotalIls: convert(summary.productSubtotalOriginal),
    packagingIls: convert(summary.packagingOriginal),
    inlandTransportIls: convert(summary.inlandTransportOriginal),
    grandTotalIls: convert(summary.grandTotalOriginal),
    importedAt: now,
    sourceFileName,
  };
}

/**
 * Match quotation lines onto request items by reference (W-01…).
 * Converts original currency amounts to ILS with the given rate and marks the request done when every item matches.
 */
export function applyQuotationToRequest(
  req: SupplierRequest,
  parsed: ParsedSupplierQuotation,
  opts: { exchangeRateToIls: number; sourceFileName: string; markDoneIfComplete?: boolean; now?: number }
): QuotationMatchResult {
  const rate = opts.exchangeRateToIls;
  if (!(rate > 0)) throw new Error("exchange rate must be positive");
  const now = opts.now ?? Date.now();
  const byRef = new Map<string, QuotationLine>();
  for (const line of parsed.lines) {
    const key = normalizeReferenceKey(line.reference);
    if (!byRef.has(key)) byRef.set(key, line);
  }

  const matched: string[] = [];
  const used = new Set<string>();
  const items: RfqItem[] = req.items.map((item) => {
    const key = normalizeReferenceKey(item.reference);
    const line = byRef.get(key);
    if (!line) return item;
    matched.push(item.reference);
    used.add(key);
    return { ...item, supplierPrice: priceFromLine(line, rate) };
  });

  const unmatchedFile = parsed.lines.filter((l) => !used.has(normalizeReferenceKey(l.reference))).map((l) => l.reference);
  const unmatchedRequest = items.filter((it) => !it.supplierPrice).map((it) => it.reference);
  // Mark done when at least one price was applied (quotation received). Full match is preferred but partial still counts as received.
  const markDone = opts.markDoneIfComplete === false ? matched.length > 0 && unmatchedRequest.length === 0 : matched.length > 0;

  const request: SupplierRequest = {
    ...req,
    items,
    supplierQuotation: buildQuotationInfo(parsed.summary, parsed.currency, rate, opts.sourceFileName, now),
    quotationStatus: markDone ? "done" : req.quotationStatus,
  };

  return { request, matched, unmatchedFile, unmatchedRequest };
}

export type ManualQuotationLine = {
  itemId: string;
  /** Line total in the chosen currency. `null` clears the price for that window. */
  lineTotal: number | null;
};

export type ManualQuotationInput = {
  currency: string;
  /** Ignored when currency is ILS (rate is 1). */
  exchangeRateToIls: number;
  quotationNumber: string;
  quotationDate: string;
  packaging: number | null;
  transport: number | null;
  lines: ManualQuotationLine[];
  now?: number;
};

/**
 * Write supplier prices typed per window. Each line total is for that window's quantity.
 * A null line clears that window. With no prices and no extras, the quotation is removed.
 */
export function applyManualQuotation(
  req: SupplierRequest,
  input: ManualQuotationInput
): { request: SupplierRequest; priced: number } {
  const currency = (input.currency || "ILS").trim().toUpperCase() || "ILS";
  const rate = currency === "ILS" ? 1 : input.exchangeRateToIls;
  if (!(rate > 0)) throw new Error("exchange rate must be positive");

  const byId = new Map(input.lines.map((line) => [line.itemId, line.lineTotal]));
  let priced = 0;
  const items: RfqItem[] = req.items.map((item) => {
    if (!byId.has(item.id)) return item;
    const lineTotal = byId.get(item.id);
    if (lineTotal == null || !isFinite(lineTotal) || lineTotal < 0) {
      const rest: RfqItem = { ...item };
      delete rest.supplierPrice;
      return rest;
    }
    priced += 1;
    const qty = item.quantity > 0 ? item.quantity : 1;
    const line = roundMoney(lineTotal);
    const unit = roundMoney(line / qty);
    const supplierPrice: RfqItemSupplierPrice = {
      currency,
      unitPriceOriginal: unit,
      screenPriceOriginal: 0,
      lineTotalOriginal: line,
      unitPriceIls: toIls(unit, rate),
      screenPriceIls: 0,
      lineTotalIls: toIls(line, rate),
    };
    return { ...item, supplierPrice };
  });

  const packaging = input.packaging != null && isFinite(input.packaging) && input.packaging >= 0 ? roundMoney(input.packaging) : null;
  const transport = input.transport != null && isFinite(input.transport) && input.transport >= 0 ? roundMoney(input.transport) : null;
  const hasExtras = packaging != null || transport != null;
  if (priced === 0 && !hasExtras) {
    return { request: { ...req, items, supplierQuotation: undefined, quotationStatus: "pending" }, priced: 0 };
  }

  const productSubtotalOriginal = roundMoney(items.reduce((sum, item) => sum + (item.supplierPrice?.lineTotalOriginal ?? 0), 0));
  const grandOriginal = roundMoney(productSubtotalOriginal + (packaging ?? 0) + (transport ?? 0));
  const now = input.now ?? Date.now();
  const supplierQuotation: SupplierQuotationInfo = {
    quotationNumber: input.quotationNumber.trim(),
    quotationDate: input.quotationDate.trim(),
    currency,
    exchangeRateToIls: rate,
    productSubtotalOriginal,
    packagingOriginal: packaging,
    inlandTransportOriginal: transport,
    grandTotalOriginal: grandOriginal,
    productSubtotalIls: toIls(productSubtotalOriginal, rate),
    packagingIls: packaging == null ? null : toIls(packaging, rate),
    inlandTransportIls: transport == null ? null : toIls(transport, rate),
    grandTotalIls: toIls(grandOriginal, rate),
    importedAt: now,
    sourceFileName: "",
  };

  return {
    request: { ...req, items, supplierQuotation, quotationStatus: "done" },
    priced,
  };
}

export function requestHasSupplierPrices(req: Pick<SupplierRequest, "items" | "supplierQuotation" | "quotationStatus">): boolean {
  return req.quotationStatus === "done" || !!req.supplierQuotation || req.items.some((it) => it.supplierPrice != null);
}

/** Line totals are already for the quoted row (quantity included by the supplier). */
export function sumSupplierCostsIls(req: Pick<SupplierRequest, "items" | "supplierQuotation">): {
  itemsIls: number;
  packagingIls: number;
  transportIls: number;
  grandIls: number;
} {
  const itemsIls = roundMoney(req.items.reduce((s, it) => s + (it.supplierPrice?.lineTotalIls ?? 0), 0));
  const packagingIls = req.supplierQuotation?.packagingIls ?? 0;
  const transportIls = req.supplierQuotation?.inlandTransportIls ?? 0;
  const fromMeta = req.supplierQuotation?.grandTotalIls;
  return {
    itemsIls,
    packagingIls,
    transportIls,
    grandIls: fromMeta != null ? fromMeta : roundMoney(itemsIls + packagingIls + transportIls),
  };
}
