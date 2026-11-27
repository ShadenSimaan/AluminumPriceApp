// Production & costing data model (internal only — never part of a customer document).
//
// Two layers:
//  1. A bundled, read-only technical catalog (Kalil profiles, window/door templates with cutting and glass
//     formulas, accessories) imported from Alumin-Packer — see data/klilCatalog.json.
//  2. The user's editable layer (prices, glass types, custom/edited templates, hardware rules) stored in
//     AppState.production.settings. Per-quotation choices live in AppState.production.projects[quoteId].

/** One aluminium profile (מק״ט). Weight is grams per metre, as printed in the Kalil catalogs. */
export type ProfileDef = {
  id: string;
  series: string;
  makat: string;
  name: string;
  weightGm: number;
  supplier: string;
  /** Bar length the profile is bought in; unset = the general cutting setting. */
  stockLengthMm?: number;
};

/** A profile piece of a window template: cut length formula and pieces per window. */
export type TemplatePart = {
  profileId: string;
  label: string;
  /** Formula in mm, e.g. "L/2-14", "H-78". Variables: L, H, L1–L3, H1–H3. */
  eq: string;
  qty: number;
  /** Optional cut angle note (e.g. "45°"); printed on the cutting list when set. */
  angle?: string;
};

/** A glass pane of a template: actual cutting size formulas. */
export type TemplateGlass = {
  label: string;
  eqW: string;
  eqH: string;
  qty: number;
  note: string;
};

export type TemplateDef = {
  id: string;
  series: string;
  name: string;
  notes: string;
  parts: TemplatePart[];
  glass: TemplateGlass[];
  /** Set on templates the user created or edited. */
  custom?: boolean;
};

export type AccessoryDef = {
  id: string;
  series: string;
  makat: string;
  name: string;
  supplier: string;
  /** Unit for ordering and pricing, e.g. יח׳, סט, מ״א. */
  unit?: string;
};

export type KlilCatalog = {
  source: string;
  exportedAt: string;
  series: string[];
  profiles: ProfileDef[];
  templates: TemplateDef[];
  accessories: AccessoryDef[];
};

// ---------- Editable pricing & specifications ----------

export type GlassType = {
  id: string;
  name: string;
  nameEn?: string;
  /** Purchase price per m², excluding VAT. */
  pricePerM2: number;
  description?: string;
  builtin?: boolean;
};

/** Insulated glass build-up per profile series: outer pane – air gap – inner pane (mm). */
export type GlassConfig = {
  series: string;
  outerMm: number;
  gapMm: number;
  innerMm: number;
  note?: string;
};

export type ShutterUnit = "m2" | "width_m" | "height_m" | "unit";
export type ScreenUnit = "m2" | "unit";

/** Which windows a hardware rule applies to. */
export type OpeningKind = "sliding" | "casement" | "tilt_turn" | "top_hung" | "door" | "fixed";
export const OPENING_KINDS: OpeningKind[] = ["sliding", "casement", "tilt_turn", "top_hung", "door", "fixed"];

/**
 * How a hardware quantity is counted:
 * item = per window/door, sash = per opening sash or leaf, sash_perimeter_m = metres of sash perimeter,
 * frame_perimeter_m = metres of frame perimeter.
 */
export type HardwareBasis = "item" | "sash" | "sash_perimeter_m" | "frame_perimeter_m";

export type HardwareRule = {
  id: string;
  /** Profile series, or "*" for every series. */
  series: string;
  opening: OpeningKind | "any";
  accessoryId?: string;
  makat: string;
  name: string;
  supplier: string;
  basis: HardwareBasis;
  qty: number;
  /** false = default quantity that still needs checking against the supplier's catalog. */
  verified: boolean;
  note?: string;
};

export type CuttingSettings = {
  /** Standard bar length (Kalil bars are normally 6 m). */
  stockLengthMm: number;
  /** Saw blade width lost on every cut. */
  kerfMm: number;
  /** Removed from each end of a new bar before cutting. */
  trimMm: number;
  /** Offcuts at least this long are listed as reusable stock rather than waste. */
  minReusableMm: number;
};

export type CostingSettings = {
  glassTypes: GlassType[];
  defaultGlassTypeId: string;
  glassConfigs: GlassConfig[];
  /** Kalil purchase price per kg by series, excluding VAT. Missing series = price needed. */
  kgPriceBySeries: Record<string, number>;
  shutter: { price: number; unit: ShutterUnit };
  screen: { price: number; unit: ScreenUnit };
  labor: {
    manufacturingPerUnit: number;
    manufacturingPerM2: number;
    installationPerUnit: number;
    installationPerM2: number;
  };
  /** Default extra project costs (transport, crane, …) copied into each new project. */
  defaultExtraCosts: ExtraCost[];
  cutting: CuttingSettings;
  /** Purchase price per unit, by accessory id. */
  accessoryPrices: Record<string, number>;
  customAccessories: AccessoryDef[];
  hardwareRules: HardwareRule[];
  /** Weight / bar-length corrections of catalog profiles. */
  profileOverrides: Record<string, { weightGm?: number; stockLengthMm?: number }>;
  customProfiles: ProfileDef[];
  /** Edited copies of catalog templates (same id) and new templates. */
  customTemplates: TemplateDef[];
};

// ---------- Per-quotation project ----------

export type ExtraCost = { id: string; name: string; amount: number };

export type ProjectLine = {
  /** Window template; unset = suggested automatically. "" = no template (costed by hand). */
  templateId?: string;
  glassTypeId?: string;
  shutter?: boolean;
  screen?: boolean;
  /** Sub-dimensions used by the template formulas (mm), e.g. H1, L2. */
  vars?: Record<string, number>;
  /** Number of opening sashes/leaves; unset = derived from the drawing or the template name. */
  sashCount?: number;
  /** Manual cost replacing the computed manufacturing + installation for this line. */
  laborOverride?: number;
};

export type GlassOrderEdit = {
  widthMm?: number;
  heightMm?: number;
  qty?: number;
  glassTypeId?: string;
  config?: string;
  notes?: string;
  removed?: boolean;
};

export type ManualGlassRow = {
  id: string;
  reference: string;
  location: string;
  widthMm: number;
  heightMm: number;
  qty: number;
  glassTypeId: string;
  config: string;
  notes: string;
};

export type ProjectRecord = {
  quoteId: string;
  createdAt: number;
  updatedAt: number;
  lines: Record<string, ProjectLine>;
  glassEdits: Record<string, GlassOrderEdit>;
  manualGlass: ManualGlassRow[];
  /** Quantity / price corrections on the consolidated hardware order, by row key. */
  hardwareEdits: Record<string, { qty?: number; price?: number; removed?: boolean }>;
  extraCosts: ExtraCost[];
  glassSupplier: string;
  hardwareSupplier: string;
  notes: string;
};

export type ProductionState = {
  settings: CostingSettings;
  projects: Record<string, ProjectRecord>;
};
