// Cutting shape (צורת חיתוך) of every profile piece: which way each end is cut, whether the piece runs along the
// width (L) or the height (H) and where it sits in the window. The data comes from the official Klil catalog tables
// in data/klilCutSheets.ts; nothing is guessed — a piece the catalog does not cover is marked "לאימות" and drawn as a
// dashed outline until someone sets its shape by hand in the template (TemplatePart.cut).
//
// Lookup order for a template part:
//   1. manual override on the part (TemplatePart.cut)                                  → "manual"
//   2. the catalog drawing that matches the template best, same makat + same formula   → "catalog"
//      (same makat, same axis, one shape only, different formula → "catalog", with the catalog formula shown)
//   3. any drawing of the series with the same makat and formula, all shapes equal     → "catalog"
//   4. every catalog row of that makat on that axis has the same shape                 → "catalog_profile"
//   5. otherwise                                                                        → "unverified"

import {
  CUT_SHEETS,
  CUT_SOURCES,
  EQUIVALENT_GROUPS,
  PROCESS_NOTES,
  type CutRow,
  type CutSheet,
  type EndCode,
  type ShapeCode,
} from "./data/klilCutSheets";
import type { TemplateDef, TemplatePart } from "./types";

/** One end of a piece. `deg` is the angle between the cut and the length of the profile (90 = straight). */
export type EndCut = { deg: number; long?: "top" | "bottom" };
export type CutShape = { left: EndCut; right: EndCut };
export type CutAxis = "L" | "H" | "";
export type CutStatus = "catalog" | "catalog_profile" | "manual" | "unverified";

/**
 * Manual cut set in the template editor. Ends: "90", "45b", "45t" or any "<deg>b" / "<deg>t".
 * `source` is set on pieces built from the drawing with the series' construction rules (divisionRules.ts): the shape
 * then comes from the catalog page named there, not from a person.
 */
export type CutOverride = { left?: string; right?: string; axis?: CutAxis; position?: string; note?: string; source?: string };

export type CutInfo = {
  axis: CutAxis;
  /** null = not verified (or no length in the catalog). */
  shape: CutShape | null;
  status: CutStatus;
  /** Component in Hebrew: משקוף, כנף, חציץ… */
  component: string;
  /** Side / place in the window: עליון ותחתון, שמאל וימין… */
  side: string;
  /** Catalog reference, e.g. "קליל 5600 · פרק ב עמ׳ 18". */
  source?: string;
  sourceUrl?: string;
  sourcePdfPage?: number;
  /** Description in the catalog table. */
  catalogDesc?: string;
  /** Catalog formula when it differs from the template's. */
  catalogEq?: string;
  /** "1+1": a mirrored left/right pair. */
  mirrored?: boolean;
  notes: string[];
};

export const STATUS_LABEL: Record<CutStatus, string> = {
  catalog: "לפי קטלוג",
  catalog_profile: "לפי קטלוג (פרופיל)",
  manual: "ידני",
  unverified: "לאימות",
};

export const AXIS_LABEL: Record<CutAxis, string> = { L: "רוחב", H: "גובה", "": "—" };

// ---------------------------------------------------------------- parsing

export const normMakat = (m: string): string => {
  const digits = String(m ?? "").replace(/\D/g, "");
  return digits ? digits.padStart(5, "0") : String(m ?? "").trim();
};

export const normEq = (eq: string): string =>
  String(eq ?? "")
    .replace(/\s+/g, "")
    .replace(/[×xX*]/g, "*")
    .replace(/[−–]/g, "-")
    .toUpperCase();

/** The first variable of the formula decides the direction: L… = width, H… = height, a number = fixed length. */
export function axisOf(eq: string): CutAxis {
  const m = /[LH]/.exec(normEq(eq));
  return m ? (m[0] as CutAxis) : "";
}

export function parseEnd(code: string | undefined): EndCut | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*°?\s*([bt]?)\s*$/i.exec(code ?? "");
  if (!m) return null;
  const deg = Number(m[1]);
  if (!(deg > 0 && deg <= 90)) return null;
  if (deg === 90) return { deg: 90 };
  return { deg, long: m[2].toLowerCase() === "t" ? "top" : "bottom" };
}

export const endCode = (e: EndCut): string => (e.deg === 90 ? "90" : `${e.deg}${e.long === "top" ? "t" : "b"}`);
export const shapeKey = (s: CutShape | null): string => (s ? `${endCode(s.left)}|${endCode(s.right)}` : "?");

export function parseShape(code: ShapeCode | string | null | undefined): CutShape | null {
  if (!code) return null;
  const [l, r] = String(code).split("|");
  const left = parseEnd(l as EndCode);
  const right = parseEnd(r as EndCode);
  return left && right ? { left, right } : null;
}

export const angleText = (e: EndCut): string => `${e.deg}°`;

/** Words for the slant of an end as drawn: "/" or "\" seen from the front of the drawing. */
export function endDirection(e: EndCut, side: "left" | "right"): string {
  if (e.deg === 90) return "ישר";
  const slash = (side === "left") === (e.long === "bottom") ? "/" : "\\";
  return slash;
}

// ---------------------------------------------------------------- catalog index

const sourceOf = (series: string) => CUT_SOURCES.find((s) => s.series === series);

export const sheetRef = (sheet: CutSheet): string => `קליל ${sheet.series} · פרק ${sheet.chapter} עמ׳ ${sheet.page}`;

type RowHit = { sheet: CutSheet; row: CutRow };

const rowsByMakat = new Map<string, RowHit[]>();
for (const sheet of CUT_SHEETS)
  for (const row of sheet.rows) {
    const k = `${sheet.series}|${normMakat(row.makat)}`;
    const list = rowsByMakat.get(k) ?? [];
    list.push({ sheet, row });
    rowsByMakat.set(k, list);
  }

/** Series covered by the cutting database. */
export const CUT_SERIES = Array.from(new Set(CUT_SHEETS.map((s) => s.series)));

const groupOf = (series: string, makat: string) => EQUIVALENT_GROUPS.find((g) => g.series === series && g.makats.includes(makat));

function hitsFor(series: string, makat: string): { hits: RowHit[]; viaGroup?: string } {
  const own = rowsByMakat.get(`${series}|${makat}`) ?? [];
  if (own.length) return { hits: own };
  const g = groupOf(series, makat);
  if (!g) return { hits: [] };
  return { hits: g.makats.flatMap((m) => rowsByMakat.get(`${series}|${m}`) ?? []), viaGroup: g.note };
}

const allSame = (hits: RowHit[]) => hits.length > 0 && hits.every((h) => h.row.shape === hits[0].row.shape);

/** Catalog drawing with the most parts matching the template (same makat and formula); null when none matches. */
export function bestSheet(series: string[], parts: { makat: string; eq: string }[]): CutSheet | null {
  let best: CutSheet | null = null;
  let bestScore = 0;
  for (const sheet of CUT_SHEETS) {
    if (!series.includes(sheet.series)) continue;
    const keys = new Set(sheet.rows.map((r) => `${normMakat(r.makat)}|${normEq(r.eq)}`));
    let score = 0;
    for (const p of parts) if (keys.has(`${normMakat(p.makat)}|${normEq(p.eq)}`)) score++;
    // A drawing must explain most of the template to be taken as "the" drawing of that template.
    if (score > bestScore && score >= Math.max(2, Math.ceil(parts.length * 0.4))) {
      best = sheet;
      bestScore = score;
    }
  }
  return best;
}

// ---------------------------------------------------------------- position

const COMPONENTS: { re: RegExp; label: string }[] = [
  // Accessory profiles first: their descriptions name the part they belong to ("מכסה לשולב", "שתל למזוזה").
  { re: /מכסה לשולב/, label: "מכסה לשולב" },
  { re: /מכסה/, label: "מכסה" },
  { re: /סינר/, label: "סינר" },
  { re: /שתל/, label: "שתל" },
  { re: /מעצור/, label: "מעצור" },
  { re: /הלבשה/, label: "הלבשה" },
  { re: /תחתון לדלת/, label: "תחתון לדלת" },
  { re: /הרחבה/, label: "פרופיל הרחבה" },
  { re: /קולט/, label: "קולט מנעול" },
  { re: /חציץ/, label: "חציץ" },
  { re: /שולב|מפגש כנפיים/, label: "שולב / מפגש כנפיים" },
  { re: /סרגל/, label: "סרגל זיגוג" },
  { re: /תוספת/, label: "תוספת התקנה" },
  { re: /כנף\s*(ל)?רשת|רשת/, label: "כנף רשת" },
  { re: /כנף שניה/, label: "כנף שניה" },
  { re: /כנף/, label: "כנף" },
  { re: /מסילה עליונה/, label: "משקוף – מסילה עליונה" },
  { re: /מסילת מעבר/, label: "משקוף – מסילת מעבר" },
  { re: /מסילה/, label: "משקוף – מסילה תחתונה" },
  { re: /מזוזה/, label: "משקוף – מזוזה" },
  { re: /משקוף/, label: "משקוף" },
];

function componentOf(text: string): string {
  for (const c of COMPONENTS) if (c.re.test(text)) return c.label;
  return "אחר";
}

/** Where the piece sits, from its component, direction and quantity per window. */
function sideOf(component: string, desc: string, axis: CutAxis, qty: number, mirrored: boolean): string {
  if (/עליון\/תחתון|עליון ותחתון/.test(desc)) return "עליון ותחתון";
  if (/עליונה|עליון(?!\/)/.test(desc) && !/תחתון/.test(desc)) return "עליון";
  if (/תחתונה|תחתון/.test(desc)) return "תחתון";
  if (/אמצעית/.test(desc)) return axis === "H" ? "אנכי – אמצע" : "עליון ותחתון – כנף אמצעית";
  if (/צד/.test(desc) && axis === "H") return "שמאל וימין";
  if (component === "חציץ") return axis === "L" ? "חלוקה אופקית" : axis === "H" ? "חלוקה אנכית" : "חלוקה";
  if (component.includes("שולב")) return "אנכי – בין הכנפיים";
  if (axis === "L") {
    // A door has one top rail of frame, leaf and installation profile; the bottom is a separate profile.
    if (qty === 1 && ["משקוף", "כנף", "תוספת התקנה"].includes(component)) return "עליון";
    return qty >= 2 && qty % 2 === 0 ? "עליון ותחתון" : "אופקי";
  }
  if (axis === "H") {
    if (mirrored) return "שמאל וימין (במראה)";
    return qty >= 2 && qty % 2 === 0 ? "שמאל וימין" : "אנכי";
  }
  return "אורך קבוע";
}

// ---------------------------------------------------------------- resolve

export type ResolveInput = {
  /** Series of the template (and the profile's own series, when different). */
  series: string[];
  makat: string;
  part: Pick<TemplatePart, "eq" | "label" | "qty" | "cut">;
  profileName: string;
  /** Best catalog drawing of the whole template (see bestSheet). */
  sheet?: CutSheet | null;
};

export function resolveCut({ series, makat: rawMakat, part, profileName, sheet }: ResolveInput): CutInfo {
  const makat = normMakat(rawMakat);
  const eq = normEq(part.eq);
  const ov = part.cut;
  const axis: CutAxis = ov?.axis === "L" || ov?.axis === "H" ? ov.axis : axisOf(part.eq);
  const notes: string[] = [];

  let status: CutStatus = "unverified";
  let shape: CutShape | null = null;
  let hit: RowHit | undefined;
  let catalogEq: string | undefined;
  let refHits: RowHit[] = [];

  const sameAxis = (h: RowHit) => axisOf(h.row.eq) === axis;

  // 2. the drawing of this template
  if (sheet) {
    const rows = sheet.rows.filter((r) => normMakat(r.makat) === makat);
    const exact = rows.filter((r) => normEq(r.eq) === eq);
    const byAxis = rows.filter((r) => axisOf(r.eq) === axis);
    if (exact.length && exact.every((r) => r.shape === exact[0].shape)) {
      hit = { sheet, row: exact[0] };
      status = "catalog";
    } else if (!exact.length && byAxis.length && byAxis.every((r) => r.shape === byAxis[0].shape)) {
      hit = { sheet, row: byAxis[0] };
      status = "catalog";
      catalogEq = byAxis.map((r) => r.eq).filter((v, i, a) => a.indexOf(v) === i).join(" / ");
    }
  }
  // 3. 4. the rest of the series
  if (!hit) {
    for (const s of series) {
      const { hits, viaGroup } = hitsFor(s, makat);
      if (!hits.length) continue;
      const exact = viaGroup ? [] : hits.filter((h) => normEq(h.row.eq) === eq);
      if (allSame(exact)) {
        hit = exact[0];
        refHits = exact;
        status = "catalog";
        break;
      }
      const onAxis = hits.filter(sameAxis);
      if (allSame(onAxis)) {
        hit = onAxis[0];
        refHits = onAxis;
        status = "catalog_profile";
        if (viaGroup) notes.push(`לפי פרופיל מקביל: ${viaGroup}`);
        break;
      }
      if (onAxis.length) {
        const pages = Array.from(new Set(onAxis.map((h) => `${h.sheet.chapter}${h.sheet.page}`))).join(", ");
        notes.push(`בקטלוג ${s} לפרופיל זה צורות חיתוך שונות לפי השימוש (${pages}) — יש לבחור ידנית`);
      }
    }
  }
  if (hit) shape = parseShape(hit.row.shape);
  if (hit && !hit.row.shape) notes.push("בקטלוג ללא מידת חיתוך (+) — לפי האביזר");
  if (hit && refHits.length > 1) {
    const pages = Array.from(new Set(refHits.map((h) => `${h.sheet.chapter} עמ׳ ${h.sheet.page}`)));
    if (pages.length > 1) notes.push(`מופיע גם בקטלוג ${refHits[0].sheet.series} פרק ${pages.slice(1).join(", ")}`);
  }

  // 1. manual override wins over everything
  const oLeft = parseEnd(ov?.left);
  const oRight = parseEnd(ov?.right);
  if (oLeft && oRight) {
    shape = { left: oLeft, right: oRight };
    status = ov?.source ? "catalog" : "manual";
    if (ov?.source) for (let i = notes.length - 1; i >= 0; i--) if (notes[i].includes("צורות חיתוך שונות")) notes.splice(i, 1);
  }
  if (ov?.note?.trim()) notes.push(ov.note.trim());

  const desc = hit?.row.desc ?? "";
  const fromDesc = desc ? componentOf(desc) : "אחר";
  const component = fromDesc !== "אחר" ? fromDesc : componentOf(`${part.label ?? ""} ${profileName}`);
  const mirrored = /\+/.test(hit?.row.qty ?? "") && hit?.row.qty !== "+";
  if (mirrored) notes.push(`${hit!.row.qty} בקטלוג: צד שמאל וצד ימין במראה`);
  const side = ov?.position?.trim() || sideOf(component, `${desc} ${part.label ?? ""}`, axis, part.qty, mirrored);

  for (const n of PROCESS_NOTES)
    if (series.includes(n.series) && n.makats.includes(makat)) notes.push(`${n.text} (קליל ${n.series} · פרק ${n.chapter} עמ׳ ${n.page})`);
  if (status === "unverified" && !notes.some((n) => n.includes("צורות חיתוך שונות")))
    notes.push(
      series.some((s) => CUT_SERIES.includes(s))
        ? "הפרופיל אינו מופיע בטבלאות החיתוך של הקטלוג — יש לאמת ולהגדיר ידנית"
        : "אין עדיין נתוני חיתוך מהקטלוג לסדרה זו — יש לאמת ולהגדיר ידנית",
    );

  const fromRule = Boolean(ov?.source && oLeft && oRight);
  const src = fromRule ? sourceOf(series[0]) : hit ? sourceOf(hit.sheet.series) : undefined;
  return {
    axis,
    shape,
    status,
    component,
    side,
    source: fromRule ? (/^(Alumil\b|קליל )/.test(ov!.source!) ? ov!.source : `קליל ${ov!.source}`) : hit ? sheetRef(hit.sheet) : undefined,
    sourceUrl: src?.url,
    sourcePdfPage: fromRule ? undefined : hit?.sheet.pdfPage,
    catalogDesc: hit?.row.desc,
    catalogEq: catalogEq && normEq(catalogEq) !== eq ? catalogEq : undefined,
    mirrored: mirrored || undefined,
    notes: Array.from(new Set(notes)),
  };
}

/** Resolves every part of a template at once (picks the template's catalog drawing first). */
export function resolveTemplateCuts(
  template: Pick<TemplateDef, "series" | "parts">,
  profileOf: (profileId: string) => { makat: string; series: string; name: string } | undefined,
): (CutInfo | null)[] {
  const parts = template.parts.map((p) => ({ part: p, profile: profileOf(p.profileId) }));
  const series = [template.series];
  const sheet = bestSheet(series, parts.filter((x) => x.profile).map((x) => ({ makat: x.profile!.makat, eq: x.part.eq })));
  return parts.map(({ part, profile }) =>
    profile
      ? resolveCut({
          series: Array.from(new Set([template.series, profile.series].filter(Boolean))),
          makat: profile.makat,
          part,
          profileName: profile.name,
          sheet,
        })
      : null,
  );
}

// ---------------------------------------------------------------- drawing

/** Outline of a piece inside a w×h box (origin top-left, y down), exactly as in the catalog icon. */
export function shapePolygon(shape: CutShape, w: number, h: number): [number, number][] {
  const off = (e: EndCut) => (e.deg >= 90 ? 0 : Math.round(Math.min(w * 0.45, h / Math.tan((e.deg * Math.PI) / 180)) * 1000) / 1000);
  const lo = off(shape.left);
  const ro = off(shape.right);
  const topL = shape.left.long === "bottom" ? lo : 0;
  const botL = shape.left.long === "top" ? lo : 0;
  const topR = shape.right.long === "bottom" ? w - ro : w;
  const botR = shape.right.long === "top" ? w - ro : w;
  return [
    [topL, 0],
    [topR, 0],
    [botR, h],
    [botL, h],
  ];
}

/** Text for the angle columns: "45° /" … */
export function endLabel(e: EndCut | undefined, side: "left" | "right"): string {
  if (!e) return "?";
  return e.deg === 90 ? "90°" : `${e.deg}° ${endDirection(e, side)}`;
}

/** Short description of a shape for lists: "45°/45°", "90°/45°"… (left / right as drawn). */
export function shapeSummary(s: CutShape | null): string {
  if (!s) return "לאימות";
  if (s.left.deg === 90 && s.right.deg === 90) return "ישר 90° בשני הקצוות";
  if (s.left.deg === s.right.deg && s.left.long === s.right.long) return `${s.left.deg}° בשני הקצוות`;
  return `${angleText(s.left)} / ${angleText(s.right)}`;
}
