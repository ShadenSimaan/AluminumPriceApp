// One place that decides what a product line can be and what it needs, used by the step-by-step product picker,
// the item editor (add / edit / duplicate) and the window-list import:
//   manufacturer → opening group → series → configuration (shape · sashes · fixed light) → price-list variant.
// Everything offered comes from the price list (profiles and their spec): a series shows only the configurations
// its own profiles make, so nothing unsupported can be chosen.
import type { Addon, Profile } from "../types";
import type { RfqItem, RfqOpeningType } from "../rfq/types";
import { createRfqItem, OPENING_TYPE_DEFS } from "../rfq/presets";
import { panelLeaves } from "../rfq/layout";
import { analyzeProfileName, SHUTTER_LABELS, type ProfileSpec, type ShutterKind } from "./profileSpec";
import { isDoorType, profileWindowSuggestion, reshape, shapeInfo, type ShapeStructure } from "./profileWindow";

// ---------- Opening groups ----------

export type OpeningGroup = "sliding" | "casement" | "lift_slide" | "fixed" | "entrance_door" | "other";

export const OPENING_GROUPS: { id: OpeningGroup; label: string; hint: string }[] = [
  { id: "sliding", label: "הזזה", hint: "חלונות ודלתות הזזה" },
  { id: "casement", label: "פתיחה", hint: "ציר, קיפ ודרי-קיפ" },
  { id: "lift_slide", label: "הרם הזז", hint: "דלתות הרם-הזז" },
  { id: "fixed", label: "קבוע", hint: "חלון קבוע" },
  { id: "entrance_door", label: "דלת כניסה", hint: "דלתות כניסה" },
  { id: "other", label: "אחר", hint: "פרגולה, מעקה, ארגז, שירות" },
];

/** Profiles with no company are kept under their own key so they are never mixed into a maker. */
export const NO_MANUFACTURER = "__none__";

export function specOf(p: Profile): Omit<ProfileSpec, "production"> {
  return p.spec ?? analyzeProfileName(p.name, p.manufacturerId);
}

export function profileManufacturer(p: Profile): string {
  return p.manufacturerId || NO_MANUFACTURER;
}

export function profileGroup(p: Profile): OpeningGroup {
  const spec = specOf(p);
  if (spec.category === "entrance_door") return "entrance_door";
  if (["pergola", "railing", "service", "shutter_box", "other"].includes(spec.category)) return "other";
  if (spec.category === "fixed") return "fixed";
  const opening = spec.opening ?? profileWindowSuggestion(p)?.types[0];
  switch (opening) {
    case "sliding":
    case "sliding_window":
    case "sliding_door":
      return "sliding";
    case "lift_slide":
      return "lift_slide";
    case "casement":
    case "tilt_turn":
    case "top_hung":
    case "casement_window":
    case "tilt_turn_window":
    case "top_hung_window":
    case "hinged_door_single":
    case "hinged_door_double":
      return "casement";
    case "fixed":
    case "fixed_window":
      return "fixed";
    default:
      return "other";
  }
}

/** Series of a profile as sold ("" when the profile names none). */
export function profileSeries(p: Profile): string {
  return specOf(p).series?.trim() ?? "";
}

// ---------- Configurations ----------

export type ConfigOption = {
  key: string;
  type: RfqOpeningType;
  panels: number;
  structure: ShapeStructure;
  label: string;
  /** Price-list profiles that make this configuration (the variants: shutter, glass, screen…). */
  profileIds: string[];
};

const PANEL_WORDS: Record<number, string> = { 1: "כנף אחת", 2: "שתי כנפיים", 3: "3 כנפיים", 4: "4 כנפיים" };
const STRUCTURE_WORDS: Record<ShapeStructure, string> = { plain: "", top_light: "קבוע עליון", bottom_fixed: "קבוע תחתון" };

const TYPE_LABELS: Record<RfqOpeningType, string> = {
  fixed_window: "חלון קבוע",
  sliding_window: "חלון הזזה",
  casement_window: "חלון פתיחה",
  tilt_turn_window: "חלון דרי-קיפ",
  top_hung_window: "חלון קיפ",
  sliding_door: "דלת הזזה",
  hinged_door_single: "דלת פתיחה",
  hinged_door_double: "דלת פתיחה",
  custom: "אחר",
};

/** Sash counts a shape is offered with when the profile does not name one. */
function defaultCounts(type: RfqOpeningType): number[] {
  switch (type) {
    case "casement_window":
    case "tilt_turn_window":
      return [1, 2];
    case "sliding_window":
    case "sliding_door":
    case "hinged_door_double":
      return [2];
    default:
      return [1];
  }
}

export function configLabel(type: RfqOpeningType, panels: number, structure: ShapeStructure): string {
  const parts = [TYPE_LABELS[type]];
  if (type !== "fixed_window" && type !== "custom") {
    // Sliding sashes are counted as such; a double hinged door is named by its type.
    if (type === "hinged_door_double" || type === "hinged_door_single") parts.push(type === "hinged_door_double" ? "שתי כנפיים" : "כנף אחת");
    else parts.push(PANEL_WORDS[panels] ?? `${panels} כנפיים`);
  }
  if (STRUCTURE_WORDS[structure]) parts.push(`+ ${STRUCTURE_WORDS[structure]}`);
  return parts.join(" ");
}

/** The configurations a set of profiles (one series) makes, doors after windows, each with the profiles that make it. */
export function configOptions(profiles: Profile[]): ConfigOption[] {
  const byKey = new Map<string, ConfigOption>();
  for (const p of profiles) {
    const s = profileWindowSuggestion(p);
    if (!s || s.noDrawing) continue;
    for (const type of s.types) {
      if (type === "custom") continue;
      const min = Math.max(1, OPENING_TYPE_DEFS[type].minPanels);
      const counts = type === "hinged_door_double" || type === "hinged_door_single" || type === "fixed_window"
        ? [type === "hinged_door_double" ? 2 : 1]
        : s.panels && s.panels >= min
          ? [s.panels]
          : defaultCounts(type).filter((n) => n >= min);
      // A fixed light named by the profile applies to its opening sashes, not to a fixed window.
      const structure: ShapeStructure = type === "fixed_window" ? "plain" : s.structure;
      for (const panels of counts) {
        const key = `${type}:${panels}:${structure}`;
        const opt = byKey.get(key) ?? { key, type, panels, structure, label: configLabel(type, panels, structure), profileIds: [] };
        if (!opt.profileIds.includes(p.id)) opt.profileIds.push(p.id);
        byKey.set(key, opt);
      }
    }
  }
  const rank = (o: ConfigOption) => (isDoorType(o.type) ? 100 : 0) + (o.type === "fixed_window" ? 50 : 0) + o.panels + (o.structure === "plain" ? 0 : 5);
  return [...byKey.values()].sort((a, b) => rank(a) - rank(b));
}

/** Sample drawing of a configuration (tiles). */
const sampleCache = new Map<string, RfqItem>();
export function sampleConfiguration(opt: Pick<ConfigOption, "type" | "panels" | "structure">): RfqItem {
  const key = `${opt.type}:${opt.panels}:${opt.structure}`;
  let cfg = sampleCache.get(key);
  if (!cfg) {
    cfg = createRfqItem({ id: `sample-${key}`, openingType: opt.type, unit: "cm", reference: "" });
    const info = shapeInfo(cfg);
    if (opt.structure !== "plain" || info.count !== opt.panels) cfg = reshape(cfg, opt.structure, opt.panels);
    sampleCache.set(key, cfg);
  }
  return cfg;
}

/** The configuration the line's drawing matches, when it is one of the simple ones. */
export function configKeyOf(cfg: RfqItem | undefined): string | undefined {
  if (!cfg || cfg.openingType === "custom") return undefined;
  const info = shapeInfo(cfg);
  if (info.structure === "custom") return undefined;
  return `${cfg.openingType}:${info.count}:${info.structure}`;
}

// ---------- Variants (shutter and the rest of the price-list name) ----------

export function shutterOf(p: Profile): ShutterKind {
  return specOf(p).shutter ?? "none";
}

export function shutterLabel(kind: ShutterKind): string {
  return SHUTTER_LABELS[kind];
}

/** Shutter kinds offered by these profiles, "none" first. */
export function shutterChoices(profiles: Profile[]): ShutterKind[] {
  const order: ShutterKind[] = ["none", "roller", "louver_1200", "louver", "unspecified"];
  const have = new Set(profiles.map(shutterOf));
  return order.filter((k) => have.has(k));
}

// ---------- Automatic add-ons ----------

const DREIKIP_RE = /דר[יי]+\s*-?\s*קי[פף]|ציר\s*-?\s*נטוי/;

export function isDreikipAddon(name: string): boolean {
  return DREIKIP_RE.test(name);
}

/** The drawing has a sash that opens tilt-and-turn. */
export function hasTiltTurnSash(cfg: RfqItem | undefined): boolean {
  if (!cfg) return false;
  if (cfg.openingType === "tilt_turn_window") return true;
  return panelLeaves(cfg.layout).some((p) => p.operation === "tilt_turn");
}

/** The price of the profile already includes the tilt-and-turn hardware (a tilt-and-turn system, or named so). */
export function profileIncludesDreikip(p: Profile | undefined): boolean {
  if (!p) return false;
  const spec = specOf(p);
  return spec.opening === "tilt_turn" || DREIKIP_RE.test(p.name);
}

/**
 * Add-ons the configuration requires, ticked and unticked automatically:
 *  - the tilt-and-turn mechanism (מנגנון דרי-קיפ) when a sash opens tilt-and-turn and the profile price does not
 *    include it. Ticked by this rule it is marked `autoRule`; it is unticked again only while it still carries that
 *    mark, so a choice made by hand always stays. Never ticked twice (matched by id and by name).
 * Returns the same array when nothing changes.
 */
export function withAutoAddons(addons: Addon[], globalAddons: Addon[], cfg: RfqItem | undefined, profile: Profile | undefined): Addon[] {
  const global = globalAddons.find((a) => !a.custom && isDreikipAddon(a.name));
  if (!global) return addons;
  const current = addons.find((a) => a.id === global.id || a.name === global.name);
  const needed = hasTiltTurnSash(cfg) && !profileIncludesDreikip(profile);
  if (needed) {
    if (current?.checked || current?.manualOff) return addons;
    const next: Addon = { ...(current ?? global), id: global.id, name: global.name, checked: true, autoRule: "tilt_turn" };
    return [...addons.filter((a) => a !== current), next];
  }
  if (current?.checked && current.autoRule === "tilt_turn") {
    const next: Addon = { ...current, checked: false };
    delete next.autoRule;
    return addons.map((a) => (a === current ? next : a));
  }
  return addons;
}

/** An add-on ticked or unticked by hand: the automatic rule no longer changes it on this line. */
export function addonChangedByHand(a: Addon, checked: boolean): Addon {
  const next: Addon = { ...a, checked };
  delete next.autoRule;
  if (!checked && isDreikipAddon(a.name)) next.manualOff = true;
  else delete next.manualOff;
  return next;
}

// ---------- Import: profile from a series and an opening ----------

/**
 * The price-list profile a window-list row means when its text names a series ("7300", "M9660") rather than a
 * profile: the series' profiles that make the row's shape, narrowed by shutter (the row mentions תריס or not).
 * Returns the profile only when exactly one fits; `candidates` lists the fits otherwise (the row is ambiguous).
 */
export function findProfileFor(
  text: string,
  type: RfqOpeningType | undefined,
  profiles: Profile[],
  /** The whole row, read only for the shutter (sizes in it are never taken for a series). */
  rowText = text
): { profile?: Profile; candidates: Profile[] } {
  const words = text.toUpperCase().split(/[^0-9A-Z\u0590-\u05FF]+/).filter(Boolean);
  if (!words.length) return { candidates: [] };
  const inSeries = profiles.filter((p) => {
    const series = profileSeries(p).toUpperCase();
    return series !== "" && words.includes(series);
  });
  if (!inSeries.length) return { candidates: [] };
  const fits = type && type !== "custom" ? inSeries.filter((p) => profileWindowSuggestion(p)?.types.includes(type)) : inSeries;
  const pool = fits.length ? fits : inSeries;
  const wantsShutter = /תריס/.test(`${text} ${rowText}`);
  const byShutter = pool.filter((p) => (shutterOf(p) !== "none") === wantsShutter);
  const list = byShutter.length ? byShutter : pool;
  return list.length === 1 ? { profile: list[0], candidates: list } : { candidates: list };
}
