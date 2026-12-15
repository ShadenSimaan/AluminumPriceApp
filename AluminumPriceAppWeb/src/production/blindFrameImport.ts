// Import blind frames (משקופי עיוור) from a file (Excel .xlsx / CSV) or pasted text — the same reading as the
// pre-frames import (preframeImport.ts), with the blind frame's own columns: box width / height, window width / height
// and the four choices (מחובר, סף תחתון, ארגז, עוגן). A choice column that is missing or empty takes the default the
// dialog passes (the choices of the order's last frame). The profile sizes stay those of the order.
import { normKey } from "../rfq/import/schema";
import { parseLooseNumber } from "../quote/pricing";
import { newBlindFrameRow, type BlindAnchor, type BlindFrameRow } from "./blindFrame";
import { findHeaderWith, PreframeImportError, type SizeUnit } from "./preframeImport";

export type BlindField = "reference" | "location" | "boxWidth" | "boxHeight" | "width" | "height" | "wall" | "qty" | "connected" | "sill" | "box" | "anchor" | "boxAnchor" | "note";

export const BLIND_TEMPLATE_HEADERS: Record<BlindField, string> = {
  reference: "פריט",
  location: "מיקום",
  boxWidth: "ארגז רוחב",
  boxHeight: "ארגז גובה",
  width: "חלון רוחב",
  height: "חלון גובה",
  wall: "עובי קיר",
  qty: "כמות",
  connected: "מחובר",
  sill: "סף תחתון",
  box: "ארגז",
  anchor: "עוגן",
  boxAnchor: "עוגן ארגז",
  note: "הערות",
};
export const BLIND_FIELDS = Object.keys(BLIND_TEMPLATE_HEADERS) as BlindField[];

export type BlindChoice = Pick<BlindFrameRow, "connected" | "sill" | "box" | "anchor" | "boxAnchor">;
export type BlindMapping = Partial<Record<BlindField, number>>;

/** Which field a header names; undefined = not a column we use. */
export function classifyBlindHeader(raw: string): BlindField | undefined {
  const h = normKey(raw);
  if (!h) return undefined;
  const has = (...xs: string[]) => xs.some((x) => h.includes(x));
  const word = (...xs: string[]) => xs.some((x) => h.split(" ").includes(x));
  if (has("כולל", "total", "מטר רץ", "מחיר", "price")) return undefined;
  const isW = has("רוחב", "width") || word("w");
  const isH = has("גובה", "height") || word("h");
  if (has("עוגן", "anchor")) return has("ארגז", "תריס", "box", "shutter") ? "boxAnchor" : "anchor";
  if (has("חיבור", "מחובר", "connect", "assembl")) return "connected";
  if (has("סף", "sill", "צדד", "sides")) return isW || isH ? undefined : "sill"; // רוחב סף / גובה סף = profile sizes, not ours
  if (has("עובי", "קיר", "wall")) return "wall";
  if (has("ארגז", "תריס", "shutter", "box")) {
    if (isW) return "boxWidth";
    if (isH) return "boxHeight";
    return "box";
  }
  if (has("עומק", "depth", "מרחק", "שפה") || word("u")) return undefined;
  if (isW) return "width";
  if (isH) return "height";
  if (has("כמות", "qty", "quantity", "יחידות") || word("יח")) return "qty";
  if (has("מיקום", "חדר", "location", "room")) return "location";
  if (has("הער", "note", "comment")) return "note";
  if (has("פריט", "שם", "מספר", "item", "ref", "name", "סימון", "קוד") || word("מס", "id", "#")) return "reference";
  return undefined;
}

/** "כן" / "לא" and the like; empty = the default. */
export function parseYesNo(raw: string, dflt: boolean): boolean {
  const s = raw.trim().toLowerCase();
  if (!s) return dflt;
  if (/^(לא|בלי|ללא|אין|no\b|n$|0$|false|-$|✗|×$)/.test(s)) return false;
  return true;
}

/** "3" sides or a door = no sill; otherwise yes / no. */
export function parseSill(raw: string, dflt: boolean): boolean {
  const s = raw.trim();
  if (/^3(\D|$)/.test(s) || /דלת|door/i.test(s)) return false;
  if (/^4(\D|$)/.test(s)) return true;
  return parseYesNo(s, dflt);
}

export function parseAnchor(raw: string, dflt: BlindAnchor): BlindAnchor {
  const s = raw.trim().toLowerCase();
  if (!s) return dflt;
  if (/עובר|through/.test(s)) return "through";
  if (/רגיל|regular|standard/.test(s)) return "regular";
  return dflt;
}

export type BlindImportResult = {
  rows: BlindFrameRow[];
  skipped: { line: number; reason: string }[];
  mapping: BlindMapping;
  headerRow: number;
};

export function findBlindHeader(rows: string[][]) {
  return findHeaderWith(rows, classifyBlindHeader) as { headerRow: number; mapping: BlindMapping } | undefined;
}

/** Rows → blind frames (sizes converted to cm). Empty lines and total lines are dropped silently. */
export function buildBlindRows(rows: string[][], unit: SizeUnit, defaults: BlindChoice, startNumber = 1): BlindImportResult {
  const header = findBlindHeader(rows);
  if (!header) throw new PreframeImportError("לא נמצאה שורת כותרות עם רוחב / גובה חלון. השתמשו בתבנית או בהנחיה ל-AI כדי לסדר את הקובץ.");
  const { headerRow, mapping } = header;
  const k = unit === "mm" ? 0.1 : 1;
  const cell = (r: string[], f: BlindField) => (mapping[f] === undefined ? "" : String(r[mapping[f]!] ?? "").trim());
  const size = (r: string[], f: BlindField) => Math.max(0, Math.round(parseLooseNumber(cell(r, f)) * k * 10) / 10);
  const out: BlindFrameRow[] = [];
  const skipped: BlindImportResult["skipped"] = [];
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
    const boxWidthCm = size(r, "boxWidth");
    const boxHeightCm = size(r, "boxHeight");
    const boxRaw = cell(r, "box");
    // a box size means a box, unless the box column says no
    const box = boxRaw ? parseYesNo(boxRaw, defaults.box) : boxWidthCm > 0 || boxHeightCm > 0 ? true : mapping.boxWidth !== undefined || mapping.boxHeight !== undefined ? false : defaults.box;
    const qtyRaw = cell(r, "qty");
    out.push(
      newBlindFrameRow({
        reference: reference || `משקוף ${startNumber + out.length}`,
        location: cell(r, "location"),
        widthCm,
        heightCm,
        qty: qtyRaw ? Math.max(1, Math.round(parseLooseNumber(qtyRaw))) : 1,
        connected: parseYesNo(cell(r, "connected"), defaults.connected),
        sill: parseSill(cell(r, "sill"), defaults.sill),
        box,
        boxWidthCm: box ? boxWidthCm : 0,
        boxHeightCm: box ? boxHeightCm : 0,
        anchor: parseAnchor(cell(r, "anchor"), defaults.anchor),
        boxAnchor: parseAnchor(cell(r, "boxAnchor"), defaults.boxAnchor),
        wallThicknessCm: size(r, "wall"),
        note: cell(r, "note"),
      })
    );
  });
  return { rows: out, skipped, mapping, headerRow };
}

/** The template as CSV (opens in Excel), with two example rows. */
export function blindTemplateCsv(): string {
  const head = BLIND_FIELDS.map((f) => BLIND_TEMPLATE_HEADERS[f]);
  const rows = [
    head,
    ["W-01", "סלון", "200", "25", "180", "150", "25", "1", "כן", "כן", "כן", "רגיל", "רגיל", ""],
    ["D-01", "מרפסת", "", "", "240", "210", "25", "1", "לא", "לא", "לא", "עובר", "", "דלת"],
  ];
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

/** Copied to an outside AI together with the user's own file. */
export const BLIND_AI_PROMPT = `אני צריך שתסדר לי נתונים של משקופי עיוור (משקוף שמותקן בפתח בקיר לפני התקנת החלון / הדלת) בטבלה בפורמט קבוע, כדי לייבא אותה לתוכנה שלי.
אצרף / אדביק לך קובץ או טבלה בכל צורה שהיא. משקוף עיוור עם ארגז בנוי כמו האות T: למעלה ארגז תריס (רוחב × גובה), ומתחתיו החלון עצמו (רוחב × גובה).

החזר טבלה אחת בלבד, בפורמט CSV (מופרד בפסיקים), בתוך בלוק קוד, עם שורת הכותרות הזאת בדיוק ובסדר הזה:
${BLIND_FIELDS.map((f) => BLIND_TEMPLATE_HEADERS[f]).join(",")}

הסבר לכל עמודה:
- פריט: שם או מספר הפריט (למשל W-01, חלון 3). אם אין — ריק.
- מיקום: החדר / המקום (סלון, חדר שינה…). אם אין — ריק.
- ארגז רוחב, ארגז גובה: מידות ארגז התריס שלמעלה. אם אין ארגז — ריקות.
- חלון רוחב, חלון גובה: מידות החלון / הפתח עצמו (חובה בכל שורה).
- עובי קיר: עובי הקיר בפתח. אם לא ידוע — ריק.
- כמות: כמה משקופים זהים (מספר שלם, ברירת מחדל 1).
- מחובר: "כן" אם המשקוף מגיע מחובר בפינות, "לא" אם בחלקים. אם לא ידוע — ריק.
- סף תחתון: "כן" עם סף תחתון, "לא" בלי סף (דלתות / יציאות). אם לא ידוע — ריק.
- ארגז: "כן" אם יש ארגז תריס, "לא" אם אין. אם לא ידוע — ריק.
- עוגן: עוגני המשקוף בצדדים — "עובר" או "רגיל". אם לא ידוע — ריק.
- עוגן ארגז: עוגני הארגז (רק כשיש ארגז) — "עובר" או "רגיל". אם אין ארגז או לא ידוע — ריק.
- הערות: כל דבר אחר שחשוב לשמור.

כללים:
1. כל המידות בסנטימטרים, מספרים בלבד (בלי "ס״מ", בלי "cm"). אם המקור במילימטרים — חלק ב-10. נקודה עשרונית ולא פסיק (למשל 152.5).
2. שורה אחת לכל סוג משקוף. משקופים זהים — שורה אחת עם כמות.
3. בלי שורות סיכום, בלי שורות ריקות, בלי תאים ממוזגים, בלי עמודות נוספות.
4. אם במקור כתוב "רוחב × גובה" בתא אחד — פצל לשתי העמודות (המספר הראשון הוא הרוחב).
5. אם יש מידה כוללת (גובה כולל של ארגז + חלון) ולא גובה חלון — גובה חלון = הגובה הכולל פחות גובה הארגז.
6. אל תמציא מידות. אם משהו לא ברור או חסר — השאר ריק, ואחרי הטבלה כתוב רשימה קצרה של השורות שצריך לבדוק ולמה.

דוגמה לפלט:
\`\`\`csv
${BLIND_FIELDS.map((f) => BLIND_TEMPLATE_HEADERS[f]).join(",")}
W-01,סלון,200,25,180,150,25,1,כן,כן,כן,רגיל,רגיל,
D-01,מרפסת,,,240,210,25,1,לא,לא,לא,עובר,,דלת
\`\`\`

הנה הנתונים שלי:
`;
