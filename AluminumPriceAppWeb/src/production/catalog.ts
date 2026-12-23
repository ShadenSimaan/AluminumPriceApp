/* eslint-disable @typescript-eslint/no-explicit-any -- saved settings from older versions are untyped */
import { emptyPreframeOrder, normalizePreframeOrder } from "./preframeOrder";
import seed from "./data/klilCatalog.json";
import type { CutOverride } from "./cutShapes";
import type {
  AccessoryDef,
  AccessoryOverride,
  CostingSettings,
  ExtraCost,
  GlassConfig,
  GlassOrder,
  GlassOrderLine,
  GlassPriceList,
  GlassSupplierContact,
  OrderSupplier,
  SupplierKind,
  GlassType,
  HardwareRule,
  HardwareWhen,
  KlilCatalog,
  ProductionState,
  ProfileDef,
  ProfileOverride,
  ProjectRecord,
  ExtraCutRow,
  ExtraHardwareRow,
  ExtraSizeRow, SiteMeasure,
  TemplateDef,
} from "./types";
import { OPENING_KINDS } from "./types";
import { templateKind } from "./matching";
import { setUploadedMakatImages } from "./profileImages";
import { KLIL_WEIGHT_CORRECTIONS, withKlilSystem } from "./klilSystem";
import { withAlumilSystem } from "./alumilSystem";
import { withCatalogTemplates } from "./catalogTemplates";
import { withPriceLists } from "./priceLists";
import type { LinkCatalog } from "../quote/profileSpec";
import { GRAZIANI_ACCESSORIES, GRAZIANI_RULES, HARDWARE_RULES_VERSION, LEGACY_RULE_ID } from "./graziani";
import { CATALOG_RULES } from "./catalogRules";
import { BUNDLED_GLASS_CONFIGS, DEFAULT_GLASS_PRICES, GLASS_CONFIGS_VERSION, findGlassConfig, glassConfigCode, normalizeBuild } from "./glassRules";

/**
 * Alumin-Packer export with the Klil professional-centre layer (klilSystem.ts), the Alumil catalogues (alumilSystem.ts)
 * and the accessories of the suppliers' price lists (priceLists.ts).
 */
export const KLIL_CATALOG = withPriceLists(withCatalogTemplates(withAlumilSystem(withKlilSystem(seed as KlilCatalog))));

/**
 * Corrections of errors in the Alumin-Packer data, applied under the user's own overrides. Only values the
 * data itself proves wrong are corrected; doubtful values are listed by the consistency scan (catalogScan.ts).
 * Weights published by Klil (checked against the section area) come first.
 */
export const PROFILE_CORRECTIONS: Record<string, { set: Partial<ProfileDef>; reason: string }> = {
  ...KLIL_WEIGHT_CORRECTIONS,
  // Makat 5922 (שתל למזוזה) is one Kalil profile: 209 g/m in series 7600; in 9000 the makat was typed as its weight.
  p626: { set: { weightGm: 209 }, reason: "משקל 5922 גרם/מ׳ הוקלד במקום המשקל — אותו מק״ט בסדרה 7600 שוקל 209 גרם/מ׳" },
};

export const DEFAULT_GLASS_TYPES: GlassType[] = [
  {
    id: "clear",
    name: "זכוכית שקופה",
    nameEn: "Clear Glass",
    pricePerM2: 140,
    description: "זכוכית המאפשרת כניסת אור טבעי, שקיפות גבוהה וראות טובה.",
    builtin: true,
  },
  {
    id: "anti_sun",
    name: "אנטי סאן",
    nameEn: "Anti-Sun",
    pricePerM2: 160,
    description: "זכוכית המסייעת בהפחתת חדירת חום מקרינת השמש ובצמצום הסנוור.",
    builtin: true,
  },
  {
    id: "low_e",
    name: "Low-E",
    nameEn: "Low-E",
    pricePerM2: 300,
    description: "זכוכית בעלת ציפוי מיוחד המשפר את הבידוד התרמי ומפחית את מעבר החום בין פנים המבנה לסביבה החיצונית.",
    builtin: true,
  },
  {
    id: "frosted",
    supplierOnly: true,
    name: "חלבית (סאטן)",
    nameEn: "Frosted / Satin",
    pricePerM2: 190,
    description: "זכוכית אטומה למבט ומעבירה אור — לחדרי רחצה ושירותים.",
    builtin: true,
  },
  {
    id: "grey",
    supplierOnly: true,
    name: "אפורה (כהה)",
    nameEn: "Grey Tinted",
    pricePerM2: 170,
    description: "זכוכית בגוון אפור המפחיתה סנוור.",
    builtin: true,
  },
  {
    id: "bronze",
    supplierOnly: true,
    name: "ברונזה",
    nameEn: "Bronze Tinted",
    pricePerM2: 170,
    description: "זכוכית בגוון ברונזה.",
    builtin: true,
  },
  {
    id: "reflective",
    supplierOnly: true,
    name: "רפלקטיבית",
    nameEn: "Reflective",
    pricePerM2: 220,
    description: "זכוכית מחזירת אור וחום, נראית כמראה מבחוץ.",
    builtin: true,
  },
];

export const DEFAULT_GLASS_CONFIGS: GlassConfig[] = BUNDLED_GLASS_CONFIGS;

/** Kalil purchase prices per kg, excluding VAT (supplied by the business). */
export const DEFAULT_KG_PRICES: Record<string, number> = {
  "2600": 48,
  "5600": 48,
  "7600": 48,
  "7800": 48,
  "4300": 33,
  "4400": 33,
  "4900": 33,
  "5300": 33,
  "7300": 33,
};

function acc(series: string, makat: string): AccessoryDef | undefined {
  return KLIL_CATALOG.accessories.find((a) => a.series === series && a.makat.replace(/\s+/g, "") === makat);
}

/**
 * Starting hardware rules built from Kalil part numbers found in Alumin-Packer. Quantities are
 * standard construction counts (4 corners per sash, 2 wheels per sliding sash …) and are marked
 * unverified until checked against the supplier; prices start empty.
 */
function seedRule(
  id: string,
  series: string,
  opening: HardwareRule["opening"],
  makat: string,
  basis: HardwareRule["basis"],
  qty: number,
  note?: string
): HardwareRule | null {
  const a = acc(series, makat);
  if (!a) return null;
  return { id, series, opening, accessoryId: a.id, makat: a.makat, name: a.name, supplier: a.supplier, basis, qty, verified: false, note };
}

const LEGACY_HARDWARE_RULES: HardwareRule[] = [
  // 7300 sliding
  seedRule("r7300-corner", "7300", "sliding", "7305", "sash", 4, "פינה לכל פינת כנף"),
  seedRule("r7300-wheel", "7300", "sliding", "1692", "sash", 2, "שני גלגלים לכנף הזזה"),
  seedRule("r7300-lock", "7300", "sliding", "1080", "item", 1, "סגר אחד לחלון — לאמת לפי רוחב ומספר כנפיים"),
  seedRule("r7300-brush", "7300", "sliding", "2511", "sash_perimeter_m", 1, "מברשת לפי היקף כנף (מ״א)"),
  seedRule("r7300-corner-d", "7300", "door", "7305", "sash", 4, "פינה לכל פינת כנף"),
  seedRule("r7300-wheel-d", "7300", "door", "1635", "sash", 2, "גלגל כפול לכנף דלת הזזה — לאמת"),
  seedRule("r7300-lock-d", "7300", "door", "1080", "item", 1),
  // 1700 sliding
  seedRule("r1700-wheels", "1700", "sliding", "1623", "sash", 1, "סט גלגלים לכנף"),
  seedRule("r1700-lock", "1700", "sliding", "1150", "item", 1, "סגר אחד לחלון — לאמת"),
  seedRule("r1700-brush", "1700", "sliding", "2503", "sash_perimeter_m", 1, "מברשת לפי היקף כנף (מ״א)"),
  // 4300 opening windows and doors
  seedRule("r4300-tt", "4300", "tilt_turn", "2022", "sash", 1, "מנגנון בסיסי לכנף"),
  seedRule("r4300-tt-hinge", "4300", "tilt_turn", "2027", "sash", 1),
  seedRule("r4300-tt-handle", "4300", "tilt_turn", "1046", "sash", 1),
  seedRule("r4300-tt-corner", "4300", "tilt_turn", "4315", "sash", 4),
  seedRule("r4300-cs-hinge", "4300", "casement", "1427", "sash", 1, "סט צירים לכנף"),
  seedRule("r4300-cs-handle", "4300", "casement", "1046", "sash", 1),
  seedRule("r4300-cs-corner", "4300", "casement", "4315", "sash", 4),
  seedRule("r4300-door-hinge", "4300", "door", "1427", "sash", 1, "סט צירים לכנף — לאמת משקל כנף"),
  seedRule("r4300-door-lock", "4300", "door", "4307", "item", 1),
  seedRule("r4300-door-cyl", "4300", "door", "1942", "item", 1, "צילינדר לפתיחה פנימה; לפתיחה החוצה 1943"),
  seedRule("r4300-door-corner", "4300", "door", "4315", "sash", 4),
].filter((r): r is HardwareRule => r !== null);

/** Bundled accessory rules: the Graziani set (with photos), plus the first defaults for series it lacks. */
export const DEFAULT_HARDWARE_RULES: HardwareRule[] = [
  ...LEGACY_HARDWARE_RULES.filter((r) => !LEGACY_RULE_ID.test(r.id)),
  ...GRAZIANI_RULES,
  ...CATALOG_RULES,
];

export const DEFAULT_COSTING_SETTINGS: CostingSettings = {
  glassTypes: DEFAULT_GLASS_TYPES,
  defaultGlassTypeId: "clear",
  glassConfigs: DEFAULT_GLASS_CONFIGS,
  glassConfigsVersion: GLASS_CONFIGS_VERSION,
  glassPrices: DEFAULT_GLASS_PRICES,
  kgPriceBySeries: DEFAULT_KG_PRICES,
  shutter: { price: 385, unit: "m2" },
  screen: { price: 0, unit: "m2" },
  labor: { manufacturingPerUnit: 0, manufacturingPerM2: 0, installationPerUnit: 0, installationPerM2: 0 },
  defaultExtraCosts: [
    { id: "transport", name: "הובלה", amount: 0 },
    { id: "misc", name: "חומרי עזר (סיליקון, ברגים, קצף)", amount: 0 },
  ],
  cutting: { stockLengthMm: 6000, kerfMm: 4, trimMm: 10, minReusableMm: 500 },
  accessoryPrices: {},
  customAccessories: [],
  accessoryOverrides: {},
  hardwareRules: DEFAULT_HARDWARE_RULES,
  hardwareRulesVersion: HARDWARE_RULES_VERSION,
  profileOverrides: {},
  customProfiles: [],
  customTemplates: [],
};

export function defaultProductionState(): ProductionState {
  return { settings: structuredClone(DEFAULT_COSTING_SETTINGS), projects: {}, glassOrders: [], glassSuppliers: [], orderSuppliers: [], nextGlassOrderNumber: 1 };
}

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === "number" ? v : Number(v);
  return isFinite(n) ? n : fallback;
};
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const arr = <T>(v: unknown, map: (x: any) => T | null): T[] =>
  Array.isArray(v) ? v.map(map).filter((x): x is T => x !== null) : [];
const rec = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});

const range = (v: unknown): [number, number] | undefined =>
  Array.isArray(v) && v.length === 2 && v.every((x) => isFinite(Number(x))) ? [Number(v[0]), Number(v[1])] : undefined;

function normalizeWhen(v: unknown): HardwareWhen | undefined {
  const w = rec(v);
  const out: HardwareWhen = {};
  for (const k of ["sashW", "sashH", "frameW", "leaves"] as const) if (range(w[k])) out[k] = range(w[k]);
  for (const k of ["screen", "divided"] as const) if (typeof w[k] === "boolean") out[k] = w[k];
  return Object.keys(out).length ? out : undefined;
}

function normalizeCutOverride(v: unknown): CutOverride | undefined {
  const c = rec(v);
  const out: CutOverride = {};
  for (const k of ["left", "right", "position", "note"] as const) if (str(c[k]).trim()) out[k] = str(c[k]).trim();
  if (c.axis === "L" || c.axis === "H") out.axis = c.axis;
  return Object.keys(out).length ? out : undefined;
}

function normalizeTemplate(t: any): TemplateDef | null {
  if (!t || typeof t !== "object" || !str(t.id)) return null;
  return {
    id: str(t.id),
    series: str(t.series),
    name: str(t.name),
    notes: str(t.notes),
    custom: true,
    parts: arr(t.parts, (p) =>
      p && str(p.profileId)
        ? {
            profileId: str(p.profileId),
            label: str(p.label),
            eq: str(p.eq),
            qty: num(p.qty),
            ...(str(p.angle) ? { angle: str(p.angle) } : {}),
            ...(normalizeCutOverride(p.cut) ? { cut: normalizeCutOverride(p.cut) } : {}),
            ...(range(p.when?.L) || range(p.when?.H) ? { when: { ...(range(p.when?.L) ? { L: range(p.when.L) } : {}), ...(range(p.when?.H) ? { H: range(p.when.H) } : {}) } } : {}),
          }
        : null
    ),
    glass: arr(t.glass, (g) => (g ? { label: str(g.label), eqW: str(g.eqW), eqH: str(g.eqH), qty: num(g.qty), note: str(g.note) } : null)),
  };
}

const extraCost = (c: any): ExtraCost | null => (c && str(c.id) ? { id: str(c.id), name: str(c.name), amount: num(c.amount), ...(c.countAnyway === true ? { countAnyway: true } : {}) } : null);

/**
 * Saved rules from before the Graziani set: the untouched first defaults (unverified, by id) are replaced
 * by the Graziani rules; the user's own and verified rules stay. Version 3 adds the catalogue rules of the series
 * that have none. Later loads keep the list as saved.
 */
function mergeBundledRules(saved: HardwareRule[], version: number): HardwareRule[] {
  if (version >= HARDWARE_RULES_VERSION) return saved;
  let out = saved;
  if (version < 2) {
    const kept = saved.filter((h) => !(LEGACY_RULE_ID.test(h.id) && !h.verified));
    out = [...kept, ...GRAZIANI_RULES.filter((g) => !kept.some((k) => k.id === g.id)).map((g) => ({ ...g }))];
  }
  // Version 2 saved the Graziani rules without their glass thickness: every gasket size was counted.
  out = out.map((h) => {
    const g = h.glassMm ? undefined : GRAZIANI_RULES.find((x) => x.id === h.id && x.makat === h.makat && x.glassMm);
    return g ? { ...h, glassMm: g.glassMm } : h;
  });
  // Version 3: the series of the manufacturers' catalogues, only where the user has no rules of their own.
  const own = new Set(out.flatMap((h) => (h.opening === "any" ? OPENING_KINDS.map((o) => `${h.series}|${o}`) : [`${h.series}|${h.opening}`])));
  return [...out, ...CATALOG_RULES.filter((r) => !own.has(`${r.series}|${r.opening}`)).map((r) => ({ ...r }))];
}

/**
 * Series build-ups added in a later version join the saved list once (series the user already has keep the
 * user's values, but get the researched source when they had none). Later loads keep the list as saved.
 */
function mergeBundledConfigs(saved: GlassConfig[], version: number): GlassConfig[] {
  if (version >= GLASS_CONFIGS_VERSION) return saved;
  const out = saved.map((g) => {
    const b = findGlassConfig(BUNDLED_GLASS_CONFIGS, g.series);
    return b && !g.source && b.source ? { ...g, source: b.source, ...(b.verified != null && g.verified == null ? { verified: b.verified } : {}) } : g;
  });
  for (const b of BUNDLED_GLASS_CONFIGS) if (!findGlassConfig(out, b.series)) out.push({ ...b });
  return out;
}

function normalizeGlassPrices(raw: unknown): GlassPriceList {
  const d = DEFAULT_GLASS_PRICES;
  const r = rec(raw);
  if (!raw) return structuredClone(d);
  const panes: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec(r.panes))) if (isFinite(Number(v)) && v !== "" && v != null) panes[k] = Number(v);
  return {
    panes: Object.keys(panes).length ? panes : { ...d.panes },
    temperedPerM2: num(r.temperedPerM2, d.temperedPerM2),
    insulatedPerM2: num(r.insulatedPerM2, d.insulatedPerM2),
    warmEdgePerM2: num(r.warmEdgePerM2, d.warmEdgePerM2),
    argonPerM2: num(r.argonPerM2, d.argonPerM2),
    verified: r.verified === true,
  };
}

export function normalizeCostingSettings(raw: unknown): CostingSettings {
  const d = DEFAULT_COSTING_SETTINGS;
  const r = rec(raw);
  const glassTypes = arr<GlassType>(r.glassTypes, (g) =>
    g && str(g.id) ? { ...g, id: str(g.id), name: str(g.name), pricePerM2: num(g.pricePerM2) } : null
  );
  const glassConfigs = arr<GlassConfig>(r.glassConfigs, (g) =>
    g && str(g.series)
      ? {
          series: str(g.series),
          outerMm: num(g.outerMm),
          gapMm: num(g.gapMm),
          innerMm: num(g.innerMm),
          ...(str(g.outerThk) ? { outerThk: str(g.outerThk) } : {}),
          ...(str(g.innerThk) ? { innerThk: str(g.innerThk) } : {}),
          note: str(g.note) || undefined,
          ...(num(g.pricePerM2) > 0 ? { pricePerM2: num(g.pricePerM2) } : {}),
          ...(str(g.source) ? { source: str(g.source) } : {}),
          ...(typeof g.verified === "boolean" ? { verified: g.verified } : {}),
        }
      : null
  );
  const kg: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec(r.kgPriceBySeries))) if (isFinite(Number(v))) kg[k] = Number(v);
  const savedRules = arr<HardwareRule>(r.hardwareRules, (h) =>
    h && str(h.id)
      ? {
          id: str(h.id),
          series: str(h.series, "*"),
          opening: (OPENING_KINDS as string[]).includes(h.opening) ? h.opening : "any",
          accessoryId: str(h.accessoryId) || undefined,
          makat: str(h.makat),
          name: str(h.name),
          supplier: str(h.supplier),
          basis: ["item", "sash", "sash_perimeter_m", "frame_perimeter_m", "glass_perimeter_m", "extra_leaf", "frame_width_m", "sash_height_m"].includes(h.basis) ? h.basis : "item",
          qty: num(h.qty),
          verified: h.verified === true,
          note: str(h.note) || undefined,
          ...(range(h.glassMm) ? { glassMm: range(h.glassMm) } : {}),
          ...(normalizeWhen(h.when) ? { when: normalizeWhen(h.when) } : {}),
          ...(h.whole === true ? { whole: true } : {}),
        }
      : null
  );
  const prices: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec(r.accessoryPrices))) if (isFinite(Number(v))) prices[k] = Number(v);
  const overrides: CostingSettings["profileOverrides"] = {};
  for (const [k, v] of Object.entries(rec(r.profileOverrides))) {
    const o = rec(v);
    overrides[k] = {
      ...(isFinite(Number(o.weightGm)) && o.weightGm != null ? { weightGm: Number(o.weightGm) } : {}),
      ...(isFinite(Number(o.stockLengthMm)) && o.stockLengthMm != null ? { stockLengthMm: Number(o.stockLengthMm) } : {}),
      ...profileExtras(o),
    };
  }
  const shutter = rec(r.shutter);
  const screen = rec(r.screen);
  const labor = rec(r.labor);
  const cutting = rec(r.cutting);
  return {
    // Built-in glass types added in later versions appear next to the saved ones.
    glassTypes: glassTypes.length
      ? [...glassTypes, ...d.glassTypes.filter((b) => !glassTypes.some((g) => g.id === b.id)).map((b) => ({ ...b }))]
      : structuredClone(d.glassTypes),
    defaultGlassTypeId: str(r.defaultGlassTypeId, d.defaultGlassTypeId),
    glassConfigs: raw && Array.isArray(r.glassConfigs) ? mergeBundledConfigs(glassConfigs, num(r.glassConfigsVersion)) : structuredClone(d.glassConfigs),
    glassConfigsVersion: GLASS_CONFIGS_VERSION,
    glassPrices: normalizeGlassPrices(r.glassPrices),
    kgPriceBySeries: raw && r.kgPriceBySeries ? kg : { ...d.kgPriceBySeries },
    shutter: {
      price: num(shutter.price, d.shutter.price),
      unit: ["m2", "width_m", "height_m", "unit"].includes(shutter.unit) ? shutter.unit : d.shutter.unit,
    },
    screen: { price: num(screen.price, d.screen.price), unit: screen.unit === "unit" ? "unit" : "m2" },
    labor: {
      manufacturingPerUnit: num(labor.manufacturingPerUnit),
      manufacturingPerM2: num(labor.manufacturingPerM2),
      installationPerUnit: num(labor.installationPerUnit),
      installationPerM2: num(labor.installationPerM2),
    },
    defaultExtraCosts: Array.isArray(r.defaultExtraCosts) ? arr(r.defaultExtraCosts, extraCost) : structuredClone(d.defaultExtraCosts),
    cutting: {
      stockLengthMm: num(cutting.stockLengthMm, d.cutting.stockLengthMm) || d.cutting.stockLengthMm,
      kerfMm: num(cutting.kerfMm, d.cutting.kerfMm),
      trimMm: num(cutting.trimMm, d.cutting.trimMm),
      minReusableMm: num(cutting.minReusableMm, d.cutting.minReusableMm),
    },
    accessoryPrices: prices,
    customAccessories: arr<AccessoryDef>(r.customAccessories, (a) =>
      a && str(a.id)
        ? {
            id: str(a.id),
            series: str(a.series),
            makat: str(a.makat),
            name: str(a.name),
            supplier: str(a.supplier),
            unit: str(a.unit) || undefined,
            section: str(a.section) || undefined,
            ...accessoryExtras(a),
          }
        : null
    ),
    accessoryOverrides: Object.fromEntries(
      Object.entries(rec(r.accessoryOverrides))
        .map(([k, v]) => [k, accessoryExtras(v)] as const)
        .filter(([, v]) => Object.keys(v).length > 0)
    ),
    hardwareRules: raw && Array.isArray(r.hardwareRules) ? mergeBundledRules(savedRules, num(r.hardwareRulesVersion)) : structuredClone(d.hardwareRules),
    hardwareRulesVersion: HARDWARE_RULES_VERSION,
    profileOverrides: overrides,
    customProfiles: arr<ProfileDef>(r.customProfiles, (p) =>
      p && str(p.id)
        ? {
            id: str(p.id),
            series: str(p.series),
            makat: str(p.makat),
            name: str(p.name),
            weightGm: num(p.weightGm),
            supplier: str(p.supplier, "קליל"),
            stockLengthMm: p.stockLengthMm ? num(p.stockLengthMm) : undefined,
            ...profileExtras(p),
          }
        : null
    ),
    customTemplates: arr(r.customTemplates, normalizeTemplate),
    // Edited construction rules: kept whole (they are only written by the rules editor), one per series.
    divisionRules: Array.isArray(r.divisionRules)
      ? (r.divisionRules as any[]).filter((x) => x && typeof x.series === "string" && Array.isArray(x.frameMakats))
      : undefined,
  };
}

/** Text fields of a profile (or of an override of a catalog profile) kept from saved data. */
function profileExtras(raw: any): ProfileOverride {
  const o = rec(raw);
  const out: ProfileOverride = {};
  if (typeof o.name === "string") out.name = o.name;
  if (typeof o.supplier === "string" && o.supplier) out.supplier = o.supplier;
  if (typeof o.image === "string" && /^(data:image\/|\/)/.test(o.image)) out.image = o.image;
  if (typeof o.category === "string" && o.category) out.category = o.category;
  if (typeof o.notes === "string" && o.notes) out.notes = o.notes;
  if (o.hidden === true) out.hidden = true;
  return out;
}

/** Editable text fields of an accessory (or of an override of a catalog accessory) kept from saved data. */
function accessoryExtras(raw: any): AccessoryOverride {
  const o = rec(raw);
  const out: AccessoryOverride = {};
  if (typeof o.name === "string" && o.name) out.name = o.name;
  if (typeof o.supplier === "string" && o.supplier) out.supplier = o.supplier;
  if (typeof o.unit === "string" && o.unit) out.unit = o.unit;
  if (typeof o.image === "string" && /^(data:image\/|\/)/.test(o.image)) out.image = o.image;
  if (typeof o.category === "string" && o.category) out.category = o.category;
  if (typeof o.notes === "string" && o.notes) out.notes = o.notes;
  if (o.hidden === true) out.hidden = true;
  return out;
}

/** Rows added by hand on the order pages; a list is kept only when it has rows. */
function extraRows(r: any): Pick<ProjectRecord, "extraHardware" | "extraMotors" | "extraBoxes" | "extraShutters" | "extraCuts"> {
  const size = (x: any): ExtraSizeRow | null =>
    x && str(x.id) ? { id: str(x.id), reference: str(x.reference), location: str(x.location), widthCm: num(x.widthCm), heightCm: num(x.heightCm), qty: num(x.qty, 1) } : null;
  const out = {
    extraHardware: arr(r.extraHardware, (x): ExtraHardwareRow | null =>
      x && str(x.id)
        ? { id: str(x.id), ...(str(x.accessoryId) ? { accessoryId: str(x.accessoryId) } : {}), makat: str(x.makat), name: str(x.name), series: str(x.series), supplier: str(x.supplier), qty: num(x.qty, 1), unitPrice: num(x.unitPrice) }
        : null
    ),
    extraMotors: arr(r.extraMotors, size),
    extraBoxes: arr(r.extraBoxes, size),
    extraShutters: arr(r.extraShutters, size),
    extraCuts: arr(r.extraCuts, (x): ExtraCutRow | null =>
      x && str(x.id)
        ? { id: str(x.id), ...(str(x.profileId) ? { profileId: str(x.profileId) } : {}), makat: str(x.makat), name: str(x.name), series: str(x.series), weightGm: num(x.weightGm), lengthMm: num(x.lengthMm), count: num(x.count, 1), note: str(x.note) }
        : null
    ),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v.length));
}

/** Site measurements and windows added on site; kept only when there are any. */
function siteData(r: any): Pick<ProjectRecord, "measurements" | "extraWindows"> {
  const size = (v: unknown) => (typeof v === "number" && isFinite(v) && v >= 0 ? v : undefined);
  const measurements: Record<string, SiteMeasure> = {};
  for (const [id, raw] of Object.entries(rec(r.measurements))) {
    const x = rec(raw);
    const m: SiteMeasure = {
      widthCm: size(x.widthCm),
      heightCm: size(x.heightCm),
      qty: size(x.qty),
      location: str(x.location) || undefined,
      reference: str(x.reference) || undefined,
      sections: Array.isArray(x.sections) ? x.sections.map((v: unknown) => size(v) ?? null) : undefined,
      note: str(x.note) || undefined,
      done: x.done === true || undefined,
    };
    const kept = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined));
    if (Object.keys(kept).length) measurements[id] = kept;
  }
  const extraWindows = arr(r.extraWindows, (x) => (x && str(x.id) && str(x.like) ? { id: str(x.id), like: str(x.like) } : null));
  return { ...(Object.keys(measurements).length ? { measurements } : {}), ...(extraWindows.length ? { extraWindows } : {}) };
}

function normalizeProject(quoteId: string, raw: any): ProjectRecord {
  const r = rec(raw);
  const lines: ProjectRecord["lines"] = {};
  for (const [k, v] of Object.entries(rec(r.lines))) {
    const l = rec(v);
    const vars: Record<string, number> = {};
    for (const [vk, vv] of Object.entries(rec(l.vars))) if (isFinite(Number(vv)) && vv !== "" && vv != null) vars[vk] = Number(vv);
    lines[k] = {
      ...(typeof l.templateId === "string" ? { templateId: l.templateId } : {}),
      ...(str(l.glassTypeId) ? { glassTypeId: str(l.glassTypeId) } : {}),
      ...(typeof l.shutter === "boolean" ? { shutter: l.shutter } : {}),
      ...(typeof l.screen === "boolean" ? { screen: l.screen } : {}),
      ...(Object.keys(vars).length ? { vars } : {}),
      ...(isFinite(Number(l.sashCount)) && l.sashCount != null ? { sashCount: Number(l.sashCount) } : {}),
      ...(isFinite(Number(l.laborOverride)) && l.laborOverride != null ? { laborOverride: Number(l.laborOverride) } : {}),
      ...(typeof l.fromDrawing === "boolean" ? { fromDrawing: l.fromDrawing } : {}),
      ...(normalizeBuild(l.glassBuild) ? { glassBuild: normalizeBuild(l.glassBuild) } : {}),
    };
  }
  return {
    quoteId,
    createdAt: num(r.createdAt, Date.now()),
    updatedAt: num(r.updatedAt, Date.now()),
    lines,
    glassEdits: rec(r.glassEdits) as ProjectRecord["glassEdits"],
    manualGlass: arr(r.manualGlass, (g) => (g && str(g.id) ? { ...g, widthMm: num(g.widthMm), heightMm: num(g.heightMm), qty: num(g.qty, 1) } : null)),
    hardwareEdits: rec(r.hardwareEdits) as ProjectRecord["hardwareEdits"],
    extraCosts: arr(r.extraCosts, extraCost),
    glassSupplier: str(r.glassSupplier),
    hardwareSupplier: str(r.hardwareSupplier),
    notes: str(r.notes),
    profileColor: str(r.profileColor),
    profileNotes: str(r.profileNotes),
    profileEdits: rec(r.profileEdits) as ProjectRecord["profileEdits"],
    motorEdits: rec(r.motorEdits) as ProjectRecord["motorEdits"],
    motorNotes: str(r.motorNotes),
    ...extraRows(r),
    ...siteData(r),
    ...(typeof r.motorSupplierId === "string" && r.motorSupplierId ? { motorSupplierId: r.motorSupplierId } : {}),
    preframes: normalizePreframeOrder(r.preframes),
    ...(Array.isArray(r.payments)
      ? {
          payments: arr(r.payments, (x) =>
            x && str(x.id) && isFinite(Number(x.amount)) ? { id: str(x.id), date: num(x.date, Date.now()), amount: Number(x.amount), note: str(x.note) } : null
          ),
        }
      : {}),
    ...(r.customerMarkup && typeof r.customerMarkup === "object"
      ? { customerMarkup: { enabled: Boolean(r.customerMarkup.enabled), percent: Math.max(0, num(r.customerMarkup.percent, 40)) } }
      : {}),
    extraProfiles: arr(r.extraProfiles, (x) =>
      x && str(x.id)
        ? { id: str(x.id), makat: str(x.makat), name: str(x.name), series: str(x.series), supplier: str(x.supplier, "קליל"), bars: num(x.bars, 1), stockMm: num(x.stockMm, 6000), weightGm: num(x.weightGm), ...(str(x.profileId) ? { profileId: str(x.profileId) } : {}), ...(str(x.note) ? { note: str(x.note) } : {}) }
        : null
    ),
  };
}

const GLASS_ORDER_STATUSES = ["draft", "sent", "confirmed", "supplied", "cancelled"] as const;

function normalizeGlassOrderLine(l: any): GlassOrderLine | null {
  if (!l || !str(l.id)) return null;
  const build = normalizeBuild(l.build) ?? { outer: { thickness: "4", typeId: "clear" } };
  return {
    id: str(l.id),
    ...(str(l.rowKey) ? { rowKey: str(l.rowKey) } : {}),
    reference: str(l.reference),
    location: str(l.location),
    series: str(l.series),
    openingLabel: str(l.openingLabel),
    widthMm: num(l.widthMm),
    heightMm: num(l.heightMm),
    qty: num(l.qty, 1),
    build,
    notes: str(l.notes),
    ...(num(l.pricePerM2) > 0 ? { pricePerM2: num(l.pricePerM2) } : {}),
    ...(l.needsReview ? { needsReview: true } : {}),
  };
}

export function normalizeGlassOrder(o: any): GlassOrder | null {
  if (!o || !str(o.id)) return null;
  return {
    id: str(o.id),
    number: num(o.number, 0),
    ...(str(o.quoteId) ? { quoteId: str(o.quoteId) } : {}),
    customerName: str(o.customerName),
    site: str(o.site),
    ...(str(o.supplierId) ? { supplierId: str(o.supplierId) } : {}),
    supplierName: str(o.supplierName),
    status: (GLASS_ORDER_STATUSES as readonly string[]).includes(o.status) ? o.status : "draft",
    createdAt: num(o.createdAt, Date.now()),
    updatedAt: num(o.updatedAt, Date.now()),
    ...(num(o.requiredBy) > 0 ? { requiredBy: num(o.requiredBy) } : {}),
    ...(num(o.sentAt) > 0 ? { sentAt: num(o.sentAt) } : {}),
    supplierRef: str(o.supplierRef),
    delivery: o.delivery === "pickup" ? "pickup" : "delivery",
    notes: str(o.notes),
    lines: arr(o.lines, normalizeGlassOrderLine),
  };
}

function normalizeGlassSupplier(s: any): GlassSupplierContact | null {
  if (!s || !str(s.id)) return null;
  return { id: str(s.id), name: str(s.name), contact: str(s.contact), phone: str(s.phone), email: str(s.email), address: str(s.address), notes: str(s.notes) };
}

function normalizeOrderSupplier(s: any): OrderSupplier | null {
  const base = normalizeGlassSupplier(s);
  if (!base || !["profiles", "hardware", "preframes"].includes(s.kind)) return null;
  return { ...base, kind: s.kind as SupplierKind };
}

export function normalizeProductionState(raw: unknown): ProductionState {
  const r = rec(raw);
  const projects: Record<string, ProjectRecord> = {};
  for (const [k, v] of Object.entries(rec(r.projects))) projects[k] = normalizeProject(k, v);
  const glassOrders = arr(r.glassOrders, normalizeGlassOrder);
  const maxNo = glassOrders.reduce((m, o) => Math.max(m, o.number), 0);
  return {
    settings: normalizeCostingSettings(raw ? r.settings : undefined),
    projects,
    glassOrders,
    glassSuppliers: arr(r.glassSuppliers, normalizeGlassSupplier),
    orderSuppliers: arr(r.orderSuppliers, normalizeOrderSupplier),
    nextGlassOrderNumber: Math.max(num(r.nextGlassOrderNumber, 1), maxNo + 1, 1),
  };
}

export function newProject(quoteId: string, settings: CostingSettings): ProjectRecord {
  const now = Date.now();
  return {
    quoteId,
    createdAt: now,
    updatedAt: now,
    lines: {},
    glassEdits: {},
    manualGlass: [],
    hardwareEdits: {},
    extraCosts: settings.defaultExtraCosts.map((c) => ({ ...c })),
    glassSupplier: "",
    hardwareSupplier: "",
    notes: "",
    profileColor: "",
    profileNotes: "",
    profileEdits: {},
    extraProfiles: [],
    motorEdits: {},
    motorNotes: "",
    preframes: emptyPreframeOrder(),
  };
}

// ---------- Effective catalog (bundled data + user layer) ----------

export type EffectiveCatalog = {
  profiles: Map<string, ProfileDef>;
  templates: TemplateDef[];
  templateById: Map<string, TemplateDef>;
  accessories: AccessoryDef[];
  accessoryById: Map<string, AccessoryDef>;
  series: string[];
};

export function effectiveCatalog(settings: CostingSettings, base: KlilCatalog = KLIL_CATALOG): EffectiveCatalog {
  const profiles = new Map<string, ProfileDef>();
  for (const p of base.profiles) {
    const fixed = PROFILE_CORRECTIONS[p.id] ? { ...p, ...PROFILE_CORRECTIONS[p.id].set } : p;
    const o = settings.profileOverrides[p.id];
    profiles.set(p.id, o ? { ...fixed, ...o } : fixed);
  }
  for (const p of settings.customProfiles) profiles.set(p.id, p);
  // Uploaded photos replace the bundled drawings everywhere the makat is shown (orders, cutting lists, PDFs).
  setUploadedMakatImages([...profiles.values()].filter((p) => p.image).map((p) => [p.makat, p.image!]));
  const customById = new Map(settings.customTemplates.map((t) => [t.id, t]));
  const templates = [
    ...base.templates.map((t) => customById.get(t.id) ?? t),
    ...settings.customTemplates.filter((t) => !base.templates.some((b) => b.id === t.id)),
  ];
  const accessories = [
    ...[...base.accessories, ...GRAZIANI_ACCESSORIES].map((a) => {
      const o = settings.accessoryOverrides?.[a.id];
      return o ? { ...a, ...o } : a;
    }),
    ...settings.customAccessories,
  ];
  const series = [
    ...new Set([
      ...base.series,
      ...settings.customProfiles.map((p) => p.series),
      ...settings.customTemplates.map((t) => t.series),
      ...Object.keys(settings.kgPriceBySeries),
    ]),
  ]
    .filter(Boolean);
  // Glass build-ups of real series (not "מעקה"), and S350 only once next to Alumin-Packer's "s350".
  for (const g of settings.glassConfigs) {
    if (/\d/.test(g.series) && !series.some((x) => x.toUpperCase() === g.series.toUpperCase())) series.push(g.series);
  }
  series.sort((a, b) => a.localeCompare(b, "he", { numeric: true }));
  return {
    profiles,
    templates,
    templateById: new Map(templates.map((t) => [t.id, t])),
    accessories,
    accessoryById: new Map(accessories.map((a) => [a.id, a])),
    series,
  };
}

/** Production templates in the shape the price-profile link needs. */
export function linkCatalog(settings: CostingSettings): LinkCatalog {
  const c = effectiveCatalog(settings);
  return { templateSeries: new Set(c.templates.map((t) => t.series)), templates: c.templates, kindOf: templateKind };
}

export function glassConfigText(cfg: GlassConfig | undefined): string {
  return cfg ? glassConfigCode(cfg) : "";
}

export function glassConfigFor(settings: CostingSettings, series: string): GlassConfig | undefined {
  return findGlassConfig(settings.glassConfigs, series);
}
