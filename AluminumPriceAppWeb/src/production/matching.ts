// Links a quotation line to a Kalil window/door template from the production catalog.
import type { LineItem } from "../types";
import type { RfqOpeningType } from "../rfq/types";
import { panelLeaves, resolveSizes } from "../rfq/layout";
import type { EffectiveCatalog } from "./catalog";
import { formulaSubVariables, normalizeFormula, type FormulaVars } from "./formula";
import type { OpeningKind, TemplateDef } from "./types";
import { isWindowProduct, type ProfileSpec } from "../quote/profileSpec";

/** Kalil sliding systems (everything else is an opening/hinged system). */
export const SLIDING_SERIES = new Set(["1700", "2600", "6000", "7000", "7300", "7600", "7800", "9000", "9200", "s350", "מונובלוקים"]);

/** Series named on the line: "7300 זכוכית ורשת" → 7300; series sheets such as "klil/4400" also count. */
export function lineSeries(item: Pick<LineItem, "profileName" | "seriesRefs" | "customerDescription" | "details">, known: string[]): string | undefined {
  const texts = [item.profileName, ...(item.seriesRefs ?? []), item.customerDescription, item.details].filter(Boolean) as string[];
  const knownLower = new Map(known.map((s) => [s.toLowerCase(), s]));
  for (const text of texts) {
    for (const m of text.matchAll(/(?:^|[^0-9a-z])([a-z]?\d{3,4})(?![0-9])/gi)) {
      const hit = knownLower.get(m[1].toLowerCase());
      if (hit) return hit;
    }
  }
  return undefined;
}

const KIND_BY_OPENING: Record<RfqOpeningType, OpeningKind | null> = {
  fixed_window: "fixed",
  sliding_window: "sliding",
  casement_window: "casement",
  tilt_turn_window: "tilt_turn",
  top_hung_window: "top_hung",
  sliding_door: "door",
  hinged_door_single: "door",
  hinged_door_double: "door",
  custom: null,
};

/** Opening kind as written in a template name. */
export function templateKind(t: Pick<TemplateDef, "name" | "series">): OpeningKind {
  const n = t.name;
  if (/דלת/.test(n)) return "door";
  if (/דר[יי]י?\s*-?\s*_?קי[פף]/.test(n)) return "tilt_turn";
  if (/קי[פף]/.test(n)) return "top_hung";
  if (/קבוע/.test(n) && !/כנ[פף]|פתיחה|הזזה|ציר/.test(n)) return "fixed";
  if (/הזזה|נתיב/.test(n) || SLIDING_SERIES.has(t.series)) return "sliding";
  return "casement";
}

const WORD_COUNTS: [RegExp, number][] = [
  [/כנף\s*אח(ת|ד)|כנף\s*1\b|1\s*כנ[פף]/, 1],
  [/שת(י|יי)\s*כנפ|2\s*-?\s*כנפ|כנפיים\s*2/, 2],
  [/שלוש\s*כנפ|3\s*-?\s*כנפ|כנפיים\s*3/, 3],
  [/ארבע\s*כנפ|4\s*-?\s*כנפ/, 4],
  [/6\s*-?\s*כנפ|שש\s*כנפ/, 6],
];

/** Opening sashes/leaves named in a template ("חלון 2 כנפיים" → 2). */
export function templateSashCount(t: Pick<TemplateDef, "name" | "series">): number {
  // The count written first wins: "חלון 2 כנפיים זכוכית כנף אחת רשת" has 2 glazed sashes.
  let best: { at: number; n: number } | null = null;
  for (const [re, n] of WORD_COUNTS) {
    const m = re.exec(t.name);
    if (m && (!best || m.index < best.at)) best = { at: m.index, n };
  }
  if (best) return best.n;
  const kind = templateKind(t);
  if (kind === "fixed") return 0;
  return kind === "sliding" ? 2 : 1;
}

export function lineKind(item: LineItem, template?: TemplateDef): OpeningKind | null {
  const fromDrawing = item.configuration ? KIND_BY_OPENING[item.configuration.openingType] : null;
  if (fromDrawing) return fromDrawing;
  return template ? templateKind(template) : null;
}

export function lineSashCount(item: LineItem, template?: TemplateDef): number {
  if (item.configuration) {
    const leaves = panelLeaves(item.configuration.layout);
    if (leaves.length) return leaves.filter((p) => p.operation !== "fixed").length;
  }
  return template ? templateSashCount(template) : 1;
}

export function lineHasScreen(item: LineItem): boolean {
  const cfg = item.configuration;
  if (cfg) {
    if (cfg.insectScreen === "required") return true;
    if (cfg.accessories.some((a) => a.kind === "insect_screen" && a.mode !== "excluded" && a.mode !== "unspecified")) return true;
  }
  return /רשת/.test(`${item.profileName ?? ""} ${item.customerDescription ?? ""} ${item.details ?? ""}`);
}

export function lineHasShutter(item: LineItem): boolean {
  const cfg = item.configuration;
  if (cfg) {
    if (cfg.shutter === "required") return true;
    if (cfg.shading.some((s) => s.type === "roller_shutter")) return true;
  }
  return /תריס/.test(`${item.profileName ?? ""} ${item.customerDescription ?? ""} ${item.details ?? ""}`);
}

/** Sub-dimensions (H1, L2…) the formulas of a template need. */
function subVariables(t: TemplateDef): (keyof FormulaVars)[] {
  const eqs = [...t.parts.map((p) => p.eq), ...t.glass.flatMap((g) => [g.eqW, g.eqH])];
  return [...new Set(eqs.flatMap((e) => formulaSubVariables(normalizeFormula(e).expr)))] as (keyof FormulaVars)[];
}

const TILT_TURN_ADDON = /דר[יי]+\s*-?\s*קי[פף]/;
/** The add-on "מנגנון דריי קיפ" of a hinged window. */
export const isTiltTurnAddon = (name: string): boolean => TILT_TURN_ADDON.test(name);
export const hasTiltTurnAddon = (item: Pick<LineItem, "addons">): boolean => (item.addons ?? []).some((a) => a.checked && isTiltTurnAddon(a.name));

export type TemplateSuggestion = { template: TemplateDef; score: number } | null;

/** Opening kind of a price profile (door / fixed / the system's opening). */
export function specKind(spec: ProfileSpec | undefined): OpeningKind | null {
  if (!spec || !isWindowProduct(spec.category)) return null;
  if (spec.category === "door") return "door";
  if (spec.category === "fixed" || spec.opening === "fixed") return "fixed";
  switch (spec.opening) {
    case "sliding":
    case "lift_slide":
      return "sliding";
    case "casement":
    case "tilt_turn":
    case "top_hung":
      return spec.opening;
    default:
      return null;
  }
}

/** Production series of a line: the price profile's link first, then the series written on the line. */
export function lineProductionSeries(
  item: Pick<LineItem, "profileName" | "seriesRefs" | "customerDescription" | "details">,
  known: string[],
  spec?: ProfileSpec
): string | undefined {
  // A series without cutting templates (7500, 2600, S560…) still sets the glass build-up and glass rule.
  return spec?.production.series ?? spec?.series ?? lineSeries(item, known);
}

/**
 * Best catalog template for a line: same series, same opening kind and sash count, screen if any.
 * When the line's price profile is linked to production templates, only those are considered.
 */
export function suggestTemplate(item: LineItem, catalog: EffectiveCatalog, spec?: ProfileSpec): TemplateSuggestion {
  const series = lineProductionSeries(item, catalog.series, spec);
  if (!series) return null;
  const linked = (spec?.production.templateIds ?? []).map((id) => catalog.templateById.get(id)).filter((t): t is TemplateDef => Boolean(t));
  const candidates = linked.length ? linked : catalog.templates.filter((t) => t.series === series);
  if (!candidates.length) return null;
  const own = lineKind(item) ?? specKind(spec);
  // A hinged window sold with the tilt-turn mechanism is cut and fitted as a tilt-turn window.
  const kind = own === "casement" && hasTiltTurnAddon(item) ? "tilt_turn" : own;
  const sashes = item.configuration ? lineSashCount(item) : null;
  const screen = spec ? spec.screen || lineHasScreen(item) : lineHasScreen(item);
  const text = `${item.profileName ?? ""} ${item.customerDescription ?? ""} ${item.details ?? ""}`;
  const divisions = layoutVars(item);
  let best: TemplateSuggestion = null;
  for (const t of candidates) {
    let score = 0;
    const tk = templateKind(t);
    if (kind) {
      if (tk === kind) score += 6;
      else if ((tk === "door") !== (kind === "door")) score -= 10;
      else score -= 3;
    } else if (tk === "door") score -= 2;
    if (sashes != null) score += templateSashCount(t) === sashes ? 3 : -1;
    if (/רשת/.test(t.name) === screen) score += 1;
    if (t.glass.length) score += 1;
    // A template divided into H1, H2… loses to an undivided one when the drawing has no such division.
    if (subVariables(t).some((v) => divisions[v] == null)) score -= 2;
    // Monoblock / shutter-box variants only when the line asks for a shutter.
    if (/מונובלוק|מ\.?\s?(10|20|30|40)\b/.test(t.name) && !/תריס|מונובלוק/.test(text)) score -= 2;
    if (!best || score > best.score) best = { template: t, score };
  }
  return best;
}

/**
 * Default sub-dimensions from the drawing: a top-level row split gives H1, H2… (top to bottom) and a
 * column split gives L1, L2… (left to right), in mm.
 */
export function layoutVars(item: LineItem): FormulaVars {
  const cfg = item.configuration;
  const out: FormulaVars = {};
  if (!cfg || cfg.widthCm == null || cfg.heightCm == null) return out;
  const root = cfg.layout;
  if (root.kind !== "frameSplit") return out;
  const total = root.direction === "rows" ? cfg.heightCm : cfg.widthCm;
  const { sizes } = resolveSizes(
    root.children.map((c) => c.sizeCm),
    total
  );
  sizes.slice(0, 9).forEach((cm, i) => {
    const key = `${root.direction === "rows" ? "H" : "L"}${i + 1}` as keyof FormulaVars;
    out[key] = Math.round(cm * 10);
  });
  return out;
}
