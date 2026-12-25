// Default app state and tolerant normalization of saved data (localStorage / Tauri data file).
/* eslint-disable @typescript-eslint/no-explicit-any -- saved data from older versions is untyped */
import { backfillSupplierCosts } from "./rfq/toCustomerQuote";
import { dedupeCatalog } from "./quote/dedupeCatalog";
import type { AppState, Profile, Quote } from "./types";
import { documentTypeLabel, normalizeDocumentType } from "./types";
import { DEFAULT_RFQ_SETTINGS, normalizeRfqSlice } from "./rfq/rfqState";
import { DEFAULT_MANUFACTURERS, normalizeManufacturers } from "./quote/manufacturers";
import { normalizeDiscountMode } from "./quote/pricing";
import { defaultSeriesAppendix, normalizeSeriesAppendix } from "./quote/series/settings";
import { DEFAULT_MARKET_SETTINGS, type MarketCacheEntry, type MarketLineSnapshot, type MarketSettings } from "./market/types";
import { defaultProductionState, linkCatalog, normalizeProductionState } from "./production/catalog";
import { DEFAULT_SHUTTER_MOTORS, normalizeShutterMotors } from "./quote/shutterMotors";
import { applyEklienSettings, DEFAULT_EKLIEN_DEFAULTS, normalizeEklienDefaults } from "./quote/eklienPricing";
import { EKLIEN_CATALOG_VERSION, missingEklienProfiles } from "./quote/eklienCatalog";
import { normalizeEklienCatalogSettings } from "./quote/eklienOptions";
import { PROFILE_LINK_VERSION, organizeProfiles, relinkProfiles } from "./quote/profileSpec";

export function uuid() {
  if ((crypto as any)?.randomUUID) return crypto.randomUUID();
  const buf = new Uint8Array(16);
  (crypto as any).getRandomValues?.(buf);
  buf[6] = (buf[6] & 0x0f) | 0x40;
  buf[8] = (buf[8] & 0x3f) | 0x80;
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return [...buf].map(toHex).join("");
}

export const defaultProfiles: Profile[] = [
  { id: "profile-default-1", name: "1700 זכוכית ורשת", unitPrice: 1100 },
  { id: "profile-default-2", name: "1700 זכוכית ורשת ותריס אור", unitPrice: 2200 },

  { id: "profile-default-3", name: "7300 זכוכית ורשת", unitPrice: 1800 },
  { id: "profile-default-4", name: "7300 זכוכית ורשת ותריס אור", unitPrice: 2600 },

  { id: "profile-default-5", name: "4300 זכוכית ורשת", unitPrice: 1100 },
  { id: "profile-default-6", name: "4300 זכוכית ורשת ותריס אור", unitPrice: 2300 },

  { id: "profile-default-7", name: "7600 זכוכית", unitPrice: 3000 },
  { id: "profile-default-8", name: "7600 זכוכית ותריס אור", unitPrice: 3800 },

  { id: "profile-default-9", name: "5600 כנף ורשת", unitPrice: 1700 },
  { id: "profile-default-10", name: "5600 כנף ורשת ותריס אור", unitPrice: 2700 },
];

export const defaultAddonsPreset = [
  { id: "addon-default-dreikip", name: "מנגנון דרי קיף", price: "650", checked: false },
  { id: "addon-default-somfy", name: "מנוע חשמלי סמפי/נייס", price: "800", checked: false },
  { id: "addon-default-chinese", name: "מנוע סיני", price: "300", checked: false },
];

/** ===== Default state ===== */
export const DEFAULT_STATE: AppState = {
  customers: [],
  quotes: [],
  profiles: [...defaultProfiles, ...missingEklienProfiles([], DEFAULT_EKLIEN_DEFAULTS)],
  eklienCatalogVersion: EKLIEN_CATALOG_VERSION,
  manufacturers: DEFAULT_MANUFACTURERS.map((m) => ({ ...m })),
  addons: defaultAddonsPreset.map((a) => ({ ...a })),
  current: {
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    customerNotes: "",
    title: "הצעת מחיר",
    documentType: "quote",
    documentNumber: undefined,
    items: [],
    freeFormAdditions: [],
    taxPercentText: "18",
    discountPercentText: "",
    discountMode: "percent",
    discountFinalText: "",
    validityText: "",
    paymentTerms: "",
    installationTerms: "",
    notes: "",
    showTotals: true,
    includeProductDetails: true,
    seriesAppendix: defaultSeriesAppendix(),
    glassOptionsSection: true,
    originalHardwareNote: true,
  },
  ui: { tab: "home", settingsOpen: false, profilesSettingsOpen: false },
  pdfSaveFolder: undefined,
  dimensionUnit: "cm",
  nextPaymentRequestNumber: 1,
  supplierRequests: [],
  rfqDraft: null,
  nextSupplierRequestNumber: 1,
  nextQuoteNumber: 1,
  rfqSettings: DEFAULT_RFQ_SETTINGS,
  marketSettings: { ...DEFAULT_MARKET_SETTINGS },
  marketCache: {},
  profileMarket: {},
  production: defaultProductionState(),
  shutterMotors: structuredClone(DEFAULT_SHUTTER_MOTORS),
};

function normalizeMarketSettings(raw: unknown): MarketSettings {
  const r = (raw ?? {}) as Partial<MarketSettings>;
  const endpointUrl = typeof r.endpointUrl === "string" ? r.endpointUrl : "";
  const accessToken = typeof r.accessToken === "string" ? r.accessToken : "";
  const apiKey = typeof r.apiKey === "string" ? r.apiKey : "";
  // Files saved before the direct connection existed keep using their configured server.
  const geminiApiKey = typeof r.geminiApiKey === "string" ? r.geminiApiKey : "";
  const mode =
    r.mode === "proxy" || r.mode === "direct" || r.mode === "gemini" ? r.mode : endpointUrl && accessToken && !apiKey ? "proxy" : "direct";
  return { mode, apiKey, endpointUrl, accessToken, geminiApiKey };
}

function normalizeMarketCache(raw: unknown): Record<string, MarketCacheEntry> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, MarketCacheEntry> = {};
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    if (v && typeof v === "object" && v.response && Array.isArray(v.response.evidence) && typeof v.response.retrievedAt === "string") {
      out[k] = v as MarketCacheEntry;
    }
  }
  return out;
}

function normalizeProfileMarket(raw: unknown): Record<string, MarketLineSnapshot> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, MarketLineSnapshot> = {};
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    if (v && typeof v === "object" && v.spec && Array.isArray(v.evidence) && typeof v.retrievedAt === "string") out[k] = v as MarketLineSnapshot;
  }
  return out;
}

/** ===== Normalize a raw object into valid AppState (for LS or data file) ===== */
export function normalizeState(obj: unknown): AppState {
  const o: Partial<AppState> =
    typeof obj === "object" && obj !== null ? (obj as Partial<AppState>) : {};
  const customers = Array.isArray(o.customers) ? o.customers : [];
  const quotesRaw = Array.isArray(o.quotes) ? o.quotes : [];
  const quotes: Quote[] = quotesRaw.map((q: any) => {
    const documentType = normalizeDocumentType(q?.documentType);
    const documentNumber =
      documentType === "payment_request" &&
      typeof q?.documentNumber === "number" &&
      isFinite(q.documentNumber) &&
      q.documentNumber > 0
        ? Math.floor(q.documentNumber)
        : undefined;
    return {
      ...q,
      documentType,
      documentNumber,
      title: q?.title || documentTypeLabel(documentType),
    };
  });
  const production = normalizeProductionState((o as any).production);
  const rawProfiles: Profile[] =
    Array.isArray(o.profiles) && o.profiles.length > 0 ? o.profiles : defaultProfiles;
  // First load after the update: read every free-text profile into fields and give it a consistent name
  // (the original text is kept in originalName). Later, new profiles only get fields; names stay as typed.
  const firstOrganize = typeof (o as any).profilesOrganizedAt !== "number";
  const organized = organizeProfiles(rawProfiles, linkCatalog(production.settings), { rename: firstOrganize });
  // Linking rules improved: re-link the templates of profiles the user has not confirmed, once.
  const profileLinkVersion = PROFILE_LINK_VERSION;
  const linked = (Number((o as any).profileLinkVersion) || 0) < PROFILE_LINK_VERSION ? relinkProfiles(organized, linkCatalog(production.settings)) : organized;
  // EKLIEN price-list series join the catalog once (a series deleted afterwards stays deleted).
  const eklienDefaults = normalizeEklienDefaults((o as any).eklienDefaults);
  applyEklienSettings(eklienDefaults);
  const eklienCatalogVersion = EKLIEN_CATALOG_VERSION;
  const profiles =
    (Number((o as any).eklienCatalogVersion) || 0) < EKLIEN_CATALOG_VERSION
      ? [...linked, ...missingEklienProfiles(linked, eklienDefaults, Number((o as any).eklienCatalogVersion) || 0)]
      : linked;
  const profilesOrganizedAt = firstOrganize ? Date.now() : (o as any).profilesOrganizedAt;
  const addons =
    Array.isArray(o.addons) && o.addons.length > 0
      ? o.addons
      : defaultAddonsPreset.map((a) => ({ ...a }));
  const currentRaw: any = o.current ?? {};
  const currentDocumentType = normalizeDocumentType(currentRaw.documentType);
  const currentDocumentNumber =
    typeof currentRaw.documentNumber === "number" &&
    isFinite(currentRaw.documentNumber) &&
    currentRaw.documentNumber > 0
      ? Math.floor(currentRaw.documentNumber)
      : undefined;
  const current = {
    quoteId:
      typeof currentRaw.quoteId === "string" && quotes.some((q) => q.id === currentRaw.quoteId)
        ? currentRaw.quoteId
        : undefined,
    customerName: String(currentRaw.customerName ?? ""),
    customerPhone: String(currentRaw.customerPhone ?? ""),
    customerEmail: String(currentRaw.customerEmail ?? ""),
    customerNotes: String(currentRaw.customerNotes ?? ""),
    title: String(currentRaw.title ?? documentTypeLabel(currentDocumentType)),
    documentType: currentDocumentType,
    documentNumber: currentDocumentNumber,
    items: Array.isArray(currentRaw.items) ? currentRaw.items : [],
    freeFormAdditions: Array.isArray(currentRaw.freeFormAdditions) ? currentRaw.freeFormAdditions : [],
    taxPercentText: String(currentRaw.taxPercentText ?? "18"),
    discountPercentText: String(currentRaw.discountPercentText ?? ""),
    discountMode: normalizeDiscountMode(currentRaw.discountMode),
    discountFinalText: String(currentRaw.discountFinalText ?? ""),
    ...(currentRaw.agreedPriceText ? { agreedPriceText: String(currentRaw.agreedPriceText) } : {}),
    validityText: String(currentRaw.validityText ?? ""),
    paymentTerms: String(currentRaw.paymentTerms ?? ""),
    installationTerms: String(currentRaw.installationTerms ?? ""),
    quoteNumber:
      typeof currentRaw.quoteNumber === "number" && currentRaw.quoteNumber > 0
        ? Math.floor(currentRaw.quoteNumber)
        : undefined,
    notes: String(currentRaw.notes ?? ""),
    showTotals: currentRaw.showTotals !== false,
    includeProductDetails: currentRaw.includeProductDetails !== false,
    seriesAppendix: normalizeSeriesAppendix(currentRaw.seriesAppendix),
    glassOptionsSection: currentRaw.glassOptionsSection !== false,
    ...(currentRaw.eklienCatalog ? { eklienCatalog: normalizeEklienCatalogSettings(currentRaw.eklienCatalog) } : {}),
    originalHardwareNote: currentRaw.originalHardwareNote !== false,
  };
  const uiRaw: any = o.ui ?? {};
  // Legacy "supplier_import" tab is gone — quotation prices are imported on בקשה לספק.
  const tab: AppState["ui"]["tab"] = ["home", "jobHome", "siteMeasure", "boxOrders", "shutterOrders", "dashboard", "customer", "quotes", "catalog", "settings", "production", "glassOrders", "profileOrders", "hardwareOrders", "motorOrders", "preframeOrders", "cuttingJobs", "projects", "analytics"].includes(uiRaw.tab) ? uiRaw.tab :
    uiRaw.tab === "customers" ? "customers" : uiRaw.tab === "rfq" || uiRaw.tab === "supplier_import" ? "rfq" : "quote";
  const ui = {
    tab,
    settingsOpen: Boolean(uiRaw.settingsOpen ?? false),
    profilesSettingsOpen: Boolean(uiRaw.profilesSettingsOpen ?? false),
    customerId: typeof uiRaw.customerId === "string" && customers.some((c) => c.id === uiRaw.customerId) ? uiRaw.customerId : undefined,
    productionQuoteId:
      typeof uiRaw.productionQuoteId === "string" && quotes.some((q) => q.id === uiRaw.productionQuoteId) ? uiRaw.productionQuoteId : undefined,
    glassOrderId:
      typeof uiRaw.glassOrderId === "string" && production.glassOrders.some((g) => g.id === uiRaw.glassOrderId) ? uiRaw.glassOrderId : undefined,
    glassSettings: uiRaw.glassSettings === true,
    orderQuoteId: typeof uiRaw.orderQuoteId === "string" && quotes.some((q) => q.id === uiRaw.orderQuoteId) ? uiRaw.orderQuoteId : undefined,
    orderSettings: uiRaw.orderSettings === true,
    projectQuoteId: typeof uiRaw.projectQuoteId === "string" && quotes.some((q) => q.id === uiRaw.projectQuoteId) ? uiRaw.projectQuoteId : undefined,
  };
  const pdfSaveFolder = typeof o.pdfSaveFolder === "string" ? o.pdfSaveFolder : undefined;
  const dimensionUnit = o.dimensionUnit === "mm" ? "mm" : "cm";

  const maxExistingNumber = quotes.reduce((max, q) => {
    const n = q.documentNumber;
    return typeof n === "number" && n > max ? n : max;
  }, 0);
  const storedNext =
    typeof o.nextPaymentRequestNumber === "number" &&
    isFinite(o.nextPaymentRequestNumber) &&
    o.nextPaymentRequestNumber > 0
      ? Math.floor(o.nextPaymentRequestNumber)
      : 1;
  const nextPaymentRequestNumber = Math.max(storedNext, maxExistingNumber + 1);

  // Quotes converted from a supplier request before its prices were kept get them from the request.
  const rfqSlice = normalizeRfqSlice(o as Record<string, unknown>);
  const pricedQuotes = backfillSupplierCosts(quotes, rfqSlice.supplierRequests);
  const [pricedCurrent] = backfillSupplierCosts([current], rfqSlice.supplierRequests);

  return dedupeCatalog({
    customers,
    quotes: pricedQuotes,
    profiles,
    manufacturers: normalizeManufacturers(o.manufacturers),
    addons,
    current: pricedCurrent,
    ui,
    pdfSaveFolder,
    dimensionUnit,
    nextPaymentRequestNumber,
    nextQuoteNumber:
      typeof o.nextQuoteNumber === "number" && o.nextQuoteNumber > 0 ? Math.floor(o.nextQuoteNumber) : 1,
    ...rfqSlice,
    marketSettings: normalizeMarketSettings((o as any).marketSettings),
    marketCache: normalizeMarketCache((o as any).marketCache),
    profileMarket: normalizeProfileMarket((o as any).profileMarket),
    production,
    shutterMotors: normalizeShutterMotors((o as any).shutterMotors),
    eklienDefaults,
    eklienCatalogVersion,
    profileLinkVersion,
    numberingVersion: Number((o as any).numberingVersion) || undefined,
    profilesOrganizedAt,
  });
}
