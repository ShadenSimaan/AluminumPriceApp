// Import pre-frames from a file (Excel .xlsx / CSV) or from pasted text (rows copied from Excel, or the CSV an
// outside AI returned). Columns are found by their headers, in Hebrew or English, in any order; sizes may be in cm
// or mm (guessed from the numbers, and the user can switch). Rows without a window size are listed, not imported.
// PREFRAME_AI_PROMPT is the text the user copies to an outside AI so it rearranges any file into this layout.
import { decodeText, parseCsv } from "../rfq/import/csv";
import { readXlsx } from "../rfq/import/xlsx";
import { normKey } from "../rfq/import/schema";
import { parseLooseNumber } from "../quote/pricing";
import { newPreframeRow, type PreframeRow } from "./preframeOrder";

export const MAX_PREFRAME_FILE_MB = 10;
export const MAX_PREFRAME_ROWS = 2000;

export type PreframeField = "reference" | "location" | "shutterWidth" | "shutterHeight" | "width" | "height" | "wall" | "qty" | "sides" | "note";

/** The headers of the template, in this order (also what the AI prompt asks for). */
export const PREFRAME_TEMPLATE_HEADERS: Record<PreframeField, string> = {
  reference: "פריט",
  location: "מיקום",
  shutterWidth: "תריס רוחב",
  shutterHeight: "תריס גובה",
  width: "חלון רוחב",
  height: "חלון גובה",
  wall: "עובי קיר",
  qty: "כמות",
  sides: "צדדים",
  note: "הערות",
};
export const PREFRAME_FIELDS = Object.keys(PREFRAME_TEMPLATE_HEADERS) as PreframeField[];

export class PreframeImportError extends Error {}

export type PreframeSheet = { name: string; rows: string[][] };

/** File bytes → sheets of text cells. */
export function readPreframeFile(fileName: string, bytes: Uint8Array): PreframeSheet[] {
  if (bytes.byteLength > MAX_PREFRAME_FILE_MB * 1024 * 1024) throw new PreframeImportError(`הקובץ גדול מדי (מעל ${MAX_PREFRAME_FILE_MB}MB)`);
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv" || ext === "txt" || ext === "tsv") return [{ name: fileName, rows: parseCsv(decodeText(bytes).text) }];
  if (ext === "xlsx") {
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new PreframeImportError("הקובץ אינו קובץ Excel תקין (.xlsx)");
    try {
      return readXlsx(bytes, MAX_PREFRAME_ROWS).map((s) => ({ name: s.name, rows: s.rows }));
    } catch (e) {
      throw new PreframeImportError(`לא ניתן לקרוא את קובץ ה-Excel: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (ext === "xls") throw new PreframeImportError("קבצי ‎.xls‎ ישנים אינם נתמכים — יש לשמור ב-Excel בתור ‎.xlsx‎ או CSV");
  throw new PreframeImportError("סוג קובץ לא נתמך. ניתן לייבא Excel ‏(.xlsx) או CSV");
}

/** Pasted text (tab-separated from Excel, or CSV) → rows. Strips a ``` fence an AI may wrap around it. */
export function readPreframeText(text: string): string[][] {
  const body = text.replace(/^\s*```[a-z]*\s*\n?/i, "").replace(/\n?\s*```\s*$/, "");
  return parseCsv(body);
}

/** Which field a header names; undefined = not a column we use (e.g. "גובה כולל"). */
export function classifyHeader(raw: string): PreframeField | undefined {
  const h = normKey(raw);
  if (!h) return undefined;
  const has = (...xs: string[]) => xs.some((x) => h.includes(x));
  const word = (...xs: string[]) => xs.some((x) => h.split(" ").includes(x));
  if (has("כולל", "total", "מטר רץ", "מחיר", "price")) return undefined;
  if (has("עובי", "קיר", "wall", "depth", "עומק")) return "wall";
  const isW = has("רוחב", "width") || word("w");
  const isH = has("גובה", "height") || word("h");
  if (has("תריס", "ארגז", "shutter", "box")) {
    if (isW) return "shutterWidth";
    if (isH) return "shutterHeight";
  }
  if (isW) return "width";
  if (isH) return "height";
  if (has("כמות", "qty", "quantity", "יחידות") || word("יח")) return "qty";
  if (has("צדד", "sides", "side")) return "sides";
  if (has("מיקום", "חדר", "location", "room")) return "location";
  if (has("הער", "note", "comment")) return "note";
  if (has("פריט", "שם", "מספר", "item", "ref", "name", "סימון", "קוד") || word("מס", "id", "#")) return "reference";
  return undefined;
}

export type PreframeMapping = Partial<Record<PreframeField, number>>;

/** The header row (first of the first 10 that names a window width or height plus one more column) and its columns. */
export function findHeader(rows: string[][]): { headerRow: number; mapping: PreframeMapping } | undefined {
  return findHeaderWith(rows, classifyHeader);
}

/** findHeader for any set of columns (the blind frames' too): the first row naming a window width / height plus one more. */
export function findHeaderWith<F extends string>(rows: string[][], classify: (raw: string) => F | undefined): { headerRow: number; mapping: Partial<Record<F | "width" | "height", number>> } | undefined {
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const mapping: Partial<Record<F | "width" | "height", number>> = {};
    rows[i].forEach((cell, col) => {
      const f = classify(cell ?? "");
      if (f && mapping[f] === undefined) mapping[f] = col;
    });
    if ((mapping.width !== undefined || mapping.height !== undefined) && Object.keys(mapping).length >= 2) return { headerRow: i, mapping };
  }
  return undefined;
}

export type SizeUnit = "cm" | "mm";

/** mm when typical window widths are over 400 (no opening is 4 m wide; 400 mm is common). */
export function guessUnit(rows: string[][], headerRow: number, mapping: { width?: number; height?: number }): SizeUnit {
  const col = mapping.width ?? mapping.height;
  if (col === undefined) return "cm";
  const vals = rows
    .slice(headerRow + 1)
    .map((r) => parseLooseNumber(r[col] ?? ""))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  if (!vals.length) return "cm";
  return vals[Math.floor(vals.length / 2)] > 400 ? "mm" : "cm";
}

export function parseSides(raw: string): 3 | 4 {
  const s = raw.trim();
  if (/^3(\D|$)/.test(s) || /ללא\s*תחתון|בלי\s*תחתון|no\s*bottom|open/i.test(s)) return 3;
  return 4;
}

export type PreframeImportResult = {
  rows: PreframeRow[];
  /** Spreadsheet lines (1-based) left out, and why. */
  skipped: { line: number; reason: string }[];
  mapping: PreframeMapping;
  headerRow: number;
};

/** Rows → pre-frames (sizes converted to cm). Empty lines and total lines are dropped silently. */
export function buildPreframeRows(rows: string[][], unit: SizeUnit, startNumber = 1): PreframeImportResult {
  const header = findHeader(rows);
  if (!header) throw new PreframeImportError("לא נמצאה שורת כותרות עם רוחב / גובה חלון. השתמשו בתבנית או בהנחיה ל-AI כדי לסדר את הקובץ.");
  const { headerRow, mapping } = header;
  const k = unit === "mm" ? 0.1 : 1;
  const cell = (r: string[], f: PreframeField) => (mapping[f] === undefined ? "" : String(r[mapping[f]!] ?? "").trim());
  const size = (r: string[], f: PreframeField) => Math.max(0, Math.round(parseLooseNumber(cell(r, f)) * k * 10) / 10);
  const out: PreframeRow[] = [];
  const skipped: PreframeImportResult["skipped"] = [];
  rows.slice(headerRow + 1).forEach((r, i) => {
    const line = headerRow + i + 2;
    if (!r.some((c) => String(c ?? "").trim())) return;
    const reference = cell(r, "reference");
    if (/^סה|^total/i.test(reference)) return;
    const widthCm = size(r, "width");
    const heightCm = size(r, "height");
    if (!(widthCm > 0 && heightCm > 0)) {
      skipped.push({ line, reason: "חסר רוחב או גובה חלון" });
      return;
    }
    const shutterWidthCm = size(r, "shutterWidth");
    const shutterHeightCm = size(r, "shutterHeight");
    const qtyRaw = cell(r, "qty");
    const qty = qtyRaw ? Math.max(1, Math.round(parseLooseNumber(qtyRaw))) : 1;
    out.push(
      newPreframeRow({
        reference: reference || `פריקסט ${startNumber + out.length}`,
        location: cell(r, "location"),
        widthCm,
        heightCm,
        // half a shutter box is no shutter box
        shutterWidthCm: shutterWidthCm > 0 && shutterHeightCm > 0 ? shutterWidthCm : 0,
        shutterHeightCm: shutterWidthCm > 0 && shutterHeightCm > 0 ? shutterHeightCm : 0,
        wallThicknessCm: size(r, "wall"),
        qty,
        sides: parseSides(cell(r, "sides")),
        note: cell(r, "note"),
      })
    );
  });
  return { rows: out, skipped, mapping, headerRow };
}

/** The template as CSV (opens in Excel), with two example rows. */
export function preframeTemplateCsv(): string {
  const head = PREFRAME_FIELDS.map((f) => PREFRAME_TEMPLATE_HEADERS[f]);
  const rows = [head, ["W-01", "סלון", "200", "30", "160", "150", "25", "1", "4", ""], ["D-01", "מרפסת", "", "", "240", "210", "25", "1", "3", "דלת — ללא תחתון"]];
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

/** Copied to an outside AI (ChatGPT, Claude, Gemini…) together with the user's own file. */
export const PREFRAME_AI_PROMPT = `אני צריך שתסדר לי נתונים של פריקסטים (מסגרות שמותקנות בפתח בקיר לפני התקנת חלון / דלת) בטבלה בפורמט קבוע, כדי לייבא אותה לתוכנה שלי.
אצרף / אדביק לך קובץ או טבלה בכל צורה שהיא. הפריקסט בנוי כמו האות T: למעלה ארגז תריס (רוחב × גובה), ומתחתיו במרכז החלון עצמו (רוחב × גובה).

החזר טבלה אחת בלבד, בפורמט CSV (מופרד בפסיקים), בתוך בלוק קוד, עם שורת הכותרות הזאת בדיוק ובסדר הזה:
${PREFRAME_FIELDS.map((f) => PREFRAME_TEMPLATE_HEADERS[f]).join(",")}

הסבר לכל עמודה:
- פריט: שם או מספר הפריט (למשל W-01, חלון 3). אם אין — השאר ריק.
- מיקום: החדר / המקום (סלון, חדר שינה…). אם אין — ריק.
- תריס רוחב, תריס גובה: מידות ארגז התריס שלמעלה. אם אין תריס — השאר את שתיהן ריקות.
- חלון רוחב, חלון גובה: מידות החלון עצמו (חובה בכל שורה).
- עובי קיר: עובי הקיר בפתח. אם לא ידוע — ריק.
- כמות: כמה פריקסטים זהים (מספר שלם, ברירת מחדל 1).
- צדדים: 4 (מסגרת סגורה) או 3 (ללא פרופיל תחתון — דלתות / ספים). אם לא ידוע — 4.
- הערות: כל דבר אחר שחשוב לשמור.

כללים:
1. כל המידות בסנטימטרים, מספרים בלבד (בלי "ס״מ", בלי "cm"). אם המקור במילימטרים — חלק ב-10. נקודה עשרונית ולא פסיק (למשל 152.5).
2. שורה אחת לכל סוג פריקסט. פריקסטים זהים — שורה אחת עם כמות.
3. בלי שורות סיכום, בלי שורות ריקות, בלי תאים ממוזגים, בלי עמודות נוספות.
4. אם במקור כתוב "רוחב × גובה" בתא אחד — פצל לשתי העמודות (המספר הראשון הוא הרוחב).
5. אם יש מידה כוללת (גובה כולל של תריס + חלון) ולא גובה חלון — גובה חלון = הגובה הכולל פחות גובה התריס.
6. אל תמציא מידות. אם משהו לא ברור או חסר — השאר ריק, ואחרי הטבלה כתוב רשימה קצרה של השורות שצריך לבדוק ולמה.

דוגמה לפלט:
\`\`\`csv
${PREFRAME_FIELDS.map((f) => PREFRAME_TEMPLATE_HEADERS[f]).join(",")}
W-01,סלון,200,30,160,150,25,1,4,
D-01,מרפסת,,,240,210,25,1,3,דלת — ללא תחתון
\`\`\`

הנה הנתונים שלי:
`;
