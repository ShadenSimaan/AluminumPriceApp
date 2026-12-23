// Which window / door shapes a price profile can make, so the item calculator draws the window as soon as the
// profile is chosen. The series table (profileSpec SERIES_INFO) gives each series its opening system and what it
// makes; it was checked against the makers' sites:
//   Klil 4300 / 4400 / 4500 / 5600 — hinged windows and doors (ציר, קיפ, דריי-קיפ)
//   Klil 1600 / 1700 / 7000 / 7300 / 7500 / 7600 / 7800 / 9000 / 9200 — sliding windows and doors
//   Klil 2600 — lift-and-slide doors (הרם-הזז) · 2000 / 4900 — hinged doors and fixed
//   Alumil M9660 — tilt & turn · S350 — sliding · S560 — sliding and lift & slide
import type { Profile } from "../types";
import type { FrameNode, PanelNode, RfqItem, RfqOpeningType } from "../rfq/types";
import { OPENING_TYPE_DEFS, makePanelFor, normalizeItemConfig, setPanelCount } from "../rfq/presets";
import { EKLEIN_ID } from "./manufacturers";
import { equalColumnsLayout, isSimpleColumns, mapPanels, newNodeId, newPanel, panelLeaves } from "../rfq/layout";
import { OPENING_LABELS, analyzeProfileName, seriesInfo, type OpeningSystem, type ProfileSpec } from "./profileSpec";

/** Simple structures the quick controls build; anything else is "custom" and is edited in the detailed editor. */
export type ShapeStructure = "plain" | "top_light" | "bottom_fixed";

export type WindowSuggestion = {
  /** Suitable shapes, best first. Empty when the product has no window drawing (pergola, railing, service…). */
  types: RfqOpeningType[];
  /** The product is not a window or door: the line is priced without a drawing. */
  noDrawing: boolean;
  /** Short Hebrew explanation, e.g. "סדרה 7300 (בלגי) · הזזה". */
  reason: string;
  /** The profile's name says window (חלון) or door (דלת) only: the height never swaps it for the other. */
  explicit?: "window" | "door";
  /** Number of sashes the profile names ("3 נתיבים", "כנף אחת", "שתי כנפיים"). */
  panels?: number;
  structure: ShapeStructure;
  shutter: boolean;
  screen: boolean;
};

const WINDOW_BY_OPENING: Record<OpeningSystem, RfqOpeningType[]> = {
  sliding: ["sliding_window", "fixed_window"],
  lift_slide: ["sliding_window", "fixed_window"],
  casement: ["casement_window", "tilt_turn_window", "top_hung_window", "fixed_window"],
  tilt_turn: ["tilt_turn_window", "casement_window", "top_hung_window", "fixed_window"],
  top_hung: ["top_hung_window", "fixed_window"],
  fixed: ["fixed_window"],
};

const DOOR_BY_OPENING: Record<OpeningSystem, RfqOpeningType[]> = {
  sliding: ["sliding_door"],
  lift_slide: ["sliding_door"],
  casement: ["hinged_door_single", "hinged_door_double"],
  tilt_turn: ["hinged_door_single", "hinged_door_double"],
  top_hung: [],
  fixed: [],
};

const DOOR_TYPES = new Set<RfqOpeningType>(["sliding_door", "hinged_door_single", "hinged_door_double"]);
export const isDoorType = (t: RfqOpeningType) => DOOR_TYPES.has(t);

function specOf(profile: Profile): Omit<ProfileSpec, "production"> {
  return profile.spec ?? analyzeProfileName(profile.name, profile.manufacturerId);
}

/** Shapes suitable for a price profile. Undefined when nothing is known about it (all shapes stay open). */
export function profileWindowSuggestion(profile: Profile | undefined): WindowSuggestion | undefined {
  if (!profile) return undefined;
  const spec = specOf(profile);
  const series = seriesInfo(spec.series);
  const shutter = spec.shutter !== "none";
  const screen = spec.screen;
  const extras = spec.extras ?? [];
  const structure: ShapeStructure = extras.includes("קבוע עליון") ? "top_light" : extras.includes("קבוע תחתון") ? "bottom_fixed" : "plain";
  const lanes = extras.map((e) => e.match(/^(\d)\s*נתיבים$/)?.[1]).find(Boolean);
  const reasonParts: string[] = [];
  if (spec.series) reasonParts.push(`סדרה ${spec.series}${series?.family ? ` (${series.family})` : ""}`);

  const base = { shutter, screen, structure };
  if (spec.category === "other") return undefined;
  if (["pergola", "railing", "service", "shutter_box"].includes(spec.category)) {
    return { ...base, types: [], noDrawing: true, reason: "מוצר ללא שרטוט חלון", structure: "plain" };
  }
  if (spec.category === "entrance_door") {
    return { ...base, types: ["hinged_door_single", "hinged_door_double"], noDrawing: false, reason: "דלת כניסה" };
  }

  const opening = spec.opening ?? series?.opening;
  if (!opening) return undefined;
  reasonParts.push(OPENING_LABELS[opening]);

  const makes = series?.makes ?? [];
  const saysWindow = /חלון/.test(profile.name);
  const saysDoor = /דלת/.test(profile.name);
  const explicit: WindowSuggestion["explicit"] = saysWindow && !saysDoor ? "window" : saysDoor && !saysWindow ? "door" : undefined;
  const wantsWindow = spec.category === "window" || spec.category === "window_door" || spec.category === "fixed";
  const wantsDoor = spec.category === "door" || spec.category === "window_door";
  let types: RfqOpeningType[] = [];
  if (spec.category === "fixed") types = ["fixed_window"];
  else {
    const windowTypes = WINDOW_BY_OPENING[opening];
    const doorTypes = DOOR_BY_OPENING[opening];
    // Lift-and-slide is a door system first; the rest lead with what the name says.
    if (opening === "lift_slide" && !wantsWindow) types = [...doorTypes, ...windowTypes];
    else if (wantsDoor && !wantsWindow) types = [...doorTypes, ...(makes.includes("window") ? windowTypes : [])];
    else types = [...windowTypes, ...(wantsDoor || makes.includes("door") ? doorTypes : [])];
    if (makes.includes("fixed") && !types.includes("fixed_window")) types.push("fixed_window");
  }
  if (extras.includes("שתי כנפיים") && types.includes("hinged_door_double")) {
    types = ["hinged_door_double", ...types.filter((t) => t !== "hinged_door_double")];
  }
  types = [...new Set(types)];
  // A window profile is priced as a window: door shapes would only be noise there (and the other way round).
  if (explicit === "window" && types.some((t) => !isDoorType(t))) types = types.filter((t) => !isDoorType(t));
  if (explicit === "door" && types.some(isDoorType)) types = types.filter((t) => isDoorType(t) || t === "fixed_window");

  let panels: number | undefined;
  // An EKLIEN three-track window with its own screen: two glass panels, the screen runs on the third track.
  if (lanes === "3" && screen && profile.manufacturerId === EKLEIN_ID) panels = 2;
  else if (lanes) panels = Number(lanes);
  else if (extras.includes("כנף אחת")) panels = 1;
  else if (extras.includes("שתי כנפיים") && (opening === "casement" || opening === "tilt_turn")) panels = 2;

  return { ...base, types, noDrawing: false, reason: reasonParts.join(" · "), ...(panels ? { panels } : {}), ...(explicit ? { explicit } : {}) };
}

/** The shape to draw for this profile at this height: a tall opening (≥ 2 m) of a system that makes doors becomes the door. */
export function preferredType(s: WindowSuggestion, heightCm: number): RfqOpeningType | null {
  if (!s.types.length) return null;
  const first = s.types[0];
  if (s.explicit) return first;
  if (heightCm >= 200 && !isDoorType(first)) {
    const door = first === "sliding_window" ? "sliding_door" : first === "casement_window" || first === "tilt_turn_window" ? "hinged_door_single" : null;
    if (door && s.types.includes(door)) return door;
  }
  if (heightCm > 0 && heightCm < 190 && isDoorType(first)) {
    const win = first === "sliding_door" ? "sliding_window" : "casement_window";
    if (s.types.includes(win)) return win;
  }
  return first;
}

// ---------- Quick shape controls ----------

/** The sashes side by side in the main row (fixed top / bottom lights excluded). */
function mainRow(layout: FrameNode): { panels: PanelNode[]; structure: ShapeStructure | "custom" } {
  if (isSimpleColumns(layout)) return { panels: panelLeaves(layout), structure: "plain" };
  if (layout.kind === "frameSplit" && layout.direction === "rows" && layout.children.length === 2) {
    const [a, b] = layout.children.map((c) => c.node);
    if (a.kind === "panel" && a.operation === "fixed" && isSimpleColumns(b)) return { panels: panelLeaves(b), structure: "top_light" };
    if (b.kind === "panel" && b.operation === "fixed" && isSimpleColumns(a)) return { panels: panelLeaves(a), structure: "bottom_fixed" };
  }
  return { panels: panelLeaves(layout), structure: "custom" };
}

export function shapeInfo(cfg: RfqItem): { structure: ShapeStructure | "custom"; count: number; minCount: number } {
  const row = mainRow(cfg.layout);
  return { structure: row.structure, count: row.panels.length, minCount: Math.max(1, OPENING_TYPE_DEFS[cfg.openingType].minPanels) };
}

/** Rebuild a simple shape: `count` sashes side by side, optionally under a fixed top light or over a fixed bottom panel. */
export function reshape(cfg: RfqItem, structure: ShapeStructure, count: number): RfqItem {
  const def = OPENING_TYPE_DEFS[cfg.openingType];
  if (cfg.openingType === "custom") return cfg;
  const n = Math.max(def.minPanels, 1, Math.floor(count));
  const row = mainRow(cfg.layout);
  let made = 0;
  const columns = equalColumnsLayout(row.panels, n, (i) => makePanelFor(def, i, n, row.panels.filter((p) => p.operation !== "fixed").length + made++));
  if (structure === "plain") return structure === row.structure ? setPanelCount(cfg, n) : normalizeItemConfig({ ...cfg, layout: columns });
  const fixed = newPanel("fixed");
  const layout: FrameNode = {
    kind: "frameSplit",
    id: newNodeId("s"),
    direction: "rows",
    children:
      structure === "top_light"
        ? [{ sizeCm: lightSize(cfg), node: fixed }, { sizeCm: null, node: columns }]
        : [{ sizeCm: null, node: columns }, { sizeCm: lightSize(cfg), node: fixed }],
  };
  return normalizeItemConfig({ ...cfg, layout });
}

/** A third of the height (at most 60 cm), or equal parts while the height is unknown. */
function lightSize(cfg: RfqItem): number | null {
  const h = cfg.heightCm;
  return h && h > 0 ? Math.round(Math.min(60, h / 3)) : null;
}

/** Mirror the opening: hinge sides and sliding directions swap left ↔ right. */
export function mirrorOpening(cfg: RfqItem): RfqItem {
  const flip = (s?: "left" | "right") => (s === "left" ? "right" : s === "right" ? "left" : s);
  const layout = mapPanels(cfg.layout, (p) => ({ ...p, hingeSide: flip(p.hingeSide), slideDirection: flip(p.slideDirection) }));
  return normalizeItemConfig({ ...cfg, layout, ...(cfg.activeLeaf ? { activeLeaf: flip(cfg.activeLeaf) } : {}) });
}

/** Shape the profile asks for (sash count, light, shutter / screen) on a freshly created configuration. */
export function applySuggestionToConfig(cfg: RfqItem, s: WindowSuggestion | undefined): RfqItem {
  if (!s || cfg.openingType === "custom") return cfg;
  let next = cfg;
  const def = OPENING_TYPE_DEFS[cfg.openingType];
  const wanted = s.panels && s.panels >= def.minPanels ? s.panels : shapeInfo(cfg).count;
  if (s.structure !== "plain" || wanted !== shapeInfo(cfg).count) next = reshape(next, s.structure, wanted);
  if (s.shutter) next = { ...next, shutter: "required" };
  if (s.screen) next = { ...next, insectScreen: "required" };
  return next;
}
