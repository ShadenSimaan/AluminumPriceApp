// EKLIEN (Klein Intelligent Technology) price list: "Configuration & Price List (EN)".
// Supplier prices are in USD. A line priced here keeps its selections and costs in LineItem.eklien,
// which is internal: the customer document copies only the selling price (see customerPayload.ts).

import type { RfqOpeningType } from "../rfq/types";
import { roundMoney } from "./pricing";

export type EklienSeriesKind = "sliding_door" | "sliding_window" | "casement";

export type EklienSeries = {
  id: string;
  /** Series name as printed on the price list. */
  name: string;
  kind: EklienSeriesKind;
  titleHe: string;
  /** Sliding series: USD per m², standard hardware included. Casement series: fixed-unit USD per m². */
  usdPerM2: number;
  /** Sliding: minimum chargeable area per panel. Casement: see CASEMENT_MIN_M2 (per unit). */
  minM2PerPanel?: number;
  tracks?: number;
  /** Glass composition the series is quoted with. */
  standardGlass: string;
  specs: { label: string; value: string }[];
  /** USD per piece; undefined = not on the price list; 0 = included. */
  screen?: { window?: number; door?: number; included?: boolean; text: string };
  /** Casement: USD per operable sash. */
  operableSash?: { window: number; door: number };
  /** Casement window: USD added per sash for Tilt & Turn over the standard opening sash; undefined = confirm with supplier. */
  tiltTurnUsd?: number;
  /** Casement window: an optional CMECH hardware upgrade per sash is on the price list (see EKLIEN_EXTRAS.cmechWindow). */
  cmechWindowUpgrade?: boolean;
  liftSlideAvailable?: boolean;
  /** Offered by the supplier, but its price and minimum are not confirmed: no price is calculated until one is typed in the settings. */
  priceToConfirm?: boolean;
};

export const EKLIEN_SERIES: EklienSeries[] = [
  {
    id: "SLM2-118",
    name: "SLM2-118",
    kind: "sliding_door",
    titleHe: "דלת הזזה דו־מסילתית עם נתק תרמי",
    usdPerM2: 200,
    minM2PerPanel: 2.3,
    tracks: 2,
    standardGlass: "5+22A+5",
    specs: [
      { label: "דופן פרופיל", value: "כנף 2.5 מ״מ, משקוף 1.8 מ״מ" },
      { label: "מקום לזכוכית", value: "31 מ״מ" },
      { label: "זכוכית", value: "5+22A+5 מ״מ" },
    ],
    // The list prices a sliding screen only for the windows ($25, SWR90-2); for the doors it is a reference price.
    screen: { window: 25, text: "רשת נגררת נגד חרקים" },
    liftSlideAvailable: true,
  },
  {
    id: "SLM3-182",
    name: "SLM3-182",
    kind: "sliding_door",
    titleHe: "דלת הזזה תלת־מסילתית עם נתק תרמי",
    usdPerM2: 220,
    minM2PerPanel: 2.3,
    tracks: 3,
    standardGlass: "5+22A+5",
    specs: [
      { label: "דופן פרופיל", value: "כנף 2.5 מ״מ, משקוף 1.8 מ״מ" },
      { label: "מקום לזכוכית", value: "31 מ״מ" },
      { label: "זכוכית", value: "5+22A+5 מ״מ" },
    ],
    // The list prices a sliding screen only for the windows ($25, SWR90-2); for the doors it is a reference price.
    screen: { window: 25, text: "רשת נגררת נגד חרקים" },
    liftSlideAvailable: true,
  },
  {
    id: "SWR90-2",
    name: "SWR90-2",
    kind: "sliding_window",
    titleHe: "חלון הזזה דו־מסילתי עם נתק תרמי",
    usdPerM2: 85,
    minM2PerPanel: 1,
    tracks: 2,
    standardGlass: "5+12A+5",
    specs: [
      { label: "דופן פרופיל", value: "1.8 מ״מ" },
      { label: "מקום לזכוכית", value: "26 מ״מ" },
      { label: "זכוכית", value: "5+12A+5 מ״מ" },
    ],
    screen: { window: 25, text: "רשת נירוסטה נגד חרקים" },
  },
  {
    id: "SWR110-3",
    name: "SWR110-3",
    kind: "sliding_window",
    titleHe: "חלון הזזה תלת־מסילתי עם נתק תרמי",
    usdPerM2: 102,
    minM2PerPanel: 1.5,
    tracks: 3,
    standardGlass: "5+12A+5",
    specs: [
      { label: "דופן פרופיל", value: "2.0 מ״מ" },
      { label: "מקום לזכוכית", value: "26 / 30 מ״מ" },
      { label: "זכוכית", value: "5+12A+5 מ״מ" },
    ],
    screen: { included: true, text: "רשת נגד חרקים כלולה" },
  },
  {
    id: "AWR75",
    name: "AWR75",
    kind: "casement",
    titleHe: "חלון / דלת ציר עם נתק תרמי",
    usdPerM2: 56,
    standardGlass: "5+16A+5",
    specs: [
      { label: "דופן פרופיל", value: "1.8 מ״מ" },
      { label: "עובי זכוכית", value: "עד 39 מ״מ" },
      { label: "נתק תרמי", value: "34 מ״מ" },
      { label: "זכוכית", value: "5+16A+5 מ״מ" },
    ],
    screen: { window: 30, door: 147, text: "חלון: רשת נירוסטה קבועה · דלת: רשת גלילה נסתרת" },
    operableSash: { window: 95, door: 255 },
    tiltTurnUsd: 0,
    cmechWindowUpgrade: true,
  },
  {
    id: "AWR88",
    name: "AWR88",
    kind: "casement",
    titleHe: "חלון / דלת ציר עם נתק תרמי — כנף ומשקוף במישור אחד",
    usdPerM2: 80,
    standardGlass: "5+16A+5",
    specs: [
      { label: "דופן פרופיל", value: "1.8 מ״מ" },
      { label: "עובי זכוכית", value: "עד 39 מ״מ" },
      { label: "נתק תרמי", value: "44 מ״מ" },
      { label: "זכוכית", value: "5+16A+5 מ״מ" },
    ],
    screen: { window: 30, door: 147, text: "חלון: רשת נירוסטה קבועה · דלת: רשת גלילה נסתרת" },
    operableSash: { window: 95, door: 275 },
  },
  {
    id: "SERIES86",
    name: "Series 86",
    kind: "casement",
    titleHe: "חלון Tilt & Turn פנימי במשקוף צר",
    usdPerM2: 0,
    standardGlass: "",
    specs: [
      { label: "משקוף", value: "צר" },
      { label: "פתיחה", value: "Tilt & Turn פנימה" },
    ],
    operableSash: { window: 0, door: 0 },
    tiltTurnUsd: 0,
    priceToConfirm: true,
  },
];

/** False while the supplier has not confirmed a price for the series (nothing is priced from it). */
export function eklienSeriesPriced(series: EklienSeries): boolean {
  return !series.priceToConfirm || series.usdPerM2 > 0;
}

/** Casement minimum chargeable area per unit. */
export const CASEMENT_MIN_M2: { window: number; door: number } = { window: 1.5, door: 2.0 };

export type EklienGlass = { id: string; group: string; name: string; usdPerM2: number };

/** Glass price list (USD per m²). The series price already includes its standard composition. */
export const EKLIEN_GLASS: EklienGlass[] = [
  { id: "ig-9-18", group: "זכוכית בידודית", name: "5+(9A–18A)+5", usdPerM2: 18 },
  { id: "ig-20-27", group: "זכוכית בידודית", name: "5+(20A–27A)+5", usdPerM2: 20 },
  { id: "ig-6-12-6", group: "זכוכית בידודית", name: "6+12A+6", usdPerM2: 18 },
  { id: "ig-6-24-6", group: "זכוכית בידודית", name: "6+24A+6", usdPerM2: 20 },
  { id: "ig-6-20-6", group: "זכוכית בידודית", name: "6+20A+6", usdPerM2: 25 },
  { id: "triple", group: "זיגוג משולש", name: "5+12A+5+12A+5", usdPerM2: 27 },
  { id: "composite", group: "זכוכית משולבת", name: "5+A+5+PVB+5", usdPerM2: 37 },
  { id: "lam-5", group: "זכוכית שכבתית", name: "5+0.76PVB+5", usdPerM2: 25 },
  { id: "lam-6", group: "זכוכית שכבתית", name: "6+1.14PVB+6", usdPerM2: 32 },
  { id: "lam-8", group: "זכוכית שכבתית", name: "8+1.52PVB+8", usdPerM2: 42 },
];

export type EklienGlassOptionId = "lowE" | "argon" | "frosted";

export const EKLIEN_GLASS_OPTIONS: { id: EklienGlassOptionId; name: string; usdPerM2: number }[] = [
  { id: "lowE", name: "ציפוי Low-E (כסף יחיד)", usdPerM2: 5 },
  { id: "argon", name: "מילוי גז ארגון 95%", usdPerM2: 2 },
  { id: "frosted", name: "זכוכית חלבית (צד אחד)", usdPerM2: 2 },
];

/** Blinds (צילון) fitted in the window, USD per m² of the window. */
export const EKLIEN_BLINDS = { name: "צילון", usdPerM2: 65 };

export type EklienExtraId = "blindsMotor" | "extBlind" | "extBlindMotor" | "foldingMesh" | "cmechWindow" | "cmechSlidingDoor" | "retractM2" | "retractUnit";

/** Other priced additions from the KLEIN configuration list (USD). */
export const EKLIEN_EXTRAS: { id: EklienExtraId; name: string; unit: string; usd: number }[] = [
  { id: "blindsMotor", name: "מנוע לצילון בין הזכוכיות", unit: "יח׳", usd: 75 },
  { id: "extBlind", name: "מסך הצללה חיצוני עמיד ברוח (בד פוליאסטר)", unit: "מ״ר", usd: 65 },
  { id: "extBlindMotor", name: "הפעלה חשמלית למסך החיצוני", unit: "יח׳", usd: 90 },
  { id: "foldingMesh", name: "רשת מתקפלת (פליסה)", unit: "מ״ר", usd: 70 },
  { id: "cmechWindow", name: "שדרוג פרזול CMECH לחלון", unit: "כנף", usd: 50 },
  { id: "cmechSlidingDoor", name: "שדרוג פרזול CMECH לדלת הזזה", unit: "דלת", usd: 100 },
  { id: "retractM2", name: "רשת נגללת לצד (מחיר לפי מ״ר)", unit: "מ״ר", usd: 80 },
  { id: "retractUnit", name: "רשת נגללת לצד (מחיר קבוע ליחידה)", unit: "יח׳", usd: 30 },
];

/**
 * Prices that are not on the general price list: taken from one project's quotation or a separate agreement, or
 * whose model / calculation the supplier has not confirmed. Each stays marked for internal review (never on the
 * customer's documents) until it is confirmed in the EKLIEN settings (EklienPriceOverrides.confirmed).
 * Keys are the option ids of eklienOptions.ts.
 */
export const EKLIEN_PRICE_REVIEW: Record<string, string> = {
  "extra:cmechWindow": "מחיר מהצעת מחיר לתצורת AWR75 מסוימת — לא מחירון כללי",
  "extra:cmechSlidingDoor": "מחיר מהצעות מחיר לתצורות מסוימות — לא מחירון כללי",
  "extra:blindsMotor": "מחיר מהצעת מחיר לתצורה מסוימת — לא מחירון כללי",
  "screen:sliding-door": "רשת לדלתות SLM — נדרש תמחור מהספק. עד אז מחושב $25 לרשת, מחיר של חלון SWR90-2 שאינו מתאים לדלת",
  "extra:retractM2": "רשת נגללת — לאשר את הדגם עם הספק ($80 למ״ר או $30 ליחידה)",
  "extra:retractUnit": "רשת נגללת — לאשר את הדגם עם הספק ($80 למ״ר או $30 ליחידה)",
  "glass:ig-6-20-6": "6+20A+6 — מחיר מהסכם נפרד, לא במחירון",
  "glass:upgrade": "תוספת זכוכית = הפרש ממחיר הזכוכית הכלולה — החישוב לא אושר על ידי הספק",
  "mech:tilt-turn-AWR88": "Tilt & Turn ב-AWR88 — התאמה ומחיר לא אושרו",
};

/** Ids confirmed in the settings (EklienPriceOverrides.confirmed): no longer flagged for review. */
const CONFIRMED = new Set<string>();

/** The review note of a price, or undefined when it is a price-list price or was confirmed in the settings. */
export function eklienReviewNote(id: string): string | undefined {
  return CONFIRMED.has(id) ? undefined : EKLIEN_PRICE_REVIEW[id];
}

export type EklienPriceUnit = "m2" | "unit" | "sash" | "set" | "door";

/** An addition typed in the EKLIEN settings (handles, special screens, accessories not on the printed list). */
export type EklienCustomOption = {
  id: string;
  category: "mechanism" | "handle" | "screen" | "blinds" | "shading" | "motor" | "extra";
  nameHe: string;
  model?: string;
  descriptionHe: string;
  benefitHe: string;
  /** Supplier price, USD; 0 = included. */
  usd: number;
  unit: EklienPriceUnit;
  /** Compatible series ids; empty = all series. */
  series: string[];
  status: "included" | "required" | "optional";
  /** False = price not confirmed as a standard supplier rate (marked for review). */
  confirmed: boolean;
};

/** The additions typed in the settings, as currently saved (set by applyEklienSettings). */
export const EKLIEN_CUSTOM_OPTIONS: EklienCustomOption[] = [];

/** Lift & Slide hardware sets, USD per set. */
export const EKLIEN_LIFT_SLIDE_SETS: { id: string; name: string; usd: number }[] = [
  { id: "simingo-1", name: "Simingo — ידית חד־צדדית + משיכה", usd: 155 },
  { id: "simingo-2", name: "Simingo — ידית נעילה דו־צדדית", usd: 185 },
  { id: "truth-1", name: "Truth — ידית חד־צדדית + משיכה", usd: 410 },
  { id: "truth-2", name: "Truth — ידית נעילה דו־צדדית", usd: 510 },
  { id: "gu-1", name: "GU — ידית חד־צדדית + משיכה", usd: 425 },
  { id: "gu-2", name: "GU — ידית נעילה דו־צדדית", usd: 535 },
  { id: "roto-1", name: "Roto — ידית חד־צדדית + משיכה", usd: 525 },
  { id: "roto-2", name: "Roto — ידית נעילה דו־צדדית", usd: 580 },
  { id: "yihuijia-electric", name: "Yihuijia — מערכת הזזה חשמלית לכנף אחת", usd: 2750 },
];

/** Items on the KLEIN list without a confirmed price or compatibility. */
export const EKLIEN_CONFIRM_WITH_SUPPLIER: string[] = [
  "סדרה 86 (Tilt & Turn פנימי, משקוף צר) — מחיר ומינימום שטח לא אושרו",
  "רשתות לדלתות SLM — דגם, שטח כיסוי, כמות ומחיר לכל פתח (הספק המליץ על רשת נגללת נסתרת)",
  "צילון בין הזכוכיות — הזיכוי על הזכוכית הרגילה, ומרווח הזכוכית לצילון (5+19A+5 / 5+23A+5)",
  "אריזה והובלה בסין — סכום נפרד לכל הזמנה, אינו כלול במחיר החלון",
  "AWR88 Tilt & Turn — התאמה לא אושרה",
  "רשתות גלילה: $80/מ״ר לדגם אחד, $30/יח׳ לדגם אחר — לאשר דגם לפני בחירה",
  "תוספת הגנת UV נפרדת — לא אושרה",
  "החלפת זכוכית שאינה הסטנדרט — אין נוסחת הפרש כללית מהספק; התאמה לפי חריץ בלבד אינה מאשרת",
  "דוגמה מהספק: דלת הזזה דו־מסילתית עם 6+20A+6 ו-Low-E — $220/מ״ר (שילוב מוצע ספציפי)",
];

// ---------- Editable prices (EKLIEN settings in the catalog) ----------

/** Supplier prices changed in the EKLIEN settings (USD). Anything not set keeps the printed price list. */
export type EklienPriceOverrides = {
  series?: Record<string, { usdPerM2?: number; minM2PerPanel?: number; sashWindow?: number; sashDoor?: number; screenWindow?: number; screenDoor?: number }>;
  glass?: Record<string, number>;
  options?: Record<string, number>;
  casementMin?: { window?: number; door?: number };
  /** Blinds, USD per m². */
  blinds?: number;
  /** EKLIEN_EXTRAS and EKLIEN_LIFT_SLIDE_SETS by id, USD. */
  extras?: Record<string, number>;
  /** EKLIEN_PRICE_REVIEW ids confirmed as standard supplier rates (no longer marked for review). */
  confirmed?: string[];
};

type SeriesBase = Pick<EklienSeries, "usdPerM2" | "minM2PerPanel" | "operableSash" | "screen">;
const BASE_SERIES = new Map<string, SeriesBase>(
  EKLIEN_SERIES.map((x) => [x.id, { usdPerM2: x.usdPerM2, minM2PerPanel: x.minM2PerPanel, operableSash: x.operableSash && { ...x.operableSash }, screen: x.screen && { ...x.screen } }])
);
const BASE_GLASS = new Map(EKLIEN_GLASS.map((g) => [g.id, g.usdPerM2]));
const BASE_OPTIONS = new Map(EKLIEN_GLASS_OPTIONS.map((o) => [o.id, o.usdPerM2]));
const BASE_CASEMENT_MIN = { ...CASEMENT_MIN_M2 };
const BASE_BLINDS = EKLIEN_BLINDS.usdPerM2;
const BASE_EXTRAS = new Map<string, number>([...EKLIEN_EXTRAS.map((x) => [x.id, x.usd] as const), ...EKLIEN_LIFT_SLIDE_SETS.map((x) => [x.id, x.usd] as const)]);

/** The printed price list (before any change in the settings), for "back to the price list" and comparisons. */
export function eklienBasePrices() {
  return { series: BASE_SERIES, glass: BASE_GLASS, options: BASE_OPTIONS, casementMin: BASE_CASEMENT_MIN, blinds: BASE_BLINDS, extras: BASE_EXTRAS };
}

const okNum = (v: unknown): v is number => typeof v === "number" && isFinite(v) && v >= 0;

/** Make the price list used everywhere = printed list + the changes from the settings. */
export function applyEklienPriceOverrides(o: EklienPriceOverrides | undefined) {
  for (const x of EKLIEN_SERIES) {
    const base = BASE_SERIES.get(x.id)!;
    const ov = o?.series?.[x.id] ?? {};
    x.usdPerM2 = okNum(ov.usdPerM2) ? ov.usdPerM2 : base.usdPerM2;
    x.minM2PerPanel = okNum(ov.minM2PerPanel) ? ov.minM2PerPanel : base.minM2PerPanel;
    if (base.operableSash) {
      x.operableSash = { window: okNum(ov.sashWindow) ? ov.sashWindow : base.operableSash.window, door: okNum(ov.sashDoor) ? ov.sashDoor : base.operableSash.door };
    }
    if (base.screen) {
      x.screen = {
        ...base.screen,
        ...(base.screen.window != null ? { window: okNum(ov.screenWindow) ? ov.screenWindow : base.screen.window } : {}),
        ...(base.screen.door != null ? { door: okNum(ov.screenDoor) ? ov.screenDoor : base.screen.door } : {}),
      };
    }
  }
  for (const g of EKLIEN_GLASS) g.usdPerM2 = okNum(o?.glass?.[g.id]) ? o!.glass![g.id] : BASE_GLASS.get(g.id)!;
  for (const x of EKLIEN_GLASS_OPTIONS) x.usdPerM2 = okNum(o?.options?.[x.id]) ? o!.options![x.id] : BASE_OPTIONS.get(x.id)!;
  CASEMENT_MIN_M2.window = okNum(o?.casementMin?.window) ? o!.casementMin!.window : BASE_CASEMENT_MIN.window;
  CASEMENT_MIN_M2.door = okNum(o?.casementMin?.door) ? o!.casementMin!.door : BASE_CASEMENT_MIN.door;
  EKLIEN_BLINDS.usdPerM2 = okNum(o?.blinds) ? o!.blinds : BASE_BLINDS;
  for (const x of [...EKLIEN_EXTRAS, ...EKLIEN_LIFT_SLIDE_SETS]) x.usd = okNum(o?.extras?.[x.id]) ? o!.extras![x.id] : BASE_EXTRAS.get(x.id)!;
  CONFIRMED.clear();
  for (const id of o?.confirmed ?? []) CONFIRMED.add(id);
}

/** Make the whole EKLIEN settings current: prices, confirmations and the additions typed in the settings. */
export function applyEklienSettings(d: Pick<EklienDefaults, "prices" | "customOptions"> | undefined) {
  applyEklienPriceOverrides(d?.prices);
  EKLIEN_CUSTOM_OPTIONS.splice(0, EKLIEN_CUSTOM_OPTIONS.length, ...(d?.customOptions ?? []));
}

/** USD price of an addition (EKLIEN_EXTRAS or a lift & slide set) as currently set. */
export function eklienExtraUsd(id: string): number {
  return [...EKLIEN_EXTRAS, ...EKLIEN_LIFT_SLIDE_SETS].find((x) => x.id === id)?.usd ?? 0;
}

/** Keep only valid numbers that differ from the printed list. */
export function normalizeEklienPriceOverrides(raw: unknown): EklienPriceOverrides | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as EklienPriceOverrides;
  const out: EklienPriceOverrides = {};
  const series: NonNullable<EklienPriceOverrides["series"]> = {};
  for (const [id, v] of Object.entries(o.series ?? {})) {
    if (!BASE_SERIES.has(id) || !v || typeof v !== "object") continue;
    const kept = Object.fromEntries(Object.entries(v).filter(([, n]) => okNum(n)));
    if (Object.keys(kept).length) series[id] = kept;
  }
  if (Object.keys(series).length) out.series = series;
  const pick = (r: Record<string, number> | undefined, base: Map<string, number>) => {
    const kept = Object.fromEntries(Object.entries(r ?? {}).filter(([id, n]) => base.has(id) && okNum(n)));
    return Object.keys(kept).length ? kept : undefined;
  };
  const glass = pick(o.glass, BASE_GLASS);
  if (glass) out.glass = glass;
  const options = pick(o.options, BASE_OPTIONS as Map<string, number>);
  if (options) out.options = options;
  const cm = Object.fromEntries(Object.entries(o.casementMin ?? {}).filter(([k, n]) => (k === "window" || k === "door") && okNum(n)));
  if (Object.keys(cm).length) out.casementMin = cm;
  if (okNum(o.blinds)) out.blinds = o.blinds;
  const extras = pick(o.extras, BASE_EXTRAS);
  if (extras) out.extras = extras;
  const confirmed = Array.isArray(o.confirmed) ? [...new Set(o.confirmed.filter((id) => typeof id === "string" && id in EKLIEN_PRICE_REVIEW))] : [];
  if (confirmed.length) out.confirmed = confirmed;
  return Object.keys(out).length ? out : undefined;
}

/** Customer price (₪, with the markup) of a supplier amount in USD. */
export function eklienSellIls(usd: number, d: Pick<EklienDefaults, "usdToIls" | "markupPercent">): number {
  return Math.round(usd * d.usdToIls * (1 + d.markupPercent / 100));
}

/** The price-list glass row of a series' standard composition (its price is already in the series rate). */
export function standardGlassPrice(series: EklienSeries): number {
  const m = /^(\d+)\+(\d+)A\+(\d+)$/.exec(series.standardGlass);
  if (!m) return 0;
  const gap = Number(m[2]);
  const row = gap <= 18 ? EKLIEN_GLASS.find((g) => g.id === "ig-9-18") : EKLIEN_GLASS.find((g) => g.id === "ig-20-27");
  return row?.usdPerM2 ?? 0;
}

/** Saved with the line (internal). */
export type EklienLineConfig = {
  seriesId: string;
  /** Casement only. */
  product: "window" | "door";
  /** Sliding: number of panels. */
  panels: number;
  /** Casement: number of opening sashes (0 = fixed). */
  operableSashes: number;
  /** "standard" = the series' own composition; otherwise an EKLIEN_GLASS id. */
  glassId: string;
  glassOptions: EklienGlassOptionId[];
  /** Number of insect screens per unit (0 = none). */
  screens: number;
  liftSlide: boolean;
  /** Blinds (צילון) in the window, priced per m² of the window. */
  blinds?: boolean;
  /** Motors for the blinds, per unit (integrated blinds: one per glass unit). */
  blindsMotors?: number;
  /** Casement window: Tilt & Turn opening sashes. */
  tiltTurn?: boolean;
  /** CMECH hardware upgrade (casement window per sash, sliding door per door). */
  cmech?: boolean;
  /** Lift & Slide set (EKLIEN_LIFT_SLIDE_SETS id); empty = price typed by hand (liftSlideUsd). */
  liftSlideSet?: string;
  /** External windproof roller blind, and its motor. */
  extBlind?: boolean;
  extBlindMotor?: boolean;
  /** Folding (plissé) mesh, per m². */
  foldingMesh?: boolean;
  /** Retractable (roller) screen, by the model the supplier confirms: priced per m² or per unit. */
  retractableScreen?: "m2" | "unit";
  /** Handle (an EKLIEN_CUSTOM_OPTIONS id of category "handle"); unset = the series' standard handle. */
  handleId?: string;
  /** Additions typed in the settings (EKLIEN_CUSTOM_OPTIONS id → count per unit; 1 for per-m² options). */
  custom?: Record<string, number>;
  /** USD per unit for lift-and-slide hardware (priced by the supplier on request). */
  liftSlideUsd: number;
  /** How many lift & slide sets, or electric sashes, the opening needs (default 1). */
  liftSlideCount?: number;
  /** Sliding, 3 tracks: tracks the glass panels run on; unset = as many as the panels need (glassTracksOf). */
  glassTracks?: number;
  /** The screen included in the series was given up for this window. */
  noScreen?: boolean;
  /** SLM doors: the screen price the supplier confirmed for this opening, USD per screen. */
  screenUsd?: number;
  /** Panel widths as shares of the row, only when the drawn panels are not equal (the minimum is per panel). */
  panelShares?: number[];
  /** Slat colour of the integrated blinds, and the glass build-up made for them. */
  blindsColor?: string;
  blindsGlass?: string;
  /** UV protection was asked for (no price on the list: typed as an addition). */
  uv?: boolean;
  /** Any other supplier cost per unit, USD, and what it stands for (internal). */
  extraUsd: number;
  extraNote?: string;
  usdToIls: number;
  /** Internal markup on cost; never shown to the customer. */
  markupPercent: number;
  /** Details text last written by the calculator; replaced on change only while the estimator hasn't edited it. */
  autoDetails?: string;
};

export type EklienDefaults = {
  usdToIls: number;
  markupPercent: number;
  /** Supplier prices changed in the EKLIEN settings. */
  prices?: EklienPriceOverrides;
  /** Settings revision: 1 = rate 3.65 and markup 40% became the defaults. */
  rev?: number;
  /** Additions typed in the settings (handles, special screens…). */
  customOptions?: EklienCustomOption[];
  /**
   * Pictures uploaded in the settings, by option id (data URLs, at most ~480 px). Kept once here and used by every
   * quotation (the quotations keep only the option ids).
   */
  images?: Record<string, string>;
  /** Options hidden from the customer catalog's "upgrades" section (by option id). */
  hiddenUpgrades?: string[];
};

export const DEFAULT_EKLIEN_DEFAULTS: EklienDefaults = { usdToIls: 3.65, markupPercent: 40, rev: 1 };

export function normalizeEklienDefaults(raw: unknown): EklienDefaults {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<EklienDefaults>;
  const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) && v >= 0 ? v : d);
  // Settings saved before rev 1 with the old untouched defaults (3.7, 30%) take the real rate and markup.
  const old = !o.rev && o.usdToIls === 3.7 && o.markupPercent === 30;
  return {
    usdToIls: old ? DEFAULT_EKLIEN_DEFAULTS.usdToIls : num(o.usdToIls, DEFAULT_EKLIEN_DEFAULTS.usdToIls) || DEFAULT_EKLIEN_DEFAULTS.usdToIls,
    markupPercent: old ? DEFAULT_EKLIEN_DEFAULTS.markupPercent : num(o.markupPercent, DEFAULT_EKLIEN_DEFAULTS.markupPercent),
    rev: 1,
    ...(normalizeEklienPriceOverrides(o.prices) ? { prices: normalizeEklienPriceOverrides(o.prices) } : {}),
    ...(normalizeCustomOptions(o.customOptions).length ? { customOptions: normalizeCustomOptions(o.customOptions) } : {}),
    ...(o.images && typeof o.images === "object"
      ? { images: Object.fromEntries(Object.entries(o.images).filter(([k, v]) => typeof k === "string" && typeof v === "string" && /^(data:image\/|\/)/.test(v))) }
      : {}),
    ...(Array.isArray(o.hiddenUpgrades) ? { hiddenUpgrades: o.hiddenUpgrades.filter((x): x is string => typeof x === "string") } : {}),
  };
}

const CUSTOM_CATEGORIES = new Set(["mechanism", "handle", "screen", "blinds", "shading", "motor", "extra"]);
const UNITS = new Set(["m2", "unit", "sash", "set", "door"]);

function normalizeCustomOptions(raw: unknown): EklienCustomOption[] {
  if (!Array.isArray(raw)) return [];
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return raw
    .filter((x) => x && typeof x === "object" && typeof x.id === "string" && str(x.nameHe).trim())
    .map((x) => ({
      id: x.id,
      category: CUSTOM_CATEGORIES.has(x.category) ? x.category : "extra",
      nameHe: str(x.nameHe),
      ...(str(x.model) ? { model: str(x.model) } : {}),
      descriptionHe: str(x.descriptionHe),
      benefitHe: str(x.benefitHe),
      usd: typeof x.usd === "number" && isFinite(x.usd) && x.usd >= 0 ? x.usd : 0,
      unit: UNITS.has(x.unit) ? x.unit : "unit",
      series: Array.isArray(x.series) ? x.series.filter((s: unknown): s is string => typeof s === "string") : [],
      status: x.status === "included" || x.status === "required" ? x.status : "optional",
      confirmed: x.confirmed === true,
    }));
}

export function findEklienSeries(id: string | undefined): EklienSeries | undefined {
  return EKLIEN_SERIES.find((s) => s.id === id);
}

/** Glass panels a sliding series starts with: a 3-track window with its own screen is two panels and the screen. */
export function defaultPanels(series: EklienSeries): number {
  return series.kind === "sliding_window" && series.tracks === 3 && series.screen?.included ? 2 : series.tracks ?? 2;
}

/** Tracks the glass panels take. Three (or six) panels stack over three tracks; two and four run on two. */
export function glassTracksOf(series: EklienSeries, cfg: Pick<EklienLineConfig, "panels" | "glassTracks">): number {
  const tracks = series.tracks ?? 0;
  if (!tracks) return 0;
  const need = Math.max(1, Math.min(tracks, cfg.panels <= 1 ? 1 : cfg.panels % 3 === 0 ? 3 : 2));
  return cfg.glassTracks ? Math.min(tracks, Math.max(cfg.panels > 1 ? 2 : 1, Math.floor(cfg.glassTracks))) : need;
}

/** The series' own screen has a free track (or needs none) and was not given up. */
export function hasIncludedScreen(series: EklienSeries, cfg: Pick<EklienLineConfig, "panels" | "glassTracks" | "noScreen">): boolean {
  if (!series.screen?.included || cfg.noScreen) return false;
  return !series.tracks || glassTracksOf(series, cfg) < series.tracks;
}

/** A screen is wanted, but the glass took its track and no other screen was chosen. */
export function screenNeedsSolution(series: EklienSeries, cfg: EklienLineConfig): boolean {
  return Boolean(series.screen?.included) && !cfg.noScreen && !hasIncludedScreen(series, cfg) && !cfg.foldingMesh && !cfg.retractableScreen;
}

export const EKLIEN_BLIND_COLORS = ["לבן", "אפור", "חום", "זהב", "כסף", "שחור"];
/** Build-ups the supplier made for integrated blinds; no separate price is on the list. */
export const EKLIEN_BLIND_GLASS = ["5+19A+5", "5+23A+5"];

/** A sensible starting series for the line's opening type. */
export function defaultEklienConfig(openingType: RfqOpeningType | undefined, defaults: EklienDefaults): EklienLineConfig {
  const door = openingType === "hinged_door_single" || openingType === "hinged_door_double";
  const seriesId =
    openingType === "sliding_door" ? "SLM2-118" : openingType === "sliding_window" ? "SWR110-3" : "AWR75";
  const series = findEklienSeries(seriesId)!;
  return {
    seriesId,
    product: door ? "door" : "window",
    panels: defaultPanels(series),
    operableSashes: openingType === "fixed_window" ? 0 : openingType === "hinged_door_double" ? 2 : 1,
    glassId: "standard",
    glassOptions: [],
    screens: 0,
    liftSlide: false,
    liftSlideUsd: 0,
    extraUsd: 0,
    usdToIls: defaults.usdToIls,
    markupPercent: defaults.markupPercent,
  };
}

export type EklienCostPart = {
  /** Supplier-cost text (USD). Internal. */
  label: string;
  usd: number;
  /** Without prices, for showing the part in ₪ with the markup: "פרופיל AWR75", with count × unit price. */
  name: string;
  count?: number;
  unit?: string;
  unitUsd?: number;
};

/** A part of the price as the customer may see it: ₪ with the markup, no supplier cost. */
export function eklienPartSellText(p: EklienCostPart, d: Pick<EklienDefaults, "usdToIls" | "markupPercent">): string {
  if (p.count == null || p.unitUsd == null) return p.name;
  const unit = p.unit ? ` ${p.unit}` : "";
  return `${p.name} — ${p.count}${unit} × ₪${eklienSellIls(p.unitUsd, d).toLocaleString("he-IL")}`;
}

export type EklienQuote = {
  series: EklienSeries;
  areaM2: number;
  chargeableM2: number;
  parts: EklienCostPart[];
  unitUsd: number;
  unitCostIls: number;
  /** Selling price per unit before VAT, whole shekels. */
  unitSellIls: number;
  /** Profit per unit (sell − cost). */
  unitProfitIls: number;
  /** Choices whose price or compatibility the supplier has not confirmed. */
  confirm: string[];
  /** The series has no confirmed price: nothing was calculated. */
  unpriced?: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Supplier cost and selling price for one unit of the given size (cm). */
export function computeEklienQuote(cfg: EklienLineConfig, widthCm: number, heightCm: number): EklienQuote | null {
  const series = findEklienSeries(cfg.seriesId);
  if (!series) return null;
  const areaM2 = Math.max(0, widthCm) * Math.max(0, heightCm) / 10000;
  const parts: EklienCostPart[] = [];
  const confirm: string[] = [];
  /** A price taken from one quotation / agreement, or not confirmed: marked for internal review. */
  const review = (id: string) => {
    const note = eklienReviewNote(id);
    if (note && !confirm.includes(note)) confirm.push(note);
  };
  let chargeableM2: number;

  if (series.kind === "casement") {
    const min = CASEMENT_MIN_M2[cfg.product];
    chargeableM2 = Math.max(areaM2, min);
    if (series.priceToConfirm) confirm.push(`${series.name} — המחיר והמינימום לא אושרו על ידי הספק`);
    if (eklienSeriesPriced(series)) parts.push({ label: `פרופיל ${series.name} — ${r2(chargeableM2)} מ״ר × $${series.usdPerM2}`, usd: chargeableM2 * series.usdPerM2, name: `פרופיל ${series.name}`, count: r2(chargeableM2), unit: "מ״ר", unitUsd: series.usdPerM2 });
    const sashes = Math.max(0, Math.floor(cfg.operableSashes));
    if (sashes && series.operableSash && eklienSeriesPriced(series)) {
      const each = series.operableSash[cfg.product];
      const tt = cfg.product === "window" && cfg.tiltTurn;
      const kind = cfg.product === "door" ? "פרזול CMECH" : tt ? "Tilt & Turn, פרזול HOPO" : "פרזול HOPO";
      parts.push({ label: `${sashes} כנפיים נפתחות × $${each} (${kind})`, usd: sashes * each, name: `כנפיים נפתחות (${kind})`, count: sashes, unitUsd: each });
      if (tt) {
        if (series.tiltTurnUsd == null) {
          if (!EKLIEN_PRICE_REVIEW[`mech:tilt-turn-${series.id}`]) confirm.push(`Tilt & Turn ב-${series.name} — לאשר עם הספק`);
        } else if (series.tiltTurnUsd > 0) parts.push({ label: `Tilt & Turn — ${sashes} × $${series.tiltTurnUsd}`, usd: sashes * series.tiltTurnUsd, name: "תוספת Tilt & Turn", count: sashes, unitUsd: series.tiltTurnUsd });
      }
      if (tt && series.tiltTurnUsd == null) review(`mech:tilt-turn-${series.id}`);
      if (cfg.cmech && cfg.product === "window") {
        if (!series.cmechWindowUpgrade) confirm.push(`שדרוג CMECH לחלון ${series.name} — לאשר עם הספק`);
        else {
          const up = eklienExtraUsd("cmechWindow");
          parts.push({ label: `שדרוג CMECH — ${sashes} × $${up}`, usd: sashes * up, name: "שדרוג פרזול CMECH", count: sashes, unitUsd: up });
          review("extra:cmechWindow");
        }
      }
    }
  } else {
    const panels = Math.max(1, Math.floor(cfg.panels) || 1);
    // The minimum is per panel: panels drawn with different widths are each held to it.
    const shares = cfg.panelShares?.length === panels ? cfg.panelShares : Array.from({ length: panels }, () => 1 / panels);
    chargeableM2 = shares.reduce((sum, share) => sum + Math.max(areaM2 * share, series.minM2PerPanel ?? 0), 0);
    parts.push({ label: `פרופיל ${series.name} — ${r2(chargeableM2)} מ״ר × $${series.usdPerM2}`, usd: chargeableM2 * series.usdPerM2, name: `פרופיל ${series.name}`, count: r2(chargeableM2), unit: "מ״ר", unitUsd: series.usdPerM2 });
    if (cfg.liftSlide) {
      const set = cfg.liftSlideSet ? EKLIEN_LIFT_SLIDE_SETS.find((x) => x.id === cfg.liftSlideSet) : undefined;
      const usd = set ? set.usd : cfg.liftSlideUsd;
      const count = Math.max(1, Math.floor(cfg.liftSlideCount ?? 1));
      const electric = set?.id === "yihuijia-electric";
      if (usd > 0) parts.push({ label: `${electric ? "הזזה חשמלית" : "פרזול הרמה והזזה"}${set ? ` — ${set.name}` : ""}${count > 1 ? ` × ${count}` : ""}`, usd: usd * count, name: set ? (electric ? set.name : `הרמה והזזה ${set.name}`) : "פרזול הרמה והזזה", count, unitUsd: usd });
      if (set && (cfg.liftSlideCount ?? 0) < 1) confirm.push(electric ? "לוודא כמה כנפיים מופעלות חשמלית" : "לוודא כמה ערכות הרמה והזזה נדרשות לפתח");
    }
    if (cfg.cmech && series.kind === "sliding_door") {
      const up = eklienExtraUsd("cmechSlidingDoor");
      parts.push({ label: `שדרוג CMECH — $${up}`, usd: up, name: "שדרוג פרזול CMECH", count: 1, unitUsd: up });
      review("extra:cmechSlidingDoor");
    }
  }

  const glass = cfg.glassId === "standard" ? undefined : EKLIEN_GLASS.find((g) => g.id === cfg.glassId);
  if (glass) {
    const diff = Math.max(0, glass.usdPerM2 - standardGlassPrice(series));
    if (diff > 0) {
      parts.push({ label: `זכוכית ${glass.name} — תוספת $${diff} למ״ר`, usd: diff * chargeableM2, name: `תוספת זכוכית ${glass.name}`, count: r2(chargeableM2), unit: "מ״ר", unitUsd: diff });
      review(`glass:${glass.id}`);
      review("glass:upgrade");
    }
  }
  for (const id of cfg.glassOptions) {
    const opt = EKLIEN_GLASS_OPTIONS.find((o) => o.id === id);
    if (opt) parts.push({ label: `${opt.name} — $${opt.usdPerM2} למ״ר`, usd: opt.usdPerM2 * chargeableM2, name: opt.name, count: r2(chargeableM2), unit: "מ״ר", unitUsd: opt.usdPerM2 });
  }

  const screens = Math.max(0, Math.floor(cfg.screens));
  if (screens && series.screen && !series.screen.included) {
    const quoted = series.kind === "sliding_door" && (cfg.screenUsd ?? 0) > 0;
    const each = quoted ? cfg.screenUsd! : series.kind === "casement" ? series.screen[cfg.product] ?? 0 : series.screen.window ?? 0;
    if (each) parts.push({ label: `${screens} רשתות × $${each}`, usd: screens * each, name: series.kind === "casement" ? "רשתות" : "רשתות נגררות", count: screens, unitUsd: each });
    if (each && series.kind === "sliding_door" && !quoted) review("screen:sliding-door");
  }
  if (series.kind !== "casement" && screenNeedsSolution(series, cfg)) confirm.push("הזכוכית תופסת את מסילת הרשת — יש לבחור רשת מתקפלת או נגללת, או לוותר על הרשת");
  if (cfg.blinds && EKLIEN_BLINDS.usdPerM2 > 0 && areaM2 > 0) {
    const each = EKLIEN_BLINDS.usdPerM2;
    parts.push({ label: `צילון — ${r2(areaM2)} מ״ר × $${each}`, usd: areaM2 * each, name: "צילון", count: r2(areaM2), unit: "מ״ר", unitUsd: each });
    confirm.push("צילון — לאשר עם הספק את הזיכוי על הזכוכית הרגילה ואת מרווח הזכוכית לצילון");
    const motors = Math.max(0, Math.floor(cfg.blindsMotors ?? 0));
    if (motors) {
      const m = eklienExtraUsd("blindsMotor");
      parts.push({ label: `${motors} מנועים לצילון × $${m}`, usd: motors * m, name: "מנוע לצילון", count: motors, unitUsd: m });
      review("extra:blindsMotor");
    }
  }
  if (cfg.extBlind && areaM2 > 0) {
    const each = eklienExtraUsd("extBlind");
    parts.push({ label: `מסך הצללה חיצוני — ${r2(areaM2)} מ״ר × $${each}`, usd: areaM2 * each, name: "מסך הצללה חיצוני", count: r2(areaM2), unit: "מ״ר", unitUsd: each });
    if (cfg.extBlindMotor) {
      const m = eklienExtraUsd("extBlindMotor");
      parts.push({ label: `הפעלה חשמלית למסך — $${m}`, usd: m, name: "הפעלה חשמלית למסך החיצוני", count: 1, unitUsd: m });
    }
  }
  if (cfg.foldingMesh && areaM2 > 0) {
    const each = eklienExtraUsd("foldingMesh");
    parts.push({ label: `רשת מתקפלת — ${r2(areaM2)} מ״ר × $${each}`, usd: areaM2 * each, name: "רשת מתקפלת", count: r2(areaM2), unit: "מ״ר", unitUsd: each });
  }
  if (cfg.retractableScreen && areaM2 > 0) {
    const perM2 = cfg.retractableScreen === "m2";
    const each = eklienExtraUsd(perM2 ? "retractM2" : "retractUnit");
    const count = perM2 ? r2(areaM2) : 1;
    parts.push({ label: `רשת נגללת לצד — ${count}${perM2 ? " מ״ר" : ""} × $${each}`, usd: count * each, name: "רשת נגללת לצד", count, ...(perM2 ? { unit: "מ״ר" } : {}), unitUsd: each });
    review(perM2 ? "extra:retractM2" : "extra:retractUnit");
  }
  const sashCount = series.kind === "casement" ? Math.max(0, Math.floor(cfg.operableSashes)) : Math.max(1, Math.floor(cfg.panels) || 1);
  const customIds = [...(cfg.handleId ? [cfg.handleId] : []), ...Object.keys(cfg.custom ?? {}).filter((id) => id !== cfg.handleId)];
  for (const id of customIds) {
    const opt = EKLIEN_CUSTOM_OPTIONS.find((o) => o.id === id);
    if (!opt || (opt.series.length && !opt.series.includes(series.id))) continue;
    const typed = Math.max(0, cfg.custom?.[id] ?? 0);
    if (id !== cfg.handleId && !typed && opt.status !== "required") continue;
    const count = opt.unit === "m2" ? r2(areaM2) : opt.unit === "sash" ? (typed || sashCount) : Math.max(1, typed);
    const unitLabel = opt.unit === "m2" ? "מ״ר" : opt.unit === "sash" ? "כנפיים" : undefined;
    if (opt.usd > 0 && count > 0) {
      parts.push({ label: `${opt.nameHe} — ${count}${unitLabel ? ` ${unitLabel}` : ""} × $${opt.usd}`, usd: count * opt.usd, name: opt.nameHe, count, ...(unitLabel ? { unit: unitLabel } : {}), unitUsd: opt.usd });
    }
    if (!opt.confirmed && opt.usd > 0) {
      const note = `${opt.nameHe} — מחיר שלא אושר כמחירון ספק`;
      if (!confirm.includes(note)) confirm.push(note);
    }
  }
  if (cfg.uv && !(cfg.extraUsd > 0)) confirm.push("הגנת UV — אין לה מחיר במחירון; יש להזין את התוספת לפי הצעת הספק");
  if (cfg.extraUsd > 0) parts.push({ label: cfg.extraNote || "תוספת ספק נוספת", usd: cfg.extraUsd, name: cfg.extraNote || "תוספת", count: 1, unitUsd: cfg.extraUsd });

  const unitUsd = r2(parts.reduce((s, p) => s + p.usd, 0));
  const unitCostIls = roundMoney(unitUsd * Math.max(0, cfg.usdToIls));
  const unitSellIls = Math.round(unitCostIls * (1 + Math.max(0, cfg.markupPercent) / 100));
  return {
    series,
    areaM2: r2(areaM2),
    chargeableM2: r2(chargeableM2),
    parts: parts.map((p) => ({ ...p, usd: r2(p.usd) })),
    unitUsd,
    unitCostIls,
    unitSellIls,
    unitProfitIls: roundMoney(unitSellIls - unitCostIls),
    confirm,
    ...(eklienSeriesPriced(series) ? {} : { unpriced: true }),
  };
}

/** Product type for the profile name the customer sees. */
export function eklienProductLabel(cfg: EklienLineConfig): string {
  const series = findEklienSeries(cfg.seriesId);
  if (!series) return "";
  if (series.kind === "sliding_door") return "דלת הזזה";
  if (series.kind === "sliding_window") return "חלון הזזה";
  if (cfg.product === "door") return cfg.operableSashes >= 2 ? "דלת ציר דו־כנפית" : "דלת ציר";
  return cfg.operableSashes === 0 ? "חלון קבוע" : "חלון ציר";
}

export function eklienProfileName(cfg: EklienLineConfig): string {
  const series = findEklienSeries(cfg.seriesId);
  return series ? `${eklienProductLabel(cfg)} · EKLIEN · ${series.name}` : "";
}

/** Customer-facing description of what was chosen (no prices). */
export function eklienDetails(cfg: EklienLineConfig): string {
  const series = findEklienSeries(cfg.seriesId);
  if (!series) return "";
  const glass = cfg.glassId === "standard" ? undefined : EKLIEN_GLASS.find((g) => g.id === cfg.glassId);
  const glassText = [
    `זכוכית ${cfg.blinds && cfg.blindsGlass ? cfg.blindsGlass : glass ? glass.name : series.standardGlass || "בידודית"}`,
    ...cfg.glassOptions.map((id) => EKLIEN_GLASS_OPTIONS.find((o) => o.id === id)?.name ?? ""),
    cfg.uv ? "הגנת UV" : "",
  ]
    .filter(Boolean)
    .join(", ");
  const title =
    series.kind === "casement"
      ? `${cfg.product === "door" ? "דלת ציר" : cfg.operableSashes === 0 ? "חלון קבוע" : "חלון ציר"} EKLIEN ${series.name} עם נתק תרמי${series.id === "AWR88" ? ", כנף ומשקוף במישור אחד" : ""}`
      : `${series.titleHe} EKLIEN ${series.name}`;
  const wall = series.specs.find((x) => x.label === "דופן פרופיל")?.value;
  const parts = [title, wall ? `דופן ${wall}` : "", glassText];
  if (series.kind === "casement") {
    if (cfg.operableSashes > 0) parts.push(`${cfg.operableSashes === 1 ? "כנף נפתחת אחת" : `${cfg.operableSashes} כנפיים נפתחות`}${cfg.product === "window" && cfg.tiltTurn ? " Tilt & Turn" : ""}, ${cfg.product === "door" ? "פרזול CMECH" : series.priceToConfirm ? "פרזול הסדרה" : "פרזול HOPO"}`);
    else parts.push("קבוע");
  } else {
    parts.push(`${cfg.panels} כנפיים`);
    if (cfg.liftSlide && !cfg.liftSlideSet) parts.push("מנגנון הרמה והזזה");
  }
  if (series.screen?.included) {
    if (hasIncludedScreen(series, cfg)) parts.push(series.screen.text);
  } else if (cfg.screens > 0 && series.screen) {
    const kind = series.kind === "casement" ? (cfg.product === "door" ? "רשת גלילה נסתרת" : "רשת נירוסטה קבועה") : series.screen.text;
    parts.push(cfg.screens > 1 ? `${cfg.screens} × ${kind}` : kind);
  }
  if (cfg.blinds) parts.push(`צילון בין הזכוכיות${cfg.blindsColor ? ` בגוון ${cfg.blindsColor}` : ""}${(cfg.blindsMotors ?? 0) > 0 ? " עם מנוע" : ""}`);
  if (cfg.extBlind) parts.push(cfg.extBlindMotor ? "מסך הצללה חיצוני חשמלי" : "מסך הצללה חיצוני");
  if (cfg.foldingMesh) parts.push("רשת מתקפלת");
  if (cfg.retractableScreen) parts.push("רשת נגללת לצד");
  if (cfg.cmech) parts.push("פרזול CMECH");
  for (const id of [...(cfg.handleId ? [cfg.handleId] : []), ...Object.keys(cfg.custom ?? {}).filter((k) => k !== cfg.handleId && (cfg.custom?.[k] ?? 0) > 0)]) {
    const opt = EKLIEN_CUSTOM_OPTIONS.find((o) => o.id === id);
    if (opt && (!opt.series.length || opt.series.includes(series.id))) parts.push(opt.model ? `${opt.nameHe} (${opt.model})` : opt.nameHe);
  }
  if (cfg.liftSlide && cfg.liftSlideSet) {
    const set = EKLIEN_LIFT_SLIDE_SETS.find((x) => x.id === cfg.liftSlideSet);
    const n = Math.max(1, Math.floor(cfg.liftSlideCount ?? 1));
    if (set) parts.push(set.id === "yihuijia-electric" ? `הזזה חשמלית${n > 1 ? ` ל-${n} כנפיים` : " לכנף אחת"}` : `הרמה והזזה ${set.name.split(" — ")[0]}${n > 1 ? `, ${n} ערכות` : ""}`);
  }
  return parts.filter((p) => p.trim()).join(" · ");
}

/**
 * The line with the calculator's result written in: EKLIEN profile name, per-unit selling price and
 * (while the estimator hasn't changed it) the details text. Returns the line unchanged when the size is missing.
 */
export function applyEklienToLine<L extends {
  widthCm: string;
  heightCm: string;
  profileId?: string;
  profileName?: string;
  unitPrice: string;
  manualUnitPrice?: string;
  priceBasis?: "per_m2" | "per_unit";
  details?: string;
  eklien?: EklienLineConfig;
}>(line: L, cfg: EklienLineConfig, parseNum: (s: string) => number): L {
  const quote = computeEklienQuote(cfg, parseNum(line.widthCm), parseNum(line.heightCm));
  const auto = eklienDetails(cfg);
  const details = !(line.details ?? "").trim() || line.details === line.eklien?.autoDetails ? auto : line.details;
  const next: L = {
    ...line,
    profileId: undefined,
    profileName: eklienProfileName(cfg),
    unitPrice: "0",
    priceBasis: "per_unit",
    details,
    eklien: { ...cfg, autoDetails: auto },
  };
  if (quote?.unpriced) {
    // No confirmed price: never keep the price of the series chosen before; one typed for this series stays.
    if (line.eklien?.seriesId !== cfg.seriesId) next.manualUnitPrice = "";
  } else if (quote && quote.areaM2 > 0) next.manualUnitPrice = String(quote.unitSellIls);
  return next;
}
