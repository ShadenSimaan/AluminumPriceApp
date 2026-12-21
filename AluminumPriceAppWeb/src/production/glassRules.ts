// Glass sizing and glass build-ups.
//
// 1. Deductions: the actual glass cut size = window size − a fixed amount per series and opening type.
//    The values come from the glass formulas in the user's Alumin-Packer database (sto.mxs), which hold the
//    real cutting rules of the workshop (Kalil's public catalogs list glazing ranges and beads, but not glass
//    deductions). They are used when a cutting template has no glass formula of its own.
// 2. Glazing ranges per series (min–max total glass thickness), from Kalil / Alumil series pages and catalogs.
// 3. Glass build-ups: outer pane, air gap, inner pane, with type, tempering and lamination per pane — the
//    options sent to the glass supplier.
import type { GlassBuild, GlassConfig, GlassPane, GlassPriceList, GlassType, OpeningKind } from "./types";

/** Glass = L / leaves − w, H − h (mm). `source` names the Alumin-Packer template the numbers come from. */
export type GlassDeduction = {
  series: string;
  kind: "sliding" | "sliding_door" | "casement" | "tilt_turn" | "door" | "fixed";
  leaves: number;
  w: number;
  h: number;
  source: string;
  /** Derived or borrowed from a related series, not from a glass formula of this series — rows are marked for checking. */
  estimated?: boolean;
};

export const GLASS_DEDUCTIONS: GlassDeduction[] = [
  // Sliding windows: glass width per sash, height.
  { series: "1700", kind: "sliding", leaves: 2, w: 55, h: 143, source: "Alumin-Packer t86 חלון הזזה רגיל" },
  { series: "1700", kind: "sliding", leaves: 4, w: 31, h: 137, source: "Alumin-Packer t63 חלון 4 כנפיים" },
  { series: "7000", kind: "sliding", leaves: 2, w: 71, h: 171, source: "Alumin-Packer t1 חלון הזזה רגיל" },
  { series: "7300", kind: "sliding", leaves: 2, w: 91, h: 172, source: "Alumin-Packer t45 חלון 2 כנפיים" },
  { series: "7300", kind: "sliding", leaves: 3, w: 77, h: 172, source: "Alumin-Packer t51 חלון 3 כנפיים" },
  { series: "7300", kind: "sliding", leaves: 4, w: 83, h: 172, source: "Alumin-Packer t46 חלון 4 כנפיים עם נושק" },
  { series: "7300", kind: "sliding", leaves: 6, w: 72, h: 172, source: "Alumin-Packer t52 חלון 6 כנפיים עם נושק" },
  { series: "7600", kind: "sliding", leaves: 2, w: 67, h: 162, source: "Alumin-Packer t114 חלון הזזה 2 נתיבים" },
  { series: "7600", kind: "sliding_door", leaves: 2, w: 67, h: 146, source: "Alumin-Packer t110 דלת הזזה שתי כנפיים" },
  { series: "s350", kind: "sliding", leaves: 2, w: 91, h: 182, source: "Alumin-Packer t115 חלון ודלת הזזה" },
  // Hinged windows: glass per sash.
  { series: "4300", kind: "casement", leaves: 1, w: 105, h: 105, source: "Alumin-Packer t80 חלון פתיחה פנימה עם הלבשה" },
  { series: "4300", kind: "tilt_turn", leaves: 1, w: 105, h: 105, source: "Alumin-Packer t87 חלון קיפ פתיחה פנימה" },
  { series: "4400", kind: "casement", leaves: 1, w: 141, h: 141, source: "Alumin-Packer t7 חלון כנף אחד פתיחה" },
  { series: "4400", kind: "casement", leaves: 2, w: 111, h: 141, source: "Alumin-Packer t5 חלון שתי כנפיים" },
  { series: "4500", kind: "casement", leaves: 1, w: 144, h: 144, source: "Alumin-Packer t29 חלון ציר כנף אחת" },
  { series: "4500", kind: "casement", leaves: 2, w: 123.75, h: 144, source: "Alumin-Packer t30 חלון ציר 2 כנפיים" },
  { series: "4500", kind: "casement", leaves: 3, w: 117, h: 144, source: "Alumin-Packer t31 חלון ציר 3 כנפיים" },
  { series: "4500", kind: "tilt_turn", leaves: 1, w: 145, h: 145, source: "Alumin-Packer t32 חלון דריי קיפ" },
  { series: "4500", kind: "fixed", leaves: 1, w: 66, h: 66, source: "Alumin-Packer t77 קבוע 4500" },
  { series: "4500", kind: "door", leaves: 1, w: 232, h: 254, source: "Alumin-Packer t39 דלת ציר כנף אחת" },
  { series: "4500", kind: "door", leaves: 2, w: 174, h: 254, source: "Alumin-Packer t40 דלת ציר 2 כנפיים" },
  { series: "5600", kind: "tilt_turn", leaves: 1, w: 118, h: 118, source: "Alumin-Packer t111 חלון דריי קיפ" },
  { series: "5600", kind: "casement", leaves: 1, w: 118, h: 118, source: "Alumin-Packer t111 (אותו פרופיל כנף)" },
  { series: "M9660", kind: "tilt_turn", leaves: 1, w: 117, h: 117, source: "Alumin-Packer t116 חלון דריי קיפ" },
  { series: "M9660", kind: "casement", leaves: 1, w: 117, h: 117, source: "Alumin-Packer t116 (אותו פרופיל כנף)" },
  { series: "2000", kind: "fixed", leaves: 1, w: 90, h: 90, source: "Alumin-Packer t71 קבוע 2000" },
  // Series without a glass formula in Alumin-Packer (estimates — every row is marked "לאימות").
  // 7500: Kalil's catalog gives no glass deductions; the 7300 sash rule is used until the 7500 values are measured.
  { series: "7500", kind: "sliding", leaves: 2, w: 91, h: 172, source: "הערכה לפי כנף 7300 (t45) — לאמת מול קטלוג 7500", estimated: true },
  { series: "7500", kind: "sliding", leaves: 4, w: 83, h: 172, source: "הערכה לפי כנף 7300 (t46) — לאמת מול קטלוג 7500", estimated: true },
  // 9000/9200: sash lengths from Alumin-Packer t100 (L/2-23 × H-54) less a 96 mm sash rebate as in the 7300 sash.
  { series: "9000", kind: "sliding", leaves: 2, w: 119, h: 150, source: "נגזר מתבנית t100 (כנף L/2-23 × H-54) פחות 96 מ״מ — לאמת", estimated: true },
  { series: "9000", kind: "sliding_door", leaves: 2, w: 119, h: 150, source: "נגזר מתבנית t100 (כנף L/2-23 × H-54) פחות 96 מ״מ — לאמת", estimated: true },
];

function deductionKind(kind: OpeningKind | null, series: string): GlassDeduction["kind"] | null {
  if (!kind) return null;
  if (kind === "door") return GLASS_DEDUCTIONS.some((d) => d.series === series && d.kind === "sliding_door") ? "sliding_door" : "door";
  if (kind === "top_hung") return "tilt_turn";
  return kind;
}

/**
 * Glass formulas for a window without its own glass formula, from the series rule.
 * Same leaf count first; otherwise the nearest leaf count of the same series and kind (flagged).
 */
export function glassFromDeduction(
  series: string | undefined,
  kind: OpeningKind | null,
  leaves: number
): { eqW: string; eqH: string; qty: number; rule: GlassDeduction; exact: boolean } | null {
  if (!series) return null;
  let k = deductionKind(kind, series);
  if (!k) return null;
  // A sliding door in a series with only window rules: same sash profiles, height to be checked.
  let substituted = false;
  if (k === "door" && !GLASS_DEDUCTIONS.some((d) => d.series === series && d.kind === "door") && GLASS_DEDUCTIONS.some((d) => d.series === series && d.kind === "sliding")) {
    k = "sliding";
    substituted = true;
  }
  const n = Math.max(1, leaves || 1);
  const list = GLASS_DEDUCTIONS.filter((d) => d.series === series && d.kind === k);
  if (!list.length) return null;
  const exact = substituted ? undefined : list.find((d) => d.leaves === n);
  const rule = exact ?? [...list].sort((a, b) => Math.abs(a.leaves - n) - Math.abs(b.leaves - n))[0];
  const div = k === "fixed" ? 1 : n;
  return {
    eqW: div === 1 ? `L-${rule.w}` : `L/${div}-${rule.w}`,
    eqH: `H-${rule.h}`,
    qty: k === "fixed" ? 1 : n,
    rule,
    exact: Boolean(exact) && !rule.estimated,
  };
}

/** Total glass thickness range a series accepts (mm), from the series pages / catalogs. */
export const GLAZING_RANGE: Record<string, { min: number; max: number; source: string }> = {
  "1600": { min: 6, max: 18, source: "קליל באוהאוס 1600 — klil.co.il" },
  "1700": { min: 3, max: 14, source: "קליל 1700" },
  "2600": { min: 6, max: 47, source: "קליל באוהאוס 2600 — klil.co.il (בידודית 14–28 בטבלת האדריכלים)" },
  "4300": { min: 4, max: 16, source: "קטלוג קליל 4300" },
  "4400": { min: 4, max: 34, source: "קליל 4400" },
  "4500": { min: 4, max: 40, source: "קליל 4500" },
  "5500": { min: 4, max: 40, source: "קליל 5500" },
  "5600": { min: 4, max: 24, source: "קליל 5600" },
  "7000": { min: 3, max: 18, source: "קליל בייסיק 7000 — klil.co.il" },
  "7300": { min: 4, max: 22, source: "קליל 7300 (כנף הזזה)" },
  "7500": { min: 4, max: 22, source: "טבלת האדריכלים של קליל, 7500 (כנף הזזה)" },
  "7600": { min: 6, max: 28, source: "קטלוג קליל 7600" },
  "7800": { min: 14, max: 28, source: "קליל תרמי 7800 — 28 מ״מ בידודית, klil.co.il" },
  "9000": { min: 4, max: 24, source: "קליל בייסיק 9000 — klil.co.il" },
  "9200": { min: 6, max: 45, source: "קליל 9200" },
  s350: { min: 4, max: 28, source: "Alumil SMARTIA S350 — עד 28 מ״מ, alumil.com" },
  S350: { min: 4, max: 28, source: "Alumil SMARTIA S350 — עד 28 מ״מ, alumil.com" },
  S560: { min: 22, max: 45, source: "Alumil SMARTIA S560 — 22–45 מ״מ, alumil.com" },
  M9660: { min: 4, max: 49, source: "Alumil SMARTIA M9660 — עד 49 מ״מ, alumil.com" },
};

/**
 * Build-ups per series as bundled with the app (outer – gap – inner, mm). The first eight are the workshop's
 * own; the rest were researched (glazing range from the manufacturer's series page) and proposed inside that
 * range with standard factory panes — marked unverified until the glass factory confirms them.
 */
export const GLASS_CONFIGS_VERSION = 2;
export const BUNDLED_GLASS_CONFIGS: GlassConfig[] = [
  { series: "1700", outerMm: 4, gapMm: 6, innerMm: 4, verified: true, source: "הרכב העבודה" },
  { series: "7000", outerMm: 4, gapMm: 6, innerMm: 4, verified: true, source: "הרכב העבודה" },
  { series: "7600", outerMm: 6, gapMm: 12, innerMm: 6, verified: true, source: "הרכב העבודה" },
  { series: "7300", outerMm: 6, gapMm: 8, innerMm: 6, verified: true, source: "הרכב העבודה" },
  { series: "5600", outerMm: 6, gapMm: 10, innerMm: 5, note: "הזכוכית 5 מ״מ בצד הפנימי", verified: true, source: "הרכב העבודה" },
  { series: "4400", outerMm: 4, gapMm: 8, innerMm: 4, verified: true, source: "הרכב העבודה" },
  { series: "4300", outerMm: 4, gapMm: 6, innerMm: 4, verified: true, source: "הרכב העבודה" },
  { series: "4900", outerMm: 6, gapMm: 8, innerMm: 5, note: "5 מ״מ בצד הפנימי — לאמת", source: "הרכב העבודה" },
  // Researched — proposed build-ups to confirm with the glass factory.
  { series: "1600", outerMm: 4, gapMm: 8, innerMm: 4, verified: false, source: "קליל 1600: זיגוג 6–18 מ״מ (klil.co.il/כל-הסגנונות/באוהאוס/1600)", note: "כנף סמויה — עד 18 מ״מ" },
  { series: "2600", outerMm: 6, gapMm: 16, innerMm: 6, verified: false, source: "קליל 2600: זיגוג 6–47 מ״מ, בידודית 14–28 (klil.co.il/כל-הסגנונות/באוהאוס/2600)", note: "כנפיים גדולות — מומלץ מחוסמת בשני הצדדים או 4+4 בפנים" },
  { series: "4500", outerMm: 5, gapMm: 6, innerMm: 5, verified: false, source: "מחירון העסק: 5500/4500 בידודית 5+6+5; קליל 4500 זיגוג 4–40 מ״מ" },
  { series: "5500", outerMm: 5, gapMm: 6, innerMm: 5, verified: false, source: "מחירון העסק: 5500/4500 בידודית 5+6+5; קליל 5500 זיגוג 4–40 מ״מ" },
  { series: "7500", outerMm: 6, gapMm: 8, innerMm: 6, verified: false, source: "טבלת האדריכלים של קליל: 7500 זיגוג 4–22 מ״מ (כמו כנף 7300)" },
  { series: "7800", outerMm: 6, gapMm: 16, innerMm: 6, verified: false, source: "קליל תרמי 7800: 28 מ״מ בידודית (klil.co.il/כל-הסגנונות/תרמי/תרמי-7800)" },
  { series: "9000", outerMm: 6, gapMm: 10, innerMm: 6, verified: false, source: "קליל 9000: 4–24 מ״מ, בידודית 14–24 (klil.co.il/כל-הסגנונות/בייסיק/9000)" },
  { series: "9200", outerMm: 6, gapMm: 12, innerMm: 6, verified: false, source: "קליל 9200: זיגוג 6–45 מ״מ" },
  { series: "S350", outerMm: 6, gapMm: 12, innerMm: 6, verified: false, source: "Alumil SMARTIA S350: עד 28 מ״מ, זיגוג כפול (alumil.com)" },
  { series: "S560", outerMm: 6, gapMm: 16, innerMm: 6, verified: false, source: "Alumil SMARTIA S560: 22–45 מ״מ, כפול/משולש (alumil.com)", note: "הרם-הזז — מינימום 22 מ״מ" },
  { series: "M9660", outerMm: 6, gapMm: 16, innerMm: 6, verified: false, source: "Alumil SMARTIA M9660: עד 49 מ״מ, כפול/משולש (alumil.com)" },
  {
    series: "מעקה",
    outerMm: 6,
    gapMm: 0,
    innerMm: 0,
    outerThk: "6+6",
    verified: false,
    source: "ת״י 1142 (מעקים): זכוכית רבודה, מינימום 6+6 במעקה עם מסגרת (לפי midrag.co.il — לאמת בתקן)",
    note: "מעקה ללא מסגרת — לרוב 8+8 ומעלה; 4+4 אינו עומד בדרישה",
  },
];

// ---------- Glass prices ----------

/**
 * Default glass price list (₪/m², before VAT). Calibrated so that clear insulated 4-6-4 = ₪140, the clear glass
 * price already in the business' price list; the other panes follow the usual factory ratios between
 * thicknesses. Retail prices in Israel are several times higher (midrag.co.il: insulated 4-6-4 ₪800–1,200/m²
 * installed). To be replaced by the glass factory's price list.
 */
export const DEFAULT_GLASS_PRICES: GlassPriceList = {
  panes: {
    "3": 32,
    "4": 40,
    "5": 50,
    "6": 60,
    "8": 85,
    "10": 110,
    "12": 140,
    "3+3": 80,
    "4+4": 95,
    "5+5": 120,
    "6+6": 145,
    "8+8": 200,
    "10+10": 260,
  },
  temperedPerM2: 35,
  insulatedPerM2: 60,
  warmEdgePerM2: 15,
  argonPerM2: 15,
  verified: false,
};

export type BuildPrice = { price: number; parts: string[]; missing: string[]; missingPanes: string[]; fromSeries: boolean };

/** Extra cost per m² of a coated / tinted glass type over clear glass. */
export function coatingSurcharge(typeId: string, types: GlassType[]): number {
  if (typeId === "clear") return 0;
  const clear = types.find((t) => t.id === "clear")?.pricePerM2 ?? 0;
  const t = types.find((x) => x.id === typeId);
  return t ? Math.max(0, t.pricePerM2 - clear) : 0;
}

/** "6-12-6", "6+6", "5-6-5". */
export function glassConfigCode(cfg: GlassConfig): string {
  const o = cfg.outerThk || String(cfg.outerMm);
  if (!cfg.gapMm) return o;
  return `${o}-${cfg.gapMm}-${cfg.innerThk || String(cfg.innerMm)}`;
}

/** Same panes and gap as the series build-up (glass type and tempering may differ). */
export function sameComposition(b: GlassBuild, cfg: GlassConfig | undefined): boolean {
  if (!cfg) return false;
  const d = defaultBuild(cfg, "clear");
  return (
    b.outer.thickness === d.outer.thickness &&
    (b.inner?.thickness ?? "") === (d.inner?.thickness ?? "") &&
    (b.inner ? b.gapMm ?? 0 : 0) === (d.inner ? d.gapMm ?? 0 : 0)
  );
}

/**
 * Purchase price per m² of a build-up. The series' actual factory price wins when the row has the series
 * composition; otherwise panes + insulated assembly from the price list. Tempering, coatings, warm-edge
 * spacer and argon are added on top in both cases.
 */
export function priceOfBuild(b: GlassBuild, list: GlassPriceList, types: GlassType[], cfg?: GlassConfig): BuildPrice {
  const parts: string[] = [];
  const missingPanes: string[] = [];
  const panes = [b.outer, ...(b.inner ? [b.inner] : [])];
  let price = 0;
  let fromSeries = false;
  if (cfg?.pricePerM2 && sameComposition(b, cfg)) {
    price = cfg.pricePerM2;
    fromSeries = true;
    parts.push(`מחיר ספק להרכב ${glassConfigCode(cfg)} ₪${cfg.pricePerM2}`);
  } else {
    for (const p of panes) {
      const v = list.panes[p.thickness];
      if (v == null) missingPanes.push(p.thickness);
      price += v ?? 0;
      parts.push(`${p.thickness} מ״מ ₪${v ?? "?"}`);
    }
    if (b.inner) {
      price += list.insulatedPerM2;
      parts.push(`הרכבת בידודית ₪${list.insulatedPerM2}`);
    }
  }
  for (const p of panes) {
    if (p.tempered) {
      price += list.temperedPerM2;
      parts.push(`חיסום ₪${list.temperedPerM2}`);
    }
    const c = coatingSurcharge(p.typeId, types);
    if (c) {
      price += c;
      parts.push(`${types.find((t) => t.id === p.typeId)?.name ?? p.typeId} +₪${c}`);
    }
  }
  if (b.inner && b.spacer === "warm_edge") {
    price += list.warmEdgePerM2;
    parts.push(`ספייסר חם ₪${list.warmEdgePerM2}`);
  }
  if (b.inner && b.argon) {
    price += list.argonPerM2;
    parts.push(`ארגון ₪${list.argonPerM2}`);
  }
  return { price: Math.round(price * 100) / 100, parts, missing: missingPanes.map((t) => `מחיר זכוכית ${t} מ״מ`), missingPanes, fromSeries };
}

/**
 * Build-up written on a price profile ("בטחון 4+4", "בידודית 5+6+5", "6-12-6") for profiles that fix the
 * glass. Returns null when the text names no panes.
 */
export function buildFromGlazing(text: string | undefined, typeId: string): GlassBuild | null {
  if (!text) return null;
  const m = text.match(/(\d+(?:\.\d+)?)\s*[-+x×]\s*(\d+(?:\.\d+)?)(?:\s*[-+x×]\s*(\d+(?:\.\d+)?))?/);
  if (!m) return null;
  const [, a, b, c] = m;
  if (c) return { outer: { thickness: a, typeId }, gapMm: Number(b), inner: { thickness: c, typeId: "clear" }, spacer: "aluminum" };
  // Two numbers: a laminated pane ("בטחון 4+4"), or a symmetrical insulated unit when the text says בידודית.
  if (/בידוד|בדוד/.test(text)) return { outer: { thickness: a, typeId }, gapMm: 6, inner: { thickness: b, typeId: "clear" }, spacer: "aluminum" };
  return { outer: { thickness: `${a}+${b}`, typeId } };
}

/** Series build-up by series code (S350 and s350 are the same series). */
export function findGlassConfig(configs: GlassConfig[], series: string | undefined): GlassConfig | undefined {
  if (!series) return undefined;
  const s = series.trim().toUpperCase();
  return configs.find((g) => g.series.trim().toUpperCase() === s);
}

// ---------- Build-ups ----------

export const PANE_THICKNESSES = ["3", "4", "5", "6", "8", "10", "12", "3+3", "4+4", "5+5", "6+6", "8+8", "10+10"];
export const GAP_OPTIONS = [0, 6, 8, 10, 12, 14, 16, 20];
export const SPACER_LABELS: Record<NonNullable<GlassBuild["spacer"]>, string> = {
  aluminum: "ספייסר אלומיניום",
  black: "ספייסר שחור",
  warm_edge: "ספייסר חם (Warm Edge)",
};

export function paneMm(p: GlassPane | undefined): number {
  if (!p) return 0;
  // Laminated "4+4" ≈ 8 mm glass + 0.76 PVB.
  const parts = p.thickness.split("+").map(Number).filter((n) => isFinite(n));
  const glass = parts.reduce((s, n) => s + n, 0);
  return parts.length > 1 ? glass + 0.76 * (parts.length - 1) : glass;
}

export function buildThicknessMm(b: GlassBuild): number {
  return Math.round((paneMm(b.outer) + (b.inner ? (b.gapMm ?? 0) + paneMm(b.inner) : 0)) * 10) / 10;
}

/** Default build-up: the series' insulated configuration with the chosen glass type outside. */
export function defaultBuild(cfg: GlassConfig | undefined, typeId: string): GlassBuild {
  if (!cfg) return { outer: { thickness: "4", typeId } };
  const outer = cfg.outerThk || String(cfg.outerMm);
  // Railing glass is laminated and tempered.
  if (!cfg.gapMm) return { outer: { thickness: outer, typeId, ...(cfg.series === "מעקה" ? { tempered: true } : {}) } };
  return {
    outer: { thickness: outer, typeId },
    gapMm: cfg.gapMm,
    inner: { thickness: cfg.innerThk || String(cfg.innerMm), typeId: "clear" },
    spacer: "aluminum",
  };
}

function paneText(p: GlassPane, types: Map<string, GlassType>): string {
  const laminated = p.thickness.includes("+");
  const name = types.get(p.typeId)?.name ?? p.typeId;
  return [`${p.thickness} מ״מ`, laminated ? "רבודה (טריפלקס)" : "", name, p.tempered ? "מחוסמת" : ""].filter(Boolean).join(" ");
}

/** Full description for the supplier, outside to inside. */
export function buildText(b: GlassBuild, types: Map<string, GlassType>): string {
  if (!b.inner) return `זכוכית יחידה: ${paneText(b.outer, types)}`;
  const gap = [`מרווח ${b.gapMm ?? 0} מ״מ`, b.spacer ? SPACER_LABELS[b.spacer] : "", b.argon ? "גז ארגון" : ""].filter(Boolean).join(" ");
  return `בידודית ${buildThicknessMm(b)} מ״מ — חוץ: ${paneText(b.outer, types)} | ${gap} | פנים: ${paneText(b.inner, types)}`;
}

/** Glass type name without the bracketed extra ("חלבית (סאטן)" → "חלבית"); empty for clear glass. */
export function glassTypeShort(typeId: string, types: Map<string, GlassType>): string {
  if (typeId === "clear") return "";
  const name = types.get(typeId)?.name ?? typeId;
  return name.replace(/\s*\(.*?\)\s*/g, " ").trim();
}

/** One pane in a few characters for the glass factory: "6", "6 T", "4+4 Low-E". Clear glass has no name. */
export function paneShort(p: GlassPane, types: Map<string, GlassType>): string {
  return [p.thickness, p.tempered ? "T" : "", glassTypeShort(p.typeId, types)].filter(Boolean).join(" ");
}

/** Air gap in a few characters: "10", "12 Ar", "14 WE". The aluminium spacer is the default and not written. */
export function gapShort(b: GlassBuild): string {
  if (!b.inner) return "";
  return [String(b.gapMm ?? 0), b.argon ? "Ar" : "", b.spacer === "black" ? "BL" : b.spacer === "warm_edge" ? "WE" : ""].filter(Boolean).join(" ");
}

/** A build-up as numbers, outside to inside: "6 Low-E | 10 | 5" (single glass: "6 T"). */
export function buildShort(b: GlassBuild, types: Map<string, GlassType>): string {
  return b.inner ? `${paneShort(b.outer, types)} | ${gapShort(b)} | ${paneShort(b.inner, types)}` : paneShort(b.outer, types);
}

/** Short build-up code, e.g. "6T-12-4+4". */
export function buildCode(b: GlassBuild): string {
  const p = (x: GlassPane) => `${x.thickness}${x.tempered ? "T" : ""}`;
  return b.inner ? `${p(b.outer)}-${b.gapMm ?? 0}-${p(b.inner)}` : p(b.outer);
}

export function glazingIssue(series: string | undefined, b: GlassBuild): string | null {
  const r = series ? GLAZING_RANGE[series] ?? GLAZING_RANGE[series.toUpperCase()] : undefined;
  if (!r) return null;
  const t = buildThicknessMm(b);
  if (t < r.min || t > r.max) return `עובי הזכוכית ${t} מ״מ מחוץ לטווח הסדרה ${series} (${r.min}–${r.max} מ״מ, ${r.source})`;
  return null;
}

export function normalizeBuild(raw: unknown): GlassBuild | undefined {
  const r = raw as GlassBuild | undefined;
  const pane = (p: unknown): GlassPane | undefined => {
    const x = p as GlassPane | undefined;
    return x && typeof x.thickness === "string" && typeof x.typeId === "string"
      ? { thickness: x.thickness, typeId: x.typeId, ...(x.tempered ? { tempered: true } : {}) }
      : undefined;
  };
  const outer = pane(r?.outer);
  if (!outer) return undefined;
  const inner = pane(r?.inner);
  return {
    outer,
    ...(inner ? { inner, gapMm: Number(r?.gapMm) || 0 } : {}),
    ...(inner && r?.spacer && r.spacer in SPACER_LABELS ? { spacer: r.spacer } : {}),
    ...(inner && r?.argon ? { argon: true } : {}),
  };
}
