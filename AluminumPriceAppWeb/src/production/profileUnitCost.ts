// Expense of one square metre of each price-list profile: a 100 × 100 cm sample window of the profile is run
// through the project cost engine (cutting templates, series kg price, glass build-up, hardware rules,
// shutter / screen, manufacturing + installation), so the price list shows what 1 m² costs to make.
import type { Addon, LineItem, Profile } from "../types";
import { isWindowProduct } from "../quote/profileSpec";
import { DEFAULT_SHUTTER_MOTORS, withAutoMotor, type ShutterMotorSettings } from "../quote/shutterMotors";
import { newProject, type EffectiveCatalog } from "./catalog";
import { computeProject, type LineIssue } from "./compute";
import type { CostCategory } from "./estimates";
import { needsFor } from "./missingData";
import type { MissingNeed } from "./missingNeeds";
import type { CostingSettings } from "./types";

/** Side of the sample window, cm (100 × 100 = 1 m²). */
export const SAMPLE_SIDE_CM = 100;
/**
 * Cutting waste added to the net aluminium of the sample. One 1 m² window alone would buy whole 6 m bars;
 * in a real project the offcuts are shared between windows, so a typical allowance is used instead.
 */
export const SAMPLE_WASTE = 0.1;

export type UnitCostPart = { category: CostCategory; amount: number; estimated: number };

export type ProfileUnitCost = {
  /** Expense of the 1 m² sample, ₪ before VAT. */
  total: number;
  parts: UnitCostPart[];
  /** Part of the total that rests on estimated prices or quantities. */
  estimatedTotal: number;
  /** Price per m² minus expense, and its share of the price (null when the profile has no price). */
  profit: number;
  margin: number | null;
  templateName?: string;
  templateSuggested: boolean;
  series?: string;
  sashCount: number;
  glassName?: string;
  shutter: boolean;
  screen: boolean;
  /** Motor added to the sample (roller shutter with automatic motor). */
  motor?: string;
  /** The profile is not a window product (no cutting): only labour / add-ons are counted. */
  noCutting: boolean;
  issues: LineIssue[];
  /** Prices and data shared by all jobs that are missing for this profile (asked for in the pop-up). */
  needs: MissingNeed[];
};

const ORDER: CostCategory[] = ["aluminum", "glass", "hardware", "shutters", "screens", "labor"];

export function profileUnitCost(
  profile: Profile,
  settings: CostingSettings,
  catalog: EffectiveCatalog,
  profiles: Profile[],
  motors: ShutterMotorSettings = DEFAULT_SHUTTER_MOTORS,
  /** Add-ons of the price list: the motor a roller shutter gets automatically is taken from them. */
  globalAddons: Addon[] = []
): ProfileUnitCost {
  const side = String(SAMPLE_SIDE_CM);
  const addons = withAutoMotor([], globalAddons, profile, SAMPLE_SIDE_CM, SAMPLE_SIDE_CM, motors, () => "sample-motor");
  const item = {
    id: `sample-${profile.id}`,
    widthCm: side,
    heightCm: side,
    qty: "1",
    profileId: profile.id,
    profileName: profile.name,
    unitPrice: String(profile.unitPrice),
    addons,
    subtotal: 0,
  } as LineItem;
  const project = { ...newProject(item.id, settings), extraCosts: [] };
  const costing = computeProject({ items: [item], taxPercentText: "0" }, project, settings, catalog, profiles, motors);
  const line = costing.lines[0];

  // Aluminium: net cut length + waste allowance (not the whole bars a single window would buy).
  // With no cutting template the engine already estimated the aluminium from the opening area.
  const aluminum = line.pieces.length ? line.aluminumNetCost * (1 + SAMPLE_WASTE) : line.aluminumCost;
  // Same estimated share as the engine found (an unknown kg price or weight per metre).
  const estShare = line.aluminumCost > 0 ? Math.min(1, (line.estimated.aluminum ?? 0) / line.aluminumCost) : 0;
  const estAluminum = aluminum * estShare;

  const amounts: Record<CostCategory, number> = {
    aluminum,
    glass: line.glassCost,
    hardware: line.hardwareCost,
    shutters: line.shutterCost,
    screens: line.screenCost,
    labor: line.laborCost,
  };
  const parts = ORDER.map((category) => ({
    category,
    amount: amounts[category],
    estimated: Math.min(amounts[category], category === "aluminum" ? estAluminum : line.estimated[category] ?? 0),
  })).filter((p) => p.amount > 0);
  const total = parts.reduce((s, p) => s + p.amount, 0);
  const estimatedTotal = parts.reduce((s, p) => s + p.estimated, 0);
  const price = profile.unitPrice || 0;
  const motor = addons.find((a) => a.checked)?.sizedNote ?? addons.find((a) => a.checked)?.name;
  return {
    total,
    parts,
    estimatedTotal,
    profit: price - total,
    margin: price > 0 ? (price - total) / price : null,
    templateName: line.template?.name,
    templateSuggested: line.templateSuggested,
    series: line.series,
    sashCount: line.sashCount,
    glassName: line.glass[0]?.buildText || line.glassType?.name,
    shutter: line.shutter,
    screen: line.screen,
    motor,
    noCutting: Boolean(profile.spec && !isWindowProduct(profile.spec.category)),
    issues: line.issues,
    needs: needsFor("unitCost", costing.needs),
  };
}

/** Expense of 1 m² for every profile, by profile id. */
export function profileUnitCosts(
  profiles: Profile[],
  settings: CostingSettings,
  catalog: EffectiveCatalog,
  motors?: ShutterMotorSettings,
  globalAddons?: Addon[]
): Map<string, ProfileUnitCost> {
  const out = new Map<string, ProfileUnitCost>();
  for (const p of profiles) {
    try {
      out.set(p.id, profileUnitCost(p, settings, catalog, profiles, motors, globalAddons));
    } catch {
      // A broken template or formula must not take down the price list; the cell shows "—".
    }
  }
  return out;
}
