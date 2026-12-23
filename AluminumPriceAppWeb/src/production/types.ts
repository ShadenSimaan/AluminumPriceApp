// Production & costing data model (internal only — never part of a customer document).
//
// Two layers:
//  1. A bundled, read-only technical catalog (Kalil profiles, window/door templates with cutting and glass
//     formulas, accessories) imported from Alumin-Packer — see data/klilCatalog.json.
//  2. The user's editable layer (prices, glass types, custom/edited templates, hardware rules) stored in
//     AppState.production.settings. Per-quotation choices live in AppState.production.projects[quoteId].

import type { DivisionRules } from "./divisionRules";
import type { PreframeOrder } from "./preframeOrder";
import type { CutOverride } from "./cutShapes";
import type { MotorEdit } from "./motorOrder";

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
  /** Photo / drawing uploaded by the user (data URL); unset = the bundled Alumin-Packer drawing of the makat. */
  image?: string;
  /** Group inside the series (מסילות, כנפיים…); unset = derived from the name. */
  category?: string;
  notes?: string;
  /** Hidden from the profile lists (catalog profiles cannot be deleted — templates refer to them). */
  hidden?: boolean;
};

/** User edits of a bundled catalog profile; makat, series and id stay the catalog's. */
export type ProfileOverride = Partial<Pick<ProfileDef, "weightGm" | "stockLengthMm" | "name" | "supplier" | "image" | "category" | "notes" | "hidden">>;

/** A profile piece of a window template: cut length formula and pieces per window. */
export type TemplatePart = {
  profileId: string;
  label: string;
  /** Formula in mm, e.g. "L/2-14", "H-78". Variables: L, H, L1–L3, H1–H3. */
  eq: string;
  qty: number;
  /** Optional cut angle note (e.g. "45°"); printed on the cutting list when set. */
  angle?: string;
  /** Manual cutting shape (צורת חיתוך), overrides the Klil catalog. See cutShapes.ts. */
  cut?: CutOverride;
  /** Only for openings of this size (mm, both ends included), e.g. the top lock rod of a narrow sash. */
  when?: { L?: [number, number]; H?: [number, number] };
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
  /** Photo of the item (bundled path, e.g. /graziani/p11_966_416.jpg). */
  image?: string;
  /** Catalog section the item comes from. */
  section?: string;
  /** Group inside the series (גלגלים, סגרים…); unset = derived from the name. */
  category?: string;
  notes?: string;
  /** Hidden from the price list (catalog items cannot be deleted — hardware rules refer to them). */
  hidden?: boolean;
};

/** User edits of a bundled accessory (Klil / Graziani); id, makat and series stay the catalog's. */
export type AccessoryOverride = Partial<Pick<AccessoryDef, "name" | "supplier" | "unit" | "image" | "category" | "notes" | "hidden">>;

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
  /** Offered on supplier glass orders only — not listed on the customer quote's glass options page. */
  supplierOnly?: boolean;
};

/** Insulated glass build-up per profile series: outer pane – air gap – inner pane (mm). */
export type GlassConfig = {
  series: string;
  outerMm: number;
  /** 0 = single glass (no inner pane). */
  gapMm: number;
  innerMm: number;
  /** Pane thickness text when it is not a plain number, e.g. laminated "4+4" (overrides outerMm / innerMm). */
  outerThk?: string;
  innerThk?: string;
  note?: string;
  /**
   * Actual purchase price per m² of this build-up in clear glass (before VAT), from the glass factory.
   * Unset = priced from the glass price list (panes + insulated assembly).
   */
  pricePerM2?: number;
  /** Where the build-up comes from (series page, catalog, workshop practice). */
  source?: string;
  /** false = researched / proposed build-up that still needs checking with the supplier. */
  verified?: boolean;
};

/**
 * Glass purchase prices by pane (₪/m² before VAT). A build-up costs the sum of its panes, plus tempering,
 * the insulated-unit assembly (spacer + sealing), warm-edge spacer and argon when chosen. Coated or tinted
 * glass adds the difference between its glass type price and clear glass.
 */
export type GlassPriceList = {
  /** Clear float / laminated pane price by thickness ("4", "6", "4+4"…). */
  panes: Record<string, number>;
  temperedPerM2: number;
  insulatedPerM2: number;
  warmEdgePerM2: number;
  argonPerM2: number;
  /** false = default market estimates, not yet replaced by the factory price list. */
  verified: boolean;
};

export type ShutterUnit = "m2" | "width_m" | "height_m" | "unit";
export type ScreenUnit = "m2" | "unit";

/** Which windows a hardware rule applies to. */
export type OpeningKind = "sliding" | "casement" | "tilt_turn" | "top_hung" | "door" | "fixed";
export const OPENING_KINDS: OpeningKind[] = ["sliding", "casement", "tilt_turn", "top_hung", "door", "fixed"];

/**
 * How a hardware quantity is counted:
 * item = per window/door, sash = per opening sash or leaf, sash_perimeter_m = metres of sash perimeter,
 * frame_perimeter_m = metres of frame perimeter, glass_perimeter_m = metres around all glass panes
 * (glazing gaskets), extra_leaf = per leaf beyond the first (bottom bolt of a double door),
 * frame_width_m = metres of opening width (sill gasket), sash_height_m = metres of height of every sash.
 */
export type HardwareBasis = "item" | "sash" | "sash_perimeter_m" | "frame_perimeter_m" | "glass_perimeter_m" | "extra_leaf" | "frame_width_m" | "sash_height_m";

/**
 * When a hardware rule applies. Sizes in mm (a sash ≈ opening width ÷ sashes × opening height), both ends included;
 * screen = only with an insect screen, divided = only with / without mullions or transoms.
 */
export type HardwareWhen = {
  sashW?: [number, number];
  sashH?: [number, number];
  frameW?: [number, number];
  leaves?: [number, number];
  screen?: boolean;
  divided?: boolean;
};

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
  /** Only for glass of this total thickness range (mm), e.g. a glazing gasket for 14 mm insulated glass. */
  glassMm?: [number, number];
  /** Only for these sizes, e.g. the scissors of a sash 375–554 mm wide. */
  when?: HardwareWhen;
  /** Pieces counted per metre: round up to whole pieces per window. */
  whole?: boolean;
};

/** One glass pane: thickness ("4", "6", laminated "4+4"), glass type, tempered. */
export type GlassPane = { thickness: string; typeId: string; tempered?: boolean };

/** Glass build-up sent to the supplier: outer pane, then (insulated) air gap and inner pane. */
export type GlassBuild = {
  outer: GlassPane;
  gapMm?: number;
  inner?: GlassPane;
  spacer?: "aluminum" | "black" | "warm_edge";
  argon?: boolean;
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
  /** Version of the bundled series build-ups merged into glassConfigs (see glassRules.ts). */
  glassConfigsVersion?: number;
  glassPrices: GlassPriceList;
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
  /** Edits of catalog accessories (name, photo, unit, notes, hidden…), by accessory id. */
  accessoryOverrides: Record<string, AccessoryOverride>;
  hardwareRules: HardwareRule[];
  /** Version of the bundled rule set merged into hardwareRules (see graziani.ts). */
  hardwareRulesVersion?: number;
  /** Weight / bar-length corrections of catalog profiles. */
  profileOverrides: Record<string, ProfileOverride>;
  customProfiles: ProfileDef[];
  /** Edited copies of catalog templates (same id) and new templates. */
  customTemplates: TemplateDef[];
  /** Edited construction rules (divisionRules.ts) replacing the bundled ones of the same series. */
  divisionRules?: DivisionRules[];
};

// ---------- Per-quotation project ----------

export type ExtraCost = {
  id: string;
  name: string;
  amount: number;
  /** Counted although one of the job's pages prices the same thing (see orderCosts.ts coveredBy). */
  countAnyway?: boolean;
};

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
  /** Glass build-up of this line; unset = the series default with the line's glass type. */
  glassBuild?: GlassBuild;
  /**
   * Build the line's pieces, glass and beads from its drawing (mullions, transoms, glazing bars) with the series'
   * construction rules (drawingBuild.ts). Unset = on whenever the drawing has divisions and the series has rules;
   * false = cut by the template's formulas only.
   */
  fromDrawing?: boolean;
};

export type GlassOrderEdit = {
  widthMm?: number;
  heightMm?: number;
  qty?: number;
  glassTypeId?: string;
  config?: string;
  notes?: string;
  removed?: boolean;
  /** Build-up of this glass row only. */
  build?: GlassBuild;
};

export type ManualGlassRow = {
  id: string;
  /** Item the pane belongs to, when it was added for one. */
  lineId?: string;
  reference: string;
  location: string;
  widthMm: number;
  heightMm: number;
  qty: number;
  glassTypeId: string;
  config: string;
  notes: string;
  build?: GlassBuild;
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
  /** Profile order: paint / anodising colour, notes, bar-count corrections by makat key, extra bars. */
  profileColor: string;
  profileNotes: string;
  profileEdits: Record<string, { bars?: number; removed?: boolean }>;
  extraProfiles: ExtraProfileRow[];
  /** Items added by hand on the job's order pages (the + of the bottom bar); unset = none. */
  extraHardware?: ExtraHardwareRow[];
  extraMotors?: ExtraSizeRow[];
  extraBoxes?: ExtraSizeRow[];
  extraShutters?: ExtraSizeRow[];
  extraCuts?: ExtraCutRow[];
  /** Motor order: cable side, control, capacity / quantity corrections by row key (line id | add-on id), notes. */
  motorEdits: Record<string, MotorEdit>;
  motorNotes: string;
  /** Motor supplier of this job (ShutterMotorSettings.suppliers id); unset = the main price list. */
  motorSupplierId?: string;
  /** הזמנת פריקסטים: sizes typed by the user (or copied from the items), supplier, material and price per metre. */
  preframes: PreframeOrder;
  /**
   * Imported jobs: when enabled, the customer's costs view prices each supplier window at its real cost plus this
   * percentage (instead of the quote's selling prices).
   */
  customerMarkup?: { enabled: boolean; percent: number };
  /** מדידה בשטח, by line id (see jobItems.ts). */
  measurements?: Record<string, SiteMeasure>;
  extraWindows?: ExtraWindow[];
  /** Payments actually received from the customer for this job (analytics: received vs. approved value). */
  payments?: ProjectPayment[];
};

/** What was measured on site for one window (cm); an unset field is as in the quotation. */
export type SiteMeasure = {
  widthCm?: number;
  heightCm?: number;
  qty?: number;
  location?: string;
  /** Window name given on site. */
  reference?: string;
  /** Measured main parts of the window (columns left to right, or rows top to bottom); null = not measured. */
  sections?: (number | null)[];
  note?: string;
  /** Checked on site. */
  done?: boolean;
};

/** A window added on site, made like a window of the quotation (`like` = its line id); its size is its measurement. */
export type ExtraWindow = { id: string; like: string };

export type ProjectPayment = { id: string; date: number; amount: number; note: string };

/** A bar added by hand to the profile order (spare, a profile not in the templates). */
/** Hardware item added by hand: from the price list (accessoryId) or typed. */
export type ExtraHardwareRow = { id: string; accessoryId?: string; makat: string; name: string; series: string; supplier: string; qty: number; unitPrice: number };

/** Motor / shutter box / roller shutter added by hand: the finished size of the opening, box or shutter, in cm. */
export type ExtraSizeRow = { id: string; reference: string; location: string; widthCm: number; heightCm: number; qty: number };

/** Piece added by hand to the cutting plan. */
export type ExtraCutRow = { id: string; profileId?: string; makat: string; name: string; series: string; weightGm: number; lengthMm: number; count: number; note: string };

export type ExtraProfileRow = {
  id: string;
  makat: string;
  name: string;
  series: string;
  supplier: string;
  bars: number;
  stockMm: number;
  weightGm: number;
  /** Catalog profile the row was picked from; unset = typed by hand. */
  profileId?: string;
  /** Why the bar is added (spare, repair…); printed on the order. */
  note?: string;
};

// ---------- Glass orders to the glass factory (הזמנת זכוכית) ----------

export type GlassSupplierContact = {
  id: string;
  name: string;
  contact: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
};

/** Supplier orders whose suppliers are kept in that order's settings (glass has its own list, motors one supplier). */
export type SupplierKind = "profiles" | "hardware" | "preframes";

/** A supplier of profiles / hardware / pre-frames: who the order goes to and where it is sent on WhatsApp. */
export type OrderSupplier = GlassSupplierContact & { kind: SupplierKind };

export type GlassOrderStatus = "draft" | "sent" | "confirmed" | "supplied" | "cancelled";

/** One glass unit line sent to the factory (sizes are finished glass sizes, mm). */
export type GlassOrderLine = {
  id: string;
  /** The job's calculated row this line was copied from (GlassRow.key). */
  rowKey?: string;
  reference: string;
  location: string;
  series: string;
  openingLabel: string;
  widthMm: number;
  heightMm: number;
  qty: number;
  build: GlassBuild;
  notes: string;
  /** Agreed price per m² for this line; unset = price list / series build-up price. */
  pricePerM2?: number;
  /** Size came from a series rule or estimate and must be checked before production. */
  needsReview?: boolean;
};

export type GlassOrder = {
  id: string;
  number: number;
  /** Job (saved quotation) the order is for; unset = a stand-alone order. */
  quoteId?: string;
  customerName: string;
  /** Delivery site / project address. */
  site: string;
  supplierId?: string;
  supplierName: string;
  status: GlassOrderStatus;
  createdAt: number;
  updatedAt: number;
  /** Requested supply date (epoch ms). */
  requiredBy?: number;
  sentAt?: number;
  /** Factory order / confirmation number. */
  supplierRef: string;
  delivery: "pickup" | "delivery";
  notes: string;
  lines: GlassOrderLine[];
};

export type ProductionState = {
  settings: CostingSettings;
  projects: Record<string, ProjectRecord>;
  glassOrders: GlassOrder[];
  glassSuppliers: GlassSupplierContact[];
  /** Suppliers of the other orders, each listed in its order's settings. */
  orderSuppliers: OrderSupplier[];
  nextGlassOrderNumber: number;
};
