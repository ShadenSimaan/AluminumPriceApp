// FILE: src/types.ts
import type { RfqItem, RfqSettings, SupplierLineCost, SupplierRequest } from "./rfq/types";
import type { ShutterMotorSettings } from "./quote/shutterMotors";
import type { DiscountMode, PriceBasis } from "./quote/pricing";
import type { MarketCacheEntry, MarketLineInputs, MarketLineSnapshot, MarketSettings } from "./market/types";
import type { ProductionState } from "./production/types";
import type { ProfileSpec } from "./quote/profileSpec";
import type { EklienDefaults, EklienLineConfig } from "./quote/eklienPricing";
import type { EklienCatalogSettings } from "./quote/eklienOptions";

/** Document kind for PDF / saved file identity (priced documents only) */
export type DocumentType = "quote" | "payment_request";

/** Every kind of exported PDF; supplier RFQs live in their own collection and are never quotes. */
export type PdfDocumentKind = DocumentType | "supplier_rfq" | ProductionDocumentKind;

/** Internal production documents (never sent to the customer). */
export type ProductionDocumentKind = "site_measure" | "glass_order" | "hardware_order" | "profile_order" | "motor_order" | "preframe_order" | "box_order" | "shutter_order" | "cutting_list" | "cost_report" | "customer_costs";

export const PRODUCTION_DOCUMENT_LABELS: Record<ProductionDocumentKind, string> = {
  glass_order: "הזמנות זכוכית",
  hardware_order: "הזמנות פרזול",
  profile_order: "הזמנות פרופילים",
  motor_order: "הזמנות מנועים",
  preframe_order: "הזמנות פריקסטים",
  site_measure: "דפי מדידה",
  box_order: "הזמנות ארגזים",
  shutter_order: "הזמנות תריסים",
  cutting_list: "רשימות חיתוך",
  cost_report: "דוחות עלויות",
  customer_costs: "דוחות הוצאות ללקוח",
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  quote: "הצעת מחיר",
  payment_request: "חשבון עסקה",
};

export const SUPPLIER_RFQ_LABEL = "בקשה להצעת מחיר מספק";

export function documentTypeLabel(type: DocumentType | undefined): string {
  return DOCUMENT_TYPE_LABELS[type === "payment_request" ? "payment_request" : "quote"];
}

export function documentTypeFolderName(type: PdfDocumentKind | undefined): string {
  if (type === "supplier_rfq") return SUPPLIER_RFQ_LABEL;
  if (type && type in PRODUCTION_DOCUMENT_LABELS) return PRODUCTION_DOCUMENT_LABELS[type as ProductionDocumentKind];
  return documentTypeLabel(type as DocumentType | undefined);
}

/** A name that is safe as a single Windows folder name (no \ / : * ? " < > |, no trailing dots or spaces). */
export function safeFolderName(name: string): string {
  const printable = Array.from(name, (ch) => (ch.charCodeAt(0) < 32 ? "_" : ch)).join("");
  return printable
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/, "");
}

/**
 * Where an exported PDF goes, under the PDF base folder (Settings folder or the Desktop):
 * <document kind>/<year>/<group>. Each kind of PDF gets its own folder, and inside the year
 * the files are grouped by who they are for (customer for quotes, supplier for supplier orders,
 * quote + customer for internal production documents). An empty group is left out.
 */
export function pdfFolderSegments(type: PdfDocumentKind | undefined, year: number, group?: string): string[] {
  const segments = [documentTypeFolderName(type), String(year)];
  const groupFolder = safeFolderName(group ?? "");
  if (groupFolder) segments.push(groupFolder);
  return segments;
}

export function normalizeDocumentType(raw: unknown): DocumentType {
  return raw === "payment_request" ? "payment_request" : "quote";
}

export type Customer = {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  notes?: string;
  createdAt: number;
};

/** Aluminium system company whose profiles we sell (Alumil, קליל, EKLEIN, ...). */
export type Manufacturer = {
  id: string;
  name: string;
  /** Bundled path (/brand/...) or PNG data URL for user-added companies. */
  logoUrl?: string;
  website?: string;
  /** Shipped with the app; cannot be deleted. */
  builtin?: boolean;
};

export type Profile = {
  id: string;
  name: string;
  unitPrice: number; // price per m²
  /** Unset means no company is shown for this profile. */
  manufacturerId?: string;
  /** Structured description and production link (see quote/profileSpec.ts). Unset on old data. */
  spec?: ProfileSpec;
  /** Name as it was written before the price list was organized (kept for restore). */
  originalName?: string;
};

export type Addon = {
  id: string;
  name: string;
  price: string; // text input (per item)
  checked: boolean;
  /** Typed in for this line only (not in settings); shown as its own row under the line. */
  custom?: boolean;
  /** The price was typed for this line; a motor add-on is no longer re-priced from the window size. */
  priceManual?: boolean;
  /** Motor chosen for this line's size, e.g. "מנוע 60 ק״ג · תריס ~54 ק״ג" (motor add-ons). */
  sizedNote?: string;
  /** Line add-on created by the automatic motor (no motor add-on in the settings): priced by size like the others. */
  autoMotor?: boolean;
  /** Ticked by a configuration rule (quote/productConfig withAutoAddons); unticked again when the rule no longer holds. */
  autoRule?: "tilt_turn";
  /** צילון of a Klil / Alumil window (quote/blinds): `price` = ratePerM2 × the window's area. */
  blinds?: "manual" | "electric";
  ratePerM2?: number;
  /** Addition for the glass chosen for all the windows (quote/glassChange), priced per m² like the blinds. */
  glassUpgrade?: boolean;
  /** Unticked by hand on this line: the configuration rule does not tick it again. */
  manualOff?: boolean;
};

export type FreeFormAddition = {
  id: string;
  name: string;
  price: string; // text input
  qty: string; // text input
};

/** Shown in the profile column for free-form additions (quote table and PDF). */
export const ADDITION_PROFILE_LABEL = "תוספת";

export type LineItem = {
  id: string;
  widthCm: string; // text input
  heightCm: string; // text input
  qty: string; // text input
  profileId?: string;
  profileName?: string; // <-- חשוב בשביל ה-PDF והטבלה
  unitPrice: string; // from profile by default but editable (price per m²)
  /** When set, used as price per unit directly (no formula). Addons still added. */
  manualUnitPrice?: string;
  /** per_m2 is the legacy area rate. per_unit charges manualUnitPrice, or unitPrice, once per piece. */
  priceBasis?: PriceBasis;
  location?: string;
  details?: string;
  /** Customer-facing product name. Not a supplier cost. */
  customerDescription?: string;
  /** Same window model used by בקשה לספק, so the drawing stays consistent. */
  configuration?: RfqItem;
  /** Internal only: the drawing is a source image that was not converted into panels. */
  configurationNeedsReview?: boolean;
  /**
   * Estimator's explicit window/door series for this line (catalog keys such as "klil/4400").
   * Unset = recognised automatically; an empty list = this line has no series sheet.
   */
  seriesRefs?: string[];
  addons: Addon[];
  subtotal: number; // computed
  /** Set by jobItems() on a job's windows, never saved: the window's name (W-01), and a window added on site. */
  jobName?: string;
  jobExtra?: boolean;
  /** Internal market-price comparison (evidence snapshot). Never priced, never on the customer PDF. */
  marketCheck?: MarketLineSnapshot;
  /** Estimator inputs used only by the market comparison (screened area, confirmed model). */
  marketInputs?: MarketLineInputs;
  /** EKLIEN price-list selections, USD rate and internal markup. Never on the customer PDF. */
  eklien?: EklienLineConfig;
  /** The supplier's original price for this window (line converted from a supplier request). Internal only. */
  supplierCost?: SupplierLineCost;
};

/** Per-quotation choice of supplementary series sheets appended after the quotation. */
export type SeriesAppendixSettings = {
  enabled: boolean;
  /** Series keys the estimator removed from this quote; newly recognised series start selected. */
  excluded: string[];
  content: {
    photos: boolean;
    glass: boolean;
    colors: boolean;
    screens: boolean;
  };
};

export type Quote = {
  id: string;
  customerId: string;
  title: string; // mirrors document type label (legacy / display)
  /** quote = הצעת מחיר; payment_request = חשבון עסקה */
  documentType?: DocumentType;
  /** Running number for חשבון עסקה only; assigned on first save as that type */
  documentNumber?: number;
  date: number; // epoch ms
  customerPhone?: string;
  customerEmail?: string;
  notes?: string;
  profilesSignature?: string;
  items: LineItem[];
  freeFormAdditions?: FreeFormAddition[];
  taxPercent: number; // accepts 0.18 or 18
  /** Percent of the subtotal, taken before VAT. Empty/0 means no discount. */
  discountPercent?: number;
  /** Absent on quotes saved before final-price discounts existed (= percent). */
  discountMode?: DiscountMode;
  /** Final price the customer pays; before or including VAT per discountMode. */
  discountFinalPrice?: number;
  /** Agreed final price including VAT (מחיר מוסכם); absent = the calculated price. Items keep their calculated prices. */
  agreedPrice?: number;
  validityText?: string;
  paymentTerms?: string;
  installationTerms?: string;
  /** Running number for הצעת מחיר. Independent from חשבון עסקה. */
  quoteNumber?: number;
  showTotals?: boolean;
  /** When false, the PDF stops after the items table (no per-window drawings). */
  includeProductDetails?: boolean;
  /** Absent on quotes saved before series sheets existed (= off). */
  seriesAppendix?: SeriesAppendixSettings;
  /** Glass options explanation at the end of the PDF (absent = shown). */
  glassOptionsSection?: boolean;
  /** EKLIEN "קטלוג המוצרים שלך" / "אפשרויות שדרוג" at the end of the quotation (absent = both shown). */
  eklienCatalog?: EklienCatalogSettings;
  /** "Original Kalil hardware" note on the main page (absent = shown). */
  originalHardwareNote?: boolean;
  totals: { sub: number; tax: number; grand: number };
  /** Where the document stands with the customer (absent = draft). See quote/status.ts. */
  status?: "draft" | "sent" | "approved" | "rejected";
  /** When the status last changed (epoch ms); used for follow-ups and monthly figures. */
  statusChangedAt?: number;
  /** Name given in the office to tell quotations apart ("אפשרות קליל"); never on the customer's documents. */
  name?: string;
};

export type AppUIState = {
  tab: "home" | "jobHome" | "siteMeasure" | "boxOrders" | "shutterOrders" | "dashboard" | "quote" | "quotes" | "customers" | "customer" | "rfq" | "catalog" | "settings" | "production" | "glassOrders" | "profileOrders" | "hardwareOrders" | "motorOrders" | "preframeOrders" | "cuttingJobs" | "projects" | "analytics";
  /** Approved job open under עבודות ביצוע (its sections are the production / order tabs and בקשות לספק). */
  projectQuoteId?: string;
  /** Customer whose card (כרטיס לקוח) is open — the customer the user is working on. */
  customerId?: string;
  /** Saved quotation shown on the production / costing page. */
  productionQuoteId?: string;
  /** Glass order open on the הזמנת זכוכית page. */
  glassOrderId?: string;
  /** The glass settings view of the הזמנת זכוכית page is open. */
  glassSettings?: boolean;
  /** Job open on the profile / hardware order pages. */
  orderQuoteId?: string;
  /** The settings view of the profile / hardware order page is open. */
  orderSettings?: boolean;
  settingsOpen: boolean;
  profilesSettingsOpen: boolean;
};

export type AppCurrentState = {
  /** Saved quote this document updates; unset until first save (a customer can own many quotes) */
  quoteId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerNotes: string;
  title: string;
  documentType: DocumentType;
  /** Set when current doc is/was a numbered חשבון עסקה */
  documentNumber?: number;
  items: LineItem[];
  freeFormAdditions: FreeFormAddition[]; // תוספות חופשיות
  taxPercentText: string;
  discountPercentText: string;
  discountMode: DiscountMode;
  discountFinalText: string;
  /** Agreed final price including VAT (מחיר מוסכם); empty = the calculated price. */
  agreedPriceText?: string;
  validityText: string;
  paymentTerms: string;
  installationTerms: string;
  quoteNumber?: number;
  notes: string;
  /** When false, don't show or calculate overall totals (subtotal/מע״מ/grand) in UI & PDF box */
  showTotals: boolean;
  /** When false, omit שרטוט ומפרט pages that follow the items table in the PDF. */
  includeProductDetails: boolean;
  seriesAppendix: SeriesAppendixSettings;
  /** Glass options explanation at the end of the customer PDF. */
  glassOptionsSection: boolean;
  /** EKLIEN customer catalog and upgrades (absent = both shown). */
  eklienCatalog?: EklienCatalogSettings;
  /** "Original Kalil hardware" note on the main customer page. */
  originalHardwareNote: boolean;
};

/** Dimension unit for width/height (stored internally in cm) */
export type DimensionUnit = "cm" | "mm";

export type AppState = {
  customers: Customer[];
  quotes: Quote[];
  profiles: Profile[];
  manufacturers: Manufacturer[];
  addons: Addon[]; // Global addons that can be managed in settings
  current: AppCurrentState;
  ui: AppUIState;
  pdfSaveFolder?: string; // Custom folder path for PDF exports (optional, defaults to Desktop)
  dimensionUnit?: DimensionUnit; // ס״מ or מ״מ – display/input only; data always in cm
  /** Next serial for חשבון עסקה (increments when a new number is allocated) */
  nextPaymentRequestNumber?: number;
  /** Saved supplier requests for quotation (separate from priced quotes) */
  supplierRequests: SupplierRequest[];
  /** RFQ currently being edited (persisted so work survives restarts) */
  rfqDraft: SupplierRequest | null;
  /** Next serial for supplier RFQs; independent from payment-request numbering */
  nextSupplierRequestNumber: number;
  /** Next serial for הצעת מחיר */
  nextQuoteNumber: number;
  rfqSettings: RfqSettings;
  /** Endpoint + access token for בדיקת מחירי שוק (the provider key lives on that endpoint). */
  marketSettings: MarketSettings;
  /** Research reused across lines/quotations with the same normalized specification. */
  marketCache: Record<string, MarketCacheEntry>;
  /** Latest market-price check per profile (key = profile id), from הגדרות — ניהול פרופילים ותוספות. */
  profileMarket: Record<string, MarketLineSnapshot>;
  /** Internal project costing, supplier orders and cutting (never on customer documents). */
  production: ProductionState;
  /** Shutter motor sizes and prices; motor add-ons are priced from the window size. */
  shutterMotors: ShutterMotorSettings;
  /** Version of the profile → template linking rules last applied (see quote/profileSpec.ts). */
  profileLinkVersion?: number;
  /** Version of the window / door numbering this device's data was brought to (see quote/renumber.ts). Device only. */
  numberingVersion?: number;
  /** When the price list was first organized into structured profiles (epoch ms). Unset = not yet. */
  profilesOrganizedAt?: number;
  /** Default USD rate and internal markup for the EKLIEN price-list calculator. */
  eklienDefaults?: EklienDefaults;
  /** Version of the EKLIEN price-list series last added to the catalog (see quote/eklienCatalog.ts). */
  eklienCatalogVersion?: number;
};
