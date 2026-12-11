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
  liftSlideAvailable?: boolean;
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
];

/** Casement minimum chargeable area per unit. */
export const CASEMENT_MIN_M2 = { window: 1.5, door: 2.0 } as const;

export type EklienGlass = { id: string; group: string; name: string; usdPerM2: number };

/** Glass price list (USD per m²). The series price already includes its standard composition. */
export const EKLIEN_GLASS: EklienGlass[] = [
  { id: "ig-9-18", group: "זכוכית בידודית", name: "5+(9A–18A)+5", usdPerM2: 18 },
  { id: "ig-20-27", group: "זכוכית בידודית", name: "5+(20A–27A)+5", usdPerM2: 20 },
  { id: "ig-6-12-6", group: "זכוכית בידודית", name: "6+12A+6", usdPerM2: 18 },
  { id: "ig-6-24-6", group: "זכוכית בידודית", name: "6+24A+6", usdPerM2: 20 },
  { id: "triple", group: "זיגוג משולש", name: "5+12A+5+12A+5", usdPerM2: 27 },
  { id: "composite", group: "זכוכית משולבת", name: "5+A+5+PVB+5", usdPerM2: 37 },
  { id: "lam-5", group: "זכוכית שכבתית", name: "5+0.76PVB+5", usdPerM2: 25 },
  { id: "lam-6", group: "זכוכית שכבתית", name: "6+1.14PVB+6", usdPerM2: 32 },
  { id: "lam-8", group: "זכוכית שכבתית", name: "8+1.52PVB+8", usdPerM2: 42 },
];

export const EKLIEN_GLASS_OPTIONS = [
  { id: "lowE", name: "ציפוי Low-E (כסף יחיד)", usdPerM2: 5 },
  { id: "argon", name: "מילוי גז ארגון 95%", usdPerM2: 2 },
  { id: "frosted", name: "זכוכית חלבית (צד אחד)", usdPerM2: 2 },
] as const;

export type EklienGlassOptionId = (typeof EKLIEN_GLASS_OPTIONS)[number]["id"];

/** The price-list glass row of a series' standard composition (its price is already in the series rate). */
function standardGlassPrice(series: EklienSeries): number {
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
  /** USD per unit for lift-and-slide hardware (priced by the supplier on request). */
  liftSlideUsd: number;
  /** Any other supplier cost per unit, USD. */
  extraUsd: number;
  usdToIls: number;
  /** Internal markup on cost; never shown to the customer. */
  markupPercent: number;
  /** Details text last written by the calculator; replaced on change only while the estimator hasn't edited it. */
  autoDetails?: string;
};

export type EklienDefaults = { usdToIls: number; markupPercent: number };

export const DEFAULT_EKLIEN_DEFAULTS: EklienDefaults = { usdToIls: 3.7, markupPercent: 30 };

export function normalizeEklienDefaults(raw: unknown): EklienDefaults {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<EklienDefaults>;
  const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) && v >= 0 ? v : d);
  return {
    usdToIls: num(o.usdToIls, DEFAULT_EKLIEN_DEFAULTS.usdToIls) || DEFAULT_EKLIEN_DEFAULTS.usdToIls,
    markupPercent: num(o.markupPercent, DEFAULT_EKLIEN_DEFAULTS.markupPercent),
  };
}

export function findEklienSeries(id: string | undefined): EklienSeries | undefined {
  return EKLIEN_SERIES.find((s) => s.id === id);
}

/** A sensible starting series for the line's opening type. */
export function defaultEklienConfig(openingType: RfqOpeningType | undefined, defaults: EklienDefaults): EklienLineConfig {
  const door = openingType === "hinged_door_single" || openingType === "hinged_door_double";
  const seriesId =
    openingType === "sliding_door" ? "SLM2-118" : openingType === "sliding_window" ? "SWR110-3" : "AWR75";
  const series = findEklienSeries(seriesId)!;
  return {
    seriesId,
    product: door ? "door" : "window",
    panels: series.tracks ?? 2,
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

export type EklienCostPart = { label: string; usd: number };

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
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Supplier cost and selling price for one unit of the given size (cm). */
export function computeEklienQuote(cfg: EklienLineConfig, widthCm: number, heightCm: number): EklienQuote | null {
  const series = findEklienSeries(cfg.seriesId);
  if (!series) return null;
  const areaM2 = Math.max(0, widthCm) * Math.max(0, heightCm) / 10000;
  const parts: EklienCostPart[] = [];
  let chargeableM2: number;

  if (series.kind === "casement") {
    const min = CASEMENT_MIN_M2[cfg.product];
    chargeableM2 = Math.max(areaM2, min);
    parts.push({ label: `פרופיל ${series.name} — ${r2(chargeableM2)} מ״ר × $${series.usdPerM2}`, usd: chargeableM2 * series.usdPerM2 });
    const sashes = Math.max(0, Math.floor(cfg.operableSashes));
    if (sashes && series.operableSash) {
      const each = series.operableSash[cfg.product];
      parts.push({ label: `${sashes} כנפיים נפתחות × $${each} (${cfg.product === "door" ? "פרזול CMECH" : "פרזול HOPO"})`, usd: sashes * each });
    }
  } else {
    const panels = Math.max(1, Math.floor(cfg.panels) || 1);
    const perPanel = areaM2 / panels;
    chargeableM2 = Math.max(perPanel, series.minM2PerPanel ?? 0) * panels;
    parts.push({ label: `פרופיל ${series.name} — ${r2(chargeableM2)} מ״ר × $${series.usdPerM2}`, usd: chargeableM2 * series.usdPerM2 });
    if (cfg.liftSlide && cfg.liftSlideUsd > 0) parts.push({ label: "פרזול הרמה והזזה", usd: cfg.liftSlideUsd });
  }

  const glass = cfg.glassId === "standard" ? undefined : EKLIEN_GLASS.find((g) => g.id === cfg.glassId);
  if (glass) {
    const diff = Math.max(0, glass.usdPerM2 - standardGlassPrice(series));
    if (diff > 0) parts.push({ label: `זכוכית ${glass.name} — תוספת $${diff} למ״ר`, usd: diff * chargeableM2 });
  }
  for (const id of cfg.glassOptions) {
    const opt = EKLIEN_GLASS_OPTIONS.find((o) => o.id === id);
    if (opt) parts.push({ label: `${opt.name} — $${opt.usdPerM2} למ״ר`, usd: opt.usdPerM2 * chargeableM2 });
  }

  const screens = Math.max(0, Math.floor(cfg.screens));
  if (screens && series.screen && !series.screen.included) {
    const each = series.kind === "casement" ? series.screen[cfg.product] ?? 0 : series.screen.window ?? 0;
    if (each) parts.push({ label: `${screens} רשתות × $${each}`, usd: screens * each });
  }
  if (cfg.extraUsd > 0) parts.push({ label: "תוספת ספק נוספת", usd: cfg.extraUsd });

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
    `זכוכית ${glass ? glass.name : series.standardGlass}`,
    ...cfg.glassOptions.map((id) => EKLIEN_GLASS_OPTIONS.find((o) => o.id === id)?.name ?? ""),
  ]
    .filter(Boolean)
    .join(", ");
  const title =
    series.kind === "casement"
      ? `${cfg.product === "door" ? "דלת ציר" : cfg.operableSashes === 0 ? "חלון קבוע" : "חלון ציר"} EKLIEN ${series.name} עם נתק תרמי${series.id === "AWR88" ? ", כנף ומשקוף במישור אחד" : ""}`
      : `${series.titleHe} EKLIEN ${series.name}`;
  const parts = [title, `דופן ${series.specs[0]?.value ?? ""}`, glassText];
  if (series.kind === "casement") {
    if (cfg.operableSashes > 0) parts.push(`${cfg.operableSashes === 1 ? "כנף נפתחת אחת" : `${cfg.operableSashes} כנפיים נפתחות`}, ${cfg.product === "door" ? "פרזול CMECH" : "פרזול HOPO"}`);
    else parts.push("קבוע");
  } else {
    parts.push(`${cfg.panels} כנפיים`);
    if (cfg.liftSlide) parts.push("מנגנון הרמה והזזה");
  }
  if (series.screen?.included) parts.push(series.screen.text);
  else if (cfg.screens > 0 && series.screen) {
    const kind = series.kind === "casement" ? (cfg.product === "door" ? "רשת גלילה נסתרת" : "רשת נירוסטה קבועה") : series.screen.text;
    parts.push(cfg.screens > 1 ? `${cfg.screens} × ${kind}` : kind);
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
  if (quote && quote.areaM2 > 0) next.manualUnitPrice = String(quote.unitSellIls);
  return next;
}
