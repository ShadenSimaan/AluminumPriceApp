/* eslint-disable @typescript-eslint/no-explicit-any -- saved settings from older versions are untyped */
import seed from "./data/klilCatalog.json";
import type {
  AccessoryDef,
  CostingSettings,
  ExtraCost,
  GlassConfig,
  GlassType,
  HardwareRule,
  KlilCatalog,
  ProductionState,
  ProfileDef,
  ProjectRecord,
  TemplateDef,
} from "./types";
import { OPENING_KINDS } from "./types";

export const KLIL_CATALOG = seed as KlilCatalog;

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
];

export const DEFAULT_GLASS_CONFIGS: GlassConfig[] = [
  { series: "1700", outerMm: 4, gapMm: 6, innerMm: 4 },
  { series: "7000", outerMm: 4, gapMm: 6, innerMm: 4 },
  { series: "7600", outerMm: 6, gapMm: 12, innerMm: 6 },
  { series: "7300", outerMm: 6, gapMm: 8, innerMm: 6 },
  { series: "5600", outerMm: 6, gapMm: 10, innerMm: 5, note: "הזכוכית 5 מ״מ בצד הפנימי" },
  { series: "4400", outerMm: 4, gapMm: 8, innerMm: 4 },
  { series: "4300", outerMm: 4, gapMm: 6, innerMm: 4 },
  { series: "4900", outerMm: 6, gapMm: 8, innerMm: 5, note: "5 מ״מ בצד הפנימי — לאמת" },
];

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

export const DEFAULT_HARDWARE_RULES: HardwareRule[] = [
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

export const DEFAULT_COSTING_SETTINGS: CostingSettings = {
  glassTypes: DEFAULT_GLASS_TYPES,
  defaultGlassTypeId: "clear",
  glassConfigs: DEFAULT_GLASS_CONFIGS,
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
  hardwareRules: DEFAULT_HARDWARE_RULES,
  profileOverrides: {},
  customProfiles: [],
  customTemplates: [],
};

export function defaultProductionState(): ProductionState {
  return { settings: structuredClone(DEFAULT_COSTING_SETTINGS), projects: {} };
}

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === "number" ? v : Number(v);
  return isFinite(n) ? n : fallback;
};
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const arr = <T>(v: unknown, map: (x: any) => T | null): T[] =>
  Array.isArray(v) ? v.map(map).filter((x): x is T => x !== null) : [];
const rec = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});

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
        ? { profileId: str(p.profileId), label: str(p.label), eq: str(p.eq), qty: num(p.qty), ...(str(p.angle) ? { angle: str(p.angle) } : {}) }
        : null
    ),
    glass: arr(t.glass, (g) => (g ? { label: str(g.label), eqW: str(g.eqW), eqH: str(g.eqH), qty: num(g.qty), note: str(g.note) } : null)),
  };
}

const extraCost = (c: any): ExtraCost | null => (c && str(c.id) ? { id: str(c.id), name: str(c.name), amount: num(c.amount) } : null);

export function normalizeCostingSettings(raw: unknown): CostingSettings {
  const d = DEFAULT_COSTING_SETTINGS;
  const r = rec(raw);
  const glassTypes = arr<GlassType>(r.glassTypes, (g) =>
    g && str(g.id) ? { ...g, id: str(g.id), name: str(g.name), pricePerM2: num(g.pricePerM2) } : null
  );
  const glassConfigs = arr<GlassConfig>(r.glassConfigs, (g) =>
    g && str(g.series) ? { series: str(g.series), outerMm: num(g.outerMm), gapMm: num(g.gapMm), innerMm: num(g.innerMm), note: str(g.note) || undefined } : null
  );
  const kg: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec(r.kgPriceBySeries))) if (isFinite(Number(v))) kg[k] = Number(v);
  const rules = arr<HardwareRule>(r.hardwareRules, (h) =>
    h && str(h.id)
      ? {
          id: str(h.id),
          series: str(h.series, "*"),
          opening: (OPENING_KINDS as string[]).includes(h.opening) ? h.opening : "any",
          accessoryId: str(h.accessoryId) || undefined,
          makat: str(h.makat),
          name: str(h.name),
          supplier: str(h.supplier),
          basis: ["item", "sash", "sash_perimeter_m", "frame_perimeter_m"].includes(h.basis) ? h.basis : "item",
          qty: num(h.qty),
          verified: h.verified === true,
          note: str(h.note) || undefined,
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
    };
  }
  const shutter = rec(r.shutter);
  const screen = rec(r.screen);
  const labor = rec(r.labor);
  const cutting = rec(r.cutting);
  return {
    glassTypes: glassTypes.length ? glassTypes : structuredClone(d.glassTypes),
    defaultGlassTypeId: str(r.defaultGlassTypeId, d.defaultGlassTypeId),
    glassConfigs: raw && Array.isArray(r.glassConfigs) ? glassConfigs : structuredClone(d.glassConfigs),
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
      a && str(a.id) ? { id: str(a.id), series: str(a.series), makat: str(a.makat), name: str(a.name), supplier: str(a.supplier), unit: str(a.unit) || undefined } : null
    ),
    hardwareRules: raw && Array.isArray(r.hardwareRules) ? rules : structuredClone(d.hardwareRules),
    profileOverrides: overrides,
    customProfiles: arr<ProfileDef>(r.customProfiles, (p) =>
      p && str(p.id)
        ? { id: str(p.id), series: str(p.series), makat: str(p.makat), name: str(p.name), weightGm: num(p.weightGm), supplier: str(p.supplier, "קליל"), stockLengthMm: p.stockLengthMm ? num(p.stockLengthMm) : undefined }
        : null
    ),
    customTemplates: arr(r.customTemplates, normalizeTemplate),
  };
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
  };
}

export function normalizeProductionState(raw: unknown): ProductionState {
  const r = rec(raw);
  const projects: Record<string, ProjectRecord> = {};
  for (const [k, v] of Object.entries(rec(r.projects))) projects[k] = normalizeProject(k, v);
  return { settings: normalizeCostingSettings(raw ? r.settings : undefined), projects };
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
    const o = settings.profileOverrides[p.id];
    profiles.set(p.id, o ? { ...p, ...o } : p);
  }
  for (const p of settings.customProfiles) profiles.set(p.id, p);
  const customById = new Map(settings.customTemplates.map((t) => [t.id, t]));
  const templates = [
    ...base.templates.map((t) => customById.get(t.id) ?? t),
    ...settings.customTemplates.filter((t) => !base.templates.some((b) => b.id === t.id)),
  ];
  const accessories = [...base.accessories, ...settings.customAccessories];
  const series = [
    ...new Set([
      ...base.series,
      ...settings.customProfiles.map((p) => p.series),
      ...settings.customTemplates.map((t) => t.series),
      ...Object.keys(settings.kgPriceBySeries),
      ...settings.glassConfigs.map((g) => g.series),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "he", { numeric: true }));
  return {
    profiles,
    templates,
    templateById: new Map(templates.map((t) => [t.id, t])),
    accessories,
    accessoryById: new Map(accessories.map((a) => [a.id, a])),
    series,
  };
}

export function glassConfigText(cfg: GlassConfig | undefined): string {
  return cfg ? `${cfg.outerMm}-${cfg.gapMm}-${cfg.innerMm}` : "";
}

export function glassConfigFor(settings: CostingSettings, series: string): GlassConfig | undefined {
  return settings.glassConfigs.find((g) => g.series === series);
}
