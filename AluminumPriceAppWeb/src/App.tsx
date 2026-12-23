// FILE: src/App.tsx
import MissingDataSetup from "./production/MissingDataSetup";
import { withAutoAddons } from "./quote/productConfig";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Settings } from "lucide-react";
import { buildQuotePdfForSharing, exportQuotePdf, getPdfFilename, openPdfSaveFolder, pdfCompanyNames, printQuotePdf } from "./pdfExporter";
import { buildWhatsappMessage, normalizeWhatsappPhone, sendPdfOnWhatsapp, whatsappSentMessage } from "./share/whatsapp";
import { AppCurrentState, AppState, Customer, LineItem, Profile, FreeFormAddition, Addon, Quote, documentTypeLabel, normalizeDocumentType } from "./types";
import { readStateFromFile, writeStateToFile, isTauri, getDataFilePath, SAVED_AT_KEY, chooseStartupSource, stateHasData, logDataEvent } from "./storage";
import QuotePage from "./QuotePage";
import AppSidebar, { PROJECT_TABS, type AddAction, type AppTab } from "./shell/AppSidebar";
import HomePage from "./pages/HomePage";
import ProfileDuplicatesCard from "./quote/ProfileDuplicatesCard";
import { ensureSupplierRequest, hasEklienLines, isProjectQuote, projectRequests, supplierRequestFromQuote } from "./projects/projects";
import ProjectHeader from "./projects/ProjectHeader";
import { customerName, quoteDisplayNumber } from "./quote/status";
import QuotesPage from "./pages/QuotesPage";
import type { QuoteStatus } from "./quote/status";
import { CustomerFormDialog, type CustomerDraft } from "./pages/customerUi";
import CustomerContextBar from "./shell/CustomerContextBar";
import type { RfqSlice } from "./rfq/rfqState";
import { DEFAULT_STATE, normalizeState, uuid } from "./appState";
import { confirmDestructive } from "./confirmDialog";
import { applyCustomerImport, type DraftRow } from "./customers/customerImport";
import { normalizeDiscountMode, parseMoneyInput, quoteMoney } from "./quote/pricing";
import { duplicateLineItem, lineAfterProfileSync, remapQuoteItems, withSubtotal } from "./quote/windowLine";
import { withAutoMotor } from "./quote/shutterMotors";
import type { OrderKind } from "./production/ProductionPage";
import { toCustomerPdfPayload } from "./quote/customerPayload";
import { defaultSeriesAppendix, normalizeSeriesAppendix } from "./quote/series/settings";
import { groupProfilesByManufacturer, logoFileToPngDataUrl } from "./quote/manufacturers";
import ManufacturerBadge from "./quote/ManufacturerBadge";
import { CompanySelect } from "./quote/ProfileOptions";
import { ProfileAnalysisPanel, ProfileSpecEditor, ProfileSpecSummary } from "./quote/ProfileSpecPanel";
import { organizeProfiles } from "./quote/profileSpec";
import { effectiveCatalog, linkCatalog } from "./production/catalog";
import { profileUnitCosts } from "./production/profileUnitCost";
import { ProfileUnitCostCell, ProfileUnitCostDetails } from "./production/ProfileUnitCostCell";
import { createGlassOrder } from "./production/glassOrders";
import type { SupplierRequest } from "./rfq/types";
import { buildCustomerQuoteFromRfq, type ConvertToQuoteOptions } from "./rfq/toCustomerQuote";
import { dict, fmt } from "./rfq/i18n";
import { ProfileMarketCell, ProfileMarketDetails, ProfileMarketToolbar, useProfileMarket } from "./market/ProfileMarket";
import { profileMarketStats } from "./market/profileCheck";
import { useCloudSync } from "./cloud/useCloudSync";
import CloudDialog from "./cloud/CloudDialog";
import { EklienPriceListCard } from "./quote/EklienPriceListCard";
import { eklienPriceListSummary, eklienSeriesForProfile, repriceEklienProfiles } from "./quote/eklienCatalog";
import { eklienSeriesOfLine, priceLineByEklienList } from "./quote/eklienLink";
import { normalizeEklienCatalogSettings } from "./quote/eklienOptions";
import { applyEklienSettings, DEFAULT_EKLIEN_DEFAULTS, type EklienDefaults } from "./quote/eklienPricing";

/** =========================
 *  Constants & Utilities
 *  ========================= */
const LS_KEY = "aluminum-quote-app:new-mobile-style-v1";

const RfqPage = React.lazy(() => import("./rfq/RfqPage"));
const EklienJobOrderCard = React.lazy(() => import("./projects/EklienJobOrderCard"));
const ProductionPage = React.lazy(() => import("./production/ProductionPage"));
const LaborSettings = React.lazy(() => import("./production/CostSettingsPanels"));
const GlassOrdersPage = React.lazy(() => import("./production/GlassOrdersPage"));
const JobOrdersPage = React.lazy(() => import("./production/JobOrdersPage"));
const CustomerHubPage = React.lazy(() => import("./pages/CustomerHubPage"));
const ProjectsPage = React.lazy(() => import("./projects/ProjectsPage"));
const AnalyticsPage = React.lazy(() => import("./analytics/AnalyticsPage"));
const JobHubPage = React.lazy(() => import("./projects/JobHubPage"));
/** Sidebar tab of each job page (order pages and the cutting list), and back. */
const JOB_PAGE_TAB = { profiles: "profileOrders", hardware: "hardwareOrders", motors: "motorOrders", boxes: "boxOrders", shutters: "shutterOrders", preframes: "preframeOrders", cutting: "cuttingJobs" } as const;
const JOB_PAGE_KIND = { profileOrders: "profiles", hardwareOrders: "hardware", motorOrders: "motors", boxOrders: "boxes", shutterOrders: "shutters", preframeOrders: "preframes", cuttingJobs: "cutting" } as const;

/** The quote's phone, or the phone saved on the customer's card when the quote has none. */
function customerPhoneFor(state: AppState): string {
  const own = (state.current.customerPhone ?? "").trim();
  if (own) return own;
  const quote = state.quotes.find((q) => q.id === state.current.quoteId);
  const name = state.current.customerName.trim();
  const customer =
    (quote && state.customers.find((c) => c.id === quote.customerId)) ||
    (name ? state.customers.find((c) => c.name.trim() === name) : undefined);
  return (customer?.phone ?? "").trim();
}

function parseLooseNumber(s: string): number {
  if (!s || !s.trim()) return 0;
  const cleaned = s.replace(/[^\d.,-]/g, "").replace(",", ".");
  const n = parseFloat(cleaned);
  return isFinite(n) ? n : 0;
}

// Accept 0.18 or 18, return decimal (0.18)
function normalizeTaxPercent(n: number): number {
  if (n === 0) return 0;
  if (n > 1.0) return n / 100;
  return n;
}

const fmtCurrency = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
});

// Helper to create addons from global addons list
function createAddonsFromGlobal(globalAddons: Addon[]): Addon[] {
  return globalAddons.map((a) => ({ ...a, checked: false }));
}

/** Every launch opens on the start screen: הצעות מחיר / עבודות ביצוע / ניתוח נתונים (the open document stays). */
function startOnCustomerList(s: AppState): AppState {
  return { ...s, ui: { ...s.ui, tab: "home", settingsOpen: false, profilesSettingsOpen: false, orderSettings: false, glassSettings: false } };
}

/** ===== Validate + migrate any LS object to the proper shape ===== */
function hydrateState(): AppState {
  const raw = localStorage.getItem(LS_KEY);
  if (!raw) return structuredClone(DEFAULT_STATE);
  try {
    return startOnCustomerList(normalizeState(JSON.parse(raw)));
  } catch (e) {
    try {
      localStorage.setItem(LS_KEY + ":backup", raw);
    } catch {}
    return structuredClone(DEFAULT_STATE);
  }
}

/** ========= Pure helpers for saving customer & quote ========= */

function emptyCurrentState(): AppCurrentState {
  return {
    quoteId: undefined,
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    customerNotes: "",
    title: "הצעת מחיר",
    documentType: "quote",
    documentNumber: undefined,
    items: [],
    freeFormAdditions: [],
    notes: "",
    taxPercentText: "18",
    discountPercentText: "",
    discountMode: "percent",
    discountFinalText: "",
    validityText: "",
    paymentTerms: "",
    installationTerms: "",
    showTotals: true,
    includeProductDetails: true,
    seriesAppendix: defaultSeriesAppendix(),
    glassOptionsSection: true,
    originalHardwareNote: true,
  };
}

function upsertCustomerByName(
  s: AppState,
  name: string,
  phone?: string,
  email?: string,
  notes?: string
): { nextState: AppState; customer: Customer } {
  // Remove "לכבוד " prefix if present before saving
  const nameWithoutPrefix = name.trim().replace(/^לכבוד\s+/, "");
  const trimmed = nameWithoutPrefix.trim();
  const existing = s.customers.find((c) => c.name === trimmed);

  if (existing) {
    const updated: Customer = {
      ...existing,
      phone: phone || existing.phone,
      email: email || existing.email,
      notes: notes ?? existing.notes,
    };
    const customers =
      JSON.stringify(updated) === JSON.stringify(existing)
        ? s.customers
        : s.customers.map((c) => (c.id === updated.id ? updated : c));
    return { nextState: { ...s, customers }, customer: updated };
  }

  const created: Customer = {
    id: uuid(),
    name: trimmed,
    phone,
    email,
    notes,
    createdAt: Date.now(),
  };
  return {
    nextState: { ...s, customers: [...s.customers, created] },
    customer: created,
  };
}

function makeDuplicateCustomerName(s: AppState, baseName: string): string {
  let candidate = `${baseName} (עותק)`;
  let n = 1;
  while (s.customers.some((c) => c.name === candidate)) {
    n += 1;
    candidate = `${baseName} (עותק ${n})`;
  }
  return candidate;
}

function cloneLineItemForDuplicate(it: LineItem): LineItem {
  return {
    ...it,
    id: uuid(),
    addons: it.addons.map((a) => ({ ...a, id: uuid() })),
  };
}

function cloneQuoteForNewCustomer(
  q: Quote,
  newCustomerId: string,
  opts?: { documentNumber?: number }
): Quote {
  const documentType = normalizeDocumentType(q.documentType);
  return {
    ...q,
    id: uuid(),
    customerId: newCustomerId,
    documentType,
    documentNumber:
      documentType === "payment_request" ? opts?.documentNumber : undefined,
    title: documentTypeLabel(documentType),
    items: q.items.map(cloneLineItemForDuplicate),
    freeFormAdditions: (q.freeFormAdditions ?? []).map((add) => ({ ...add, id: uuid() })),
  };
}

function roundMoney(n: number) {
  return Math.round(n * 100) / 100;
}

function normalizeLineItemForCompare(it: LineItem) {
  return {
    widthCm: it.widthCm,
    heightCm: it.heightCm,
    qty: it.qty,
    profileId: it.profileId ?? "",
    profileName: it.profileName ?? "",
    unitPrice: it.unitPrice,
    manualUnitPrice: it.manualUnitPrice ?? "",
    priceBasis: it.priceBasis ?? "",
    customerDescription: it.customerDescription ?? "",
    configurationRef: it.configuration?.reference ?? "",
    configurationOpening: it.configuration?.openingType ?? "",
    configurationLayout: it.configuration ? JSON.stringify(it.configuration.layout) : "",
    location: it.location ?? "",
    details: it.details ?? "",
    seriesRefs: it.seriesRefs ?? null,
    subtotal: roundMoney(it.subtotal),
    addons: (it.addons ?? []).map((a) => ({
      name: a.name,
      price: a.price,
      checked: a.checked,
      custom: Boolean(a.custom),
    })),
  };
}

function normalizeFreeFormAdditionForCompare(add: FreeFormAddition) {
  return {
    name: add.name,
    price: add.price,
    qty: add.qty,
  };
}

function getProfilesSignature(profiles: Profile[]) {
  return JSON.stringify(
    profiles.map((p) => ({
      id: p.id,
      name: p.name,
      unitPrice: p.unitPrice,
    }))
  );
}

function buildQuoteContentSnapshotFromCurrent(current: AppCurrentState) {
  const documentType = normalizeDocumentType(current.documentType);
  return {
    title: current.title || documentTypeLabel(documentType),
    documentType,
    documentNumber: current.documentNumber ?? null,
    customerPhone: current.customerPhone ?? "",
    customerEmail: current.customerEmail ?? "",
    notes: current.notes ?? "",
    items: current.items.map(normalizeLineItemForCompare),
    freeFormAdditions: current.freeFormAdditions.map(normalizeFreeFormAdditionForCompare),
    taxPercent: parseLooseNumber(current.taxPercentText ?? "18"),
    discountPercent: parseLooseNumber(current.discountPercentText ?? ""),
    discountMode: normalizeDiscountMode(current.discountMode),
    discountFinalPrice: parseMoneyInput(current.discountFinalText),
    validityText: current.validityText ?? "",
    paymentTerms: current.paymentTerms ?? "",
    installationTerms: current.installationTerms ?? "",
    quoteNumber: current.quoteNumber ?? null,
    showTotals: current.showTotals !== false,
    includeProductDetails: current.includeProductDetails !== false,
    seriesAppendix: normalizeSeriesAppendix(current.seriesAppendix),
    glassOptionsSection: current.glassOptionsSection !== false,
    eklienCatalog: normalizeEklienCatalogSettings(current.eklienCatalog),
    originalHardwareNote: current.originalHardwareNote !== false,
  };
}

function buildQuoteContentSnapshotFromQuote(q: Quote) {
  const documentType = normalizeDocumentType(q.documentType);
  return {
    title: q.title || documentTypeLabel(documentType),
    documentType,
    documentNumber: q.documentNumber ?? null,
    customerPhone: q.customerPhone ?? "",
    customerEmail: q.customerEmail ?? "",
    notes: q.notes ?? "",
    items: (q.items ?? []).map(normalizeLineItemForCompare),
    freeFormAdditions: (q.freeFormAdditions ?? []).map(normalizeFreeFormAdditionForCompare),
    taxPercent: q.taxPercent,
    discountPercent: q.discountPercent ?? 0,
    discountMode: normalizeDiscountMode(q.discountMode),
    discountFinalPrice: q.discountFinalPrice ?? 0,
    validityText: q.validityText ?? "",
    paymentTerms: q.paymentTerms ?? "",
    installationTerms: q.installationTerms ?? "",
    quoteNumber: q.quoteNumber ?? null,
    showTotals: q.showTotals !== false,
    includeProductDetails: q.includeProductDetails !== false,
    seriesAppendix: normalizeSeriesAppendix(q.seriesAppendix),
    glassOptionsSection: q.glassOptionsSection !== false,
    eklienCatalog: normalizeEklienCatalogSettings(q.eklienCatalog),
    originalHardwareNote: q.originalHardwareNote !== false,
  };
}

/** True when quote line items / notes / tax / profiles did not change since last save. */
function quoteMatchesCurrentSnapshot(
  existing: Quote | undefined,
  current: AppCurrentState,
  profilesSignature: string
) {
  if (!existing) return false;

  const contentMatches =
    JSON.stringify(buildQuoteContentSnapshotFromQuote(existing)) ===
    JSON.stringify(buildQuoteContentSnapshotFromCurrent(current));
  if (!contentMatches) return false;

  const existingSig = existing.profilesSignature ?? "";
  // Legacy quotes without a stored signature: keep the date if content matches.
  if (!existingSig) return true;

  return existingSig === profilesSignature;
}

function saveQuoteToState(
  s: AppState
): { nextState: AppState; quote?: Quote; quoteUnchanged?: boolean; error?: string } {
  if (!s.current.customerName.trim()) {
    return { nextState: s, error: "אנא הזן/י שם לקוח" };
  }

  const { nextState: withCustomer, customer } = upsertCustomerByName(
    s,
    s.current.customerName,
    s.current.customerPhone,
    s.current.customerEmail,
    s.current.customerNotes
  );

  const money = quoteMoney({
    lines: withCustomer.current.items,
    freeForm: withCustomer.current.freeFormAdditions,
    taxPercentText: withCustomer.current.taxPercentText ?? "18",
    discountPercentText: withCustomer.current.discountPercentText,
    discountMode: withCustomer.current.discountMode,
    discountFinalText: withCustomer.current.discountFinalText,
  });
  const totals = { sub: money.sub, tax: money.tax, grand: money.grand };
  const currentQuoteId = withCustomer.current.quoteId;
  const currentContent = JSON.stringify(buildQuoteContentSnapshotFromCurrent(withCustomer.current));
  // Documents opened before quotes had ids are matched by content so they don't become duplicates.
  const existingQuote = currentQuoteId
    ? withCustomer.quotes.find((q) => q.id === currentQuoteId)
    : withCustomer.quotes.find(
        (q) =>
          q.customerId === customer.id &&
          JSON.stringify(buildQuoteContentSnapshotFromQuote(q)) === currentContent
      );
  const profilesSignature = getProfilesSignature(withCustomer.profiles);
  let quoteUnchanged = quoteMatchesCurrentSnapshot(
    existingQuote,
    withCustomer.current,
    profilesSignature
  );
  let quoteDate = quoteUnchanged && existingQuote ? existingQuote.date : Date.now();

  const documentType = normalizeDocumentType(withCustomer.current.documentType);
  let nextPaymentRequestNumber =
    typeof withCustomer.nextPaymentRequestNumber === "number" &&
    withCustomer.nextPaymentRequestNumber > 0
      ? Math.floor(withCustomer.nextPaymentRequestNumber)
      : 1;
  let documentNumber =
    typeof withCustomer.current.documentNumber === "number" &&
    withCustomer.current.documentNumber > 0
      ? Math.floor(withCustomer.current.documentNumber)
      : existingQuote?.documentNumber && existingQuote.documentNumber > 0
        ? Math.floor(existingQuote.documentNumber)
        : undefined;
  let nextQuoteNumber =
    typeof withCustomer.nextQuoteNumber === "number" && withCustomer.nextQuoteNumber > 0
      ? Math.floor(withCustomer.nextQuoteNumber)
      : 1;
  let quoteNumber =
    typeof withCustomer.current.quoteNumber === "number" && withCustomer.current.quoteNumber > 0
      ? Math.floor(withCustomer.current.quoteNumber)
      : existingQuote?.quoteNumber && existingQuote.quoteNumber > 0
        ? Math.floor(existingQuote.quoteNumber)
        : undefined;
  if (documentType === "quote" && quoteNumber == null) {
    quoteNumber = nextQuoteNumber;
    nextQuoteNumber += 1;
    quoteUnchanged = false;
  }

  if (documentType === "payment_request") {
    if (documentNumber == null) {
      documentNumber = nextPaymentRequestNumber;
      nextPaymentRequestNumber += 1;
      // Newly allocated serial must be written into the PDF
      // (content snapshot may have matched before the number existed).
      quoteUnchanged = false;
    }
  }

  const quote: Quote = {
    id: existingQuote?.id ?? uuid(),
    customerId: customer.id,
    title: documentTypeLabel(documentType),
    documentType,
    documentNumber: documentType === "payment_request" ? documentNumber : undefined,
    date: quoteDate,
    customerPhone: withCustomer.current.customerPhone,
    customerEmail: withCustomer.current.customerEmail,
    notes: withCustomer.current.notes,
    profilesSignature,
    items: withCustomer.current.items,
    freeFormAdditions: withCustomer.current.freeFormAdditions,
    taxPercent: parseLooseNumber(withCustomer.current.taxPercentText ?? "18"),
    discountPercent: parseLooseNumber(withCustomer.current.discountPercentText ?? ""),
    discountMode: normalizeDiscountMode(withCustomer.current.discountMode),
    discountFinalPrice: parseMoneyInput(withCustomer.current.discountFinalText),
    validityText: withCustomer.current.validityText,
    paymentTerms: withCustomer.current.paymentTerms,
    installationTerms: withCustomer.current.installationTerms,
    quoteNumber: documentType === "quote" ? quoteNumber : existingQuote?.quoteNumber,
    showTotals: withCustomer.current.showTotals,
    includeProductDetails: withCustomer.current.includeProductDetails,
    seriesAppendix: normalizeSeriesAppendix(withCustomer.current.seriesAppendix),
    glassOptionsSection: withCustomer.current.glassOptionsSection !== false,
    ...(withCustomer.current.eklienCatalog ? { eklienCatalog: withCustomer.current.eklienCatalog } : {}),
    originalHardwareNote: withCustomer.current.originalHardwareNote !== false,
    totals,
    status: existingQuote?.status,
    statusChangedAt: existingQuote?.statusChangedAt,
  };

  const nextState: AppState = {
    ...withCustomer,
    nextPaymentRequestNumber,
    nextQuoteNumber,
    current: {
      ...withCustomer.current,
      quoteId: quote.id,
      title: documentTypeLabel(documentType),
      documentType,
      documentNumber: documentType === "payment_request" ? documentNumber : withCustomer.current.documentNumber,
      quoteNumber,
    },
    quotes: [...withCustomer.quotes.filter((q) => q.id !== quote.id), quote],
  };

  return { nextState, quote, quoteUnchanged };
}

/** The editing copy of a saved quotation (what "open" loads into the quote page). */
function currentFromQuote(base: AppCurrentState, q: Quote, customer: Customer): AppCurrentState {
  return {
        ...base,
        quoteId: q.id,
        customerName: customer.name,
        customerPhone: q.customerPhone ?? customer.phone ?? "",
        customerEmail: q.customerEmail ?? customer.email ?? "",
        customerNotes: customer.notes ?? "",
        // Line ids stay stable so production choices (template, glass, cutting) keep pointing at their lines.
        items: q.items.map((it) => ({ ...it, id: it.id || uuid() })),
        title: q.title || documentTypeLabel(q.documentType),
        documentType: normalizeDocumentType(q.documentType),
        documentNumber: q.documentNumber,
        freeFormAdditions: (q.freeFormAdditions ?? []).map((add) => ({ ...add, id: uuid() })),
        taxPercentText: String(q.taxPercent ?? "18"),
        discountPercentText: q.discountPercent != null ? String(q.discountPercent) : "",
        discountMode: normalizeDiscountMode(q.discountMode),
        discountFinalText: q.discountFinalPrice ? String(q.discountFinalPrice) : "",
        validityText: q.validityText ?? "",
        paymentTerms: q.paymentTerms ?? "",
        installationTerms: q.installationTerms ?? "",
        quoteNumber: q.quoteNumber,
        notes: q.notes ?? "",
        showTotals: q.showTotals !== false,
        includeProductDetails: q.includeProductDetails !== false,
        seriesAppendix: normalizeSeriesAppendix(q.seriesAppendix),
        glassOptionsSection: q.glassOptionsSection !== false,
        ...(q.eklienCatalog ? { eklienCatalog: q.eklienCatalog } : {}),
        originalHardwareNote: q.originalHardwareNote !== false,
  };
}

/**
 * Quotations changed on another device: when one of them is open here with no unsaved changes, the open copy is
 * reloaded from the new version (an open copy with unsaved changes is left as it is).
 */
function refreshOpenQuoteFromRemote(prev: AppState, next: AppState, changedQuoteIds: Set<string>): AppState {
  const id = next.current.quoteId;
  if (!id || !changedQuoteIds.has(id)) return next;
  const before = prev.quotes.find((q) => q.id === id);
  const after = next.quotes.find((q) => q.id === id);
  const customer = after && next.customers.find((c) => c.id === after.customerId);
  if (!after || !customer) return next;
  const clean = before && JSON.stringify(buildQuoteContentSnapshotFromQuote(before)) === JSON.stringify(buildQuoteContentSnapshotFromCurrent(next.current));
  if (!clean) return next;
  return { ...next, current: currentFromQuote(next.current, after, customer) };
}

/** =========================
 *  App Component
 *  ========================= */

type ToastVariant = "success" | "error" | "info";

type ToastState = {
  id: number;
  message: string;
  variant: ToastVariant;
};

export default function App() {
  const [state, setState] = useState<AppState>(() => hydrateState());
  // The EKLIEN price list in use = printed list + the changes saved in the EKLIEN settings (also after a cloud sync).
  applyEklienSettings(state.eklienDefaults);
  const saveEklienDefaults = (eklienDefaults: EklienDefaults) => {
    applyEklienSettings(eklienDefaults);
    setState((s) => ({ ...s, eklienDefaults, profiles: repriceEklienProfiles(s.profiles, eklienDefaults) }));
  };

  /** ======= Item Editor (inline calculator) ======= */
  function initItemEditor(): LineItem {
    return {
      id: uuid(),
      widthCm: "",
      heightCm: "",
      qty: "1",
      profileId: undefined,
      profileName: undefined,
      unitPrice: "0",
      manualUnitPrice: "",
      location: "",
      details: "",
      addons: createAddonsFromGlobal(state.addons),
      subtotal: 0,
    };
  }

  const [itemEditor, setItemEditor] = useState<LineItem>(() =>
    initItemEditor()
  );
  const [activeProfileId, setActiveProfileId] = useState<string | undefined>(
    undefined
  );

  /** ===== Toast system ===== */
  const [toast, setToast] = useState<ToastState | null>(null);

  function showToast(message: string, variant: ToastVariant = "success") {
    const id = Date.now();
    setToast({ id, message, variant });
    setTimeout(() => {
      setToast((current) => (current && current.id === id ? null : current));
    }, 2800);
  }

  // What localStorage held at startup, captured before anything is written back.
  const initialLocalRef = useRef<{ savedAt: number; hasData: boolean } | null>(null);
  if (initialLocalRef.current === null) {
    let savedAt = 0;
    try {
      savedAt = Number(localStorage.getItem(LS_KEY + ":" + SAVED_AT_KEY)) || 0;
    } catch {
      /* ignore */
    }
    initialLocalRef.current = { savedAt, hasData: stateHasData(state) };
  }

  // Never write before the startup read of the data file finished, or a slow read would let the
  // initial (empty/stale localStorage) state overwrite the saved data.
  const fileReadFinishedRef = useRef(false);
  /** The local data is loaded (desktop: the data file was read): the cloud sync may start. */
  const [localReady, setLocalReady] = useState(() => !isTauri());

  // Persist on change: localStorage (fast cache) and, in Tauri, the app data file (the reliable store).
  useEffect(() => {
    if (isTauri() && !fileReadFinishedRef.current) return;
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
      localStorage.setItem(LS_KEY + ":" + SAVED_AT_KEY, String(Date.now()));
    } catch (e) {
      // Quota can be exceeded (e.g. RFQ reference images); the Tauri data file below still persists.
      console.warn("Could not write localStorage:", e);
    }
  }, [state]);

  const fileWriteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isTauri() || !fileReadFinishedRef.current) return;
    if (fileWriteTimeoutRef.current) clearTimeout(fileWriteTimeoutRef.current);
    fileWriteTimeoutRef.current = setTimeout(() => {
      fileWriteTimeoutRef.current = null;
      writeStateToFile(state);
    }, 600);
    return () => {
      if (fileWriteTimeoutRef.current) clearTimeout(fileWriteTimeoutRef.current);
    };
  }, [state]);

  // On startup in Tauri: load the data file unless localStorage holds newer data.
  // (WebView localStorage sometimes comes back empty after a restart; the file does not.)
  const fileLoadDoneRef = useRef(false);
  useEffect(() => {
    if (!isTauri() || fileLoadDoneRef.current) return;
    fileLoadDoneRef.current = true;
    readStateFromFile()
      .then((fileState) => {
        fileReadFinishedRef.current = true;
        setLocalReady(true);
        const local = initialLocalRef.current ?? { savedAt: 0, hasData: false };
        const source = chooseStartupSource(fileState, local);
        logDataEvent(
          `startup source=${source} file(customers=${fileState?.customers?.length ?? "-"} quotes=${fileState?.quotes?.length ?? "-"} savedAt=${fileState?.[SAVED_AT_KEY] ?? 0}) local(hasData=${local.hasData} savedAt=${local.savedAt} customers=${state.customers.length})`
        );
        if (source === "file" && fileState) {
          setState(startOnCustomerList(normalizeState(fileState)));
        } else {
          // Keep localStorage's newer data and write it to the file.
          setState((s) => ({ ...s }));
        }
      })
      .catch(() => {
        fileReadFinishedRef.current = true;
        setLocalReady(true);
      });
  }, []);

  const cloud = useCloudSync({ state, setState, ready: localReady, afterRemote: refreshOpenQuoteFromRemote });
  const [cloudOpen, setCloudOpen] = useState(false);

  /** When loading a line into the item calculator for edit, skip one sync so מחיר למ״ר stays as on the line. */
  const skipProfileUnitPriceSyncRef = useRef(false);

  // Keep active profile valid when profiles change
  useEffect(() => {
    setActiveProfileId((prev) => {
      if (prev && state.profiles.some((p) => p.id === prev)) return prev;
      return undefined; // Default to nothing selected
    });
  }, [state.profiles]);

  // When active profile changes, sync to item editor (name + price per m²).
  // A chosen catalog profile is always an area rate: width × height × price per m².
  useEffect(() => {
    const p = state.profiles.find((pr) => pr.id === activeProfileId);
    const preserveUnitPrice = skipProfileUnitPriceSyncRef.current;
    skipProfileUnitPriceSyncRef.current = false;
    setItemEditor((e) => {
      // A line priced by the EKLIEN calculator keeps the name and price the calculator wrote.
      if (!p && e.eklien) return e;
      const next = lineAfterProfileSync(e, p, preserveUnitPrice);
      // Choosing a profile with a roller shutter ticks the motor add-on (setting "auto add"), priced by size.
      if (!p || e.profileId === p.id) return next;
      const addons = withAutoMotor(next.addons, state.addons, p, parseLooseNumber(next.widthCm), parseLooseNumber(next.heightCm), state.shutterMotors, uuid);
      return addons === next.addons ? next : withSubtotal({ ...next, addons });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the chosen profile changes
  }, [activeProfileId, state.profiles]);

  const rfqSlice: RfqSlice = {
    supplierRequests: state.supplierRequests,
    rfqDraft: state.rfqDraft,
    nextSupplierRequestNumber: state.nextSupplierRequestNumber,
    rfqSettings: state.rfqSettings,
  };
  const updateRfqSlice = useCallback((fn: (s: RfqSlice) => RfqSlice) => {
    setState((s) => {
      const next = fn({
        supplierRequests: s.supplierRequests,
        rfqDraft: s.rfqDraft,
        nextSupplierRequestNumber: s.nextSupplierRequestNumber,
        rfqSettings: s.rfqSettings,
      });
      return {
        ...s,
        supplierRequests: next.supplierRequests,
        rfqDraft: next.rfqDraft,
        nextSupplierRequestNumber: next.nextSupplierRequestNumber,
        rfqSettings: next.rfqSettings,
      };
    });
  }, []);

  const updateCurrent = useCallback(
    <K extends keyof AppState["current"]>(key: K, val: AppState["current"][K]) => {
      setState((s) => {
        const current = { ...s.current, [key]: val };
        if (key === "documentType") {
          const documentType = normalizeDocumentType(val);
          current.documentType = documentType;
          current.title = documentTypeLabel(documentType);
        }
        return { ...s, current };
      });
    },
    []
  );

  function addConfiguredLines(lines: LineItem[]) {
    setState((s) => {
      const withItem: AppState = {
        ...s,
        // Lines from a window list or a supplier request get the same automatic add-ons as the item calculator.
        current: { ...s.current, items: [...s.current.items, ...lines.map((l) => withSubtotal(configuredLine(l, s)))] },
      };
      if (!withItem.current.customerName.trim()) return withItem;
      return saveQuoteToState(withItem).nextState;
    });
  }

  /** Required add-ons for a line built outside the item calculator: shutter motor (by size) and tilt-and-turn mechanism. */
  function configuredLine(line: LineItem, s: AppState): LineItem {
    // EKLIEN windows are priced by the EKLIEN calculator (the same engine as the item dialog); the Klil / Alumil
    // add-ons (dreikip, shutter motor) do not apply to them.
    if (eklienSeriesOfLine(line, s.profiles)) {
      return line.eklien && !line.supplierCost ? line : priceLineByEklienList(line, s.profiles, s.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS);
    }
    const profile = s.profiles.find((p) => p.id === line.profileId);
    let addons = withAutoMotor(line.addons, s.addons, profile, parseLooseNumber(line.widthCm), parseLooseNumber(line.heightCm), s.shutterMotors, uuid);
    addons = withAutoAddons(addons, s.addons, line.configuration, profile);
    return addons === line.addons ? line : { ...line, addons };
  }

  function duplicateItem(id: string) {
    setState((s) => {
      const source = s.current.items.find((item) => item.id === id);
      if (!source) return s;
      const copy = duplicateLineItem(source);
      const index = s.current.items.findIndex((item) => item.id === id);
      const items = [...s.current.items];
      items.splice(index + 1, 0, copy);
      return { ...s, current: { ...s.current, items } };
    });
  }

  /** Swap profiles across the whole quotation; prices recalculate from the target catalog rates. */
  function remapQuoteProfiles(mapping: Record<string, string>, opts?: { asCopy?: boolean }) {
    if (opts?.asCopy) {
      const saved = saveQuoteToState(state);
      if (saved.error) {
        showToast(saved.error, "error");
        return;
      }
      const original = saved.nextState;
      const items = remapQuoteItems(original.current.items, mapping, original.profiles).map((it) => ({
        ...it,
        id: uuid(),
      }));
      const copy: AppState = {
        ...original,
        current: {
          ...original.current,
          // A fresh id keeps the save from matching (and overwriting) the original by content.
          quoteId: uuid(),
          quoteNumber: undefined,
          documentNumber: undefined,
          items,
          freeFormAdditions: original.current.freeFormAdditions.map((add) => ({ ...add, id: uuid() })),
        },
      };
      const result = saveQuoteToState(copy);
      if (result.error || !result.quote) {
        showToast(result.error ?? "שכפול ההצעה נכשל", "error");
        return;
      }
      setState(result.nextState);
      const originalGrand = saved.quote?.totals.grand ?? 0;
      const diff = result.quote.totals.grand - originalGrand;
      const label = (n?: number) => (n ? ` מס׳ ${String(n).padStart(4, "0")}` : "");
      showToast(
        `נוצרה הצעה חדשה${label(result.quote.quoteNumber)} עם הפרופילים החדשים. ההצעה המקורית${label(
          saved.quote?.quoteNumber
        )} נשמרה ללא שינוי. הפרש בסה״כ: ${diff > 0 ? "+" : ""}${fmtCurrency.format(diff)}`,
        "success"
      );
      return;
    }
    setState((s) => {
      const items = remapQuoteItems(s.current.items, mapping, s.profiles);
      return { ...s, current: { ...s.current, items } };
    });
    showToast("הפרופילים עודכנו בהצעה. המחירים חושבו מחדש.", "success");
  }

  function addItem(currentDraft: LineItem) {
    const item = withSubtotal({
      ...currentDraft,
      id: uuid(),
      widthCm: currentDraft.widthCm ?? "",
      heightCm: currentDraft.heightCm ?? "",
      qty: currentDraft.qty ?? "",
      unitPrice: currentDraft.unitPrice ?? "0",
      manualUnitPrice: (currentDraft.manualUnitPrice ?? "").trim() || undefined,
      location: currentDraft.location ?? "",
      details: currentDraft.details ?? "",
      addons: (currentDraft.addons ?? []).map((a) => ({ ...a })),
      subtotal: 0,
    });

    // Update state + auto-save quote (if there is a customer name)
    setState((s) => {
      const withItem: AppState = {
        ...s,
        current: { ...s.current, items: [...s.current.items, item] },
      };

      if (!withItem.current.customerName.trim()) {
        // No customer yet – just add the item
        return withItem;
      }

      // Auto-save silently to quotes so nothing is lost
      const { nextState } = saveQuoteToState(withItem);
      return nextState;
    });

    const newEditor = initItemEditor();
    setItemEditor(newEditor);
    setActiveProfileId(undefined); // Reset to nothing selected

    showToast("הפריט נוסף להצעה (הכל נשמר אוטומטית)", "success");
  }

  async function removeItem(id: string) {
    const item = state.current.items.find((it) => it.id === id);
    const label = (item?.profileName ?? "").trim() || "פריט זה";
    const confirmed = await confirmDestructive(
      `האם אתה בטוח שברצונך למחוק את "${label}" מההצעה?`
    );
    if (!confirmed) return;
    setState((s) => ({
      ...s,
      current: {
        ...s.current,
        items: s.current.items.filter((it) => it.id !== id),
      },
    }));
  }

  function editItem(id: string) {
    const item = state.current.items.find((it) => it.id === id);
    if (!item) return;
    // Skip the catalog overwrite only when this open actually changes the selected profile.
    // An imported window with no profile leaves the selection unchanged, so the flag must stay
    // clear — otherwise the next manual profile choice keeps the zero price.
    const profile = state.profiles.find((p) => p.id === item.profileId);
    skipProfileUnitPriceSyncRef.current = item.profileId !== activeProfileId;
    setItemEditor(lineAfterProfileSync(item, profile, true));
    setActiveProfileId(item.profileId);
  }

  const updateItem = useCallback((id: string, updated: LineItem) => {
    setState((s) => ({
      ...s,
      current: {
        ...s.current,
        // Market fields are only changed by the market handlers below; an edit built from an older draft keeps them.
        items: s.current.items.map((it) =>
          it.id === id ? withSubtotal({ ...updated, marketCheck: it.marketCheck, marketInputs: it.marketInputs }) : it
        ),
      },
    }));
  }, []);

  function moveItemUp(id: string) {
    setState((s) => {
      const items = [...s.current.items];
      const idx = items.findIndex((it) => it.id === id);
      if (idx <= 0) return s;
      [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]];
      return {
        ...s,
        current: { ...s.current, items },
      };
    });
  }

  function moveItemDown(id: string) {
    setState((s) => {
      const items = [...s.current.items];
      const idx = items.findIndex((it) => it.id === id);
      if (idx < 0 || idx >= items.length - 1) return s;
      [items[idx], items[idx + 1]] = [items[idx + 1], items[idx]];
      return {
        ...s,
        current: { ...s.current, items },
      };
    });
  }

  const reorderFreeFormAdditions = useCallback((reordered: FreeFormAddition[]) => {
    setState((s) => ({
      ...s,
      current: { ...s.current, freeFormAdditions: reordered },
    }));
  }, []);

  const resetItemEditor = useCallback(() => {
    setItemEditor(initItemEditor());
    setActiveProfileId(undefined);
  }, [state.addons]);

  function addFreeFormAddition() {
    const newAddition: FreeFormAddition = {
      id: uuid(),
      name: "",
      price: "0",
      qty: "1",
    };
    setState((s) => ({
      ...s,
      current: {
        ...s.current,
        freeFormAdditions: [...s.current.freeFormAdditions, newAddition],
      },
    }));
  }

  function updateFreeFormAddition(id: string, updated: FreeFormAddition) {
    setState((s) => ({
      ...s,
      current: {
        ...s.current,
        freeFormAdditions: s.current.freeFormAdditions.map((a) =>
          a.id === id ? updated : a
        ),
      },
    }));
  }

  async function removeFreeFormAddition(id: string) {
    const row = state.current.freeFormAdditions.find((a) => a.id === id);
    const label = (row?.name ?? "").trim() || "שורה זו";
    const confirmed = await confirmDestructive(
      `האם אתה בטוח שברצונך למחוק את "${label}"?`
    );
    if (!confirmed) return;
    setState((s) => ({
      ...s,
      current: {
        ...s.current,
        freeFormAdditions: s.current.freeFormAdditions.filter((a) => a.id !== id),
      },
    }));
  }

  function clearCurrentForm() {
    setItemEditor(initItemEditor());
  }

  // Completely new empty quote: auto-save current quote to system (if has customer), then clear
  function startNewEmptyQuote(tab: AppState["ui"]["tab"] = "quote") {
    setState((s) => {
      const { nextState } = saveQuoteToState(s);
      return {
        ...nextState,
        ui: { ...nextState.ui, tab, customerId: undefined },
        current: emptyCurrentState(),
      };
    });
    clearCurrentForm();
    setActiveProfileId(undefined);
  }

  // ✅ On app load: ALWAYS start with a fresh new quote (not old one)
  useEffect(() => {
    startNewEmptyQuote("home");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subTotalItems = state.current.items.reduce((a, it) => a + it.subtotal, 0);
  // Include free-form additions in subtotal
  const subTotalFreeForm = (state.current.freeFormAdditions || []).reduce((sum, add) => {
    const price = parseFloat(String(add.price).replace(/[^0-9,\.\-]/g, "").replace(",", ".")) || 0;
    const qty = Math.max(0, parseFloat(String(add.qty).replace(/[^0-9,\.\-]/g, "").replace(",", ".")) || 0);
    return sum + price * qty;
  }, 0);
  const subTotal = subTotalItems + subTotalFreeForm;
  const taxDecimal = normalizeTaxPercent(
    parseLooseNumber(state.current.taxPercentText ?? "18")
  );
  const taxValue = subTotal * taxDecimal;
  const grandTotal = subTotal + taxValue;

  const savedQuote = state.current.quoteId
    ? state.quotes.find((q) => q.id === state.current.quoteId)
    : undefined;
  const savedCustomerName = savedQuote
    ? state.customers.find((c) => c.id === savedQuote.customerId)?.name
    : undefined;
  const hasUnsavedChanges = savedQuote
    ? savedCustomerName !== state.current.customerName.trim().replace(/^לכבוד\s+/, "").trim() ||
      JSON.stringify(buildQuoteContentSnapshotFromQuote(savedQuote)) !==
        JSON.stringify(buildQuoteContentSnapshotFromCurrent(state.current))
    : Boolean(
        state.current.customerName.trim() ||
          state.current.items.length ||
          state.current.freeFormAdditions.length
      );

  function saveQuote() {
    const { nextState, error } = saveQuoteToState(state);
    if (error) {
      showToast(error, "error");
      return;
    }
    setState(nextState);
    const label = documentTypeLabel(nextState.current.documentType);
    showToast(`ה${label} נשמרה — ניתן לראות אותה בלשונית לקוחות`, "success");
  }

  function openLastQuoteForCustomer(customerId: string) {
    const q = [...state.quotes]
      .filter((x) => x.customerId === customerId)
      .sort((a, b) => b.date - a.date)[0];
    if (!q) {
      showToast("אין הצעה שמורה ללקוח זה", "error");
      return;
    }
    openQuote(q.id);
  }

  function convertRfqToCustomerQuote(draft: SupplierRequest, opts: ConvertToQuoteOptions) {
    const built = buildCustomerQuoteFromRfq(draft, opts, state.addons);
    if (!built.items.length) {
      showToast(dict(state.rfqSettings.uiLanguage).ui.convertNeedsPrices, "error");
      return;
    }
    setState((prev) => {
      const savedPrev = saveQuoteToState(prev).nextState;
      const withDraft: AppState = {
        ...savedPrev,
        ui: { ...savedPrev.ui, tab: "quote" },
        current: {
          ...emptyCurrentState(),
          customerName: opts.customerName,
          customerPhone: opts.customerPhone ?? "",
          customerEmail: opts.customerEmail ?? "",
          customerNotes: "",
          title: documentTypeLabel("quote"),
          documentType: "quote",
          items: built.items,
          freeFormAdditions: built.freeFormAdditions,
          taxPercentText: savedPrev.current.taxPercentText || "18",
          notes: opts.notes ?? "",
          showTotals: true,
          includeProductDetails: true,
        },
      };
      return saveQuoteToState(withDraft).nextState;
    });
    clearCurrentForm();
    setActiveProfileId(undefined);
    showToast(fmt(dict(state.rfqSettings.uiLanguage).ui.convertQuoteCreated, { name: opts.customerName }), "success");
  }

  function openQuote(quoteId: string) {
    const q = state.quotes.find((x) => x.id === quoteId);
    const customer = q && state.customers.find((c) => c.id === q.customerId);
    if (!q || !customer) {
      showToast("ההצעה לא נמצאה", "error");
      return;
    }
    setState((prev) => {
      // Keep whatever is open now before replacing it, as "הצעה חדשה" does.
      const s = prev.current.quoteId === quoteId ? prev : saveQuoteToState(prev).nextState;
      return {
      ...s,
      ui: { ...s.ui, tab: "quote", customerId: q.customerId },
      current: currentFromQuote(s.current, q, customer),
      };
    });
    clearCurrentForm();
  }

  /** Opens the internal production page (costs, glass, hardware, cutting) for a saved quotation. */
  function openProduction(quoteId?: string) {
    setState((s) => {
      // The open document is saved first so the production page works on its latest version.
      const saved = !quoteId || quoteId === s.current.quoteId ? saveQuoteToState(s).nextState : s;
      const id = quoteId ?? saved.current.quoteId;
      const owner = saved.quotes.find((q) => q.id === id)?.customerId;
      return { ...saved, ui: { ...saved.ui, tab: "production", productionQuoteId: id ?? saved.ui.productionQuoteId, projectQuoteId: id ?? saved.ui.projectQuoteId, customerId: owner ?? saved.ui.customerId } };
    });
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  /** Opens a glass order on the הזמנת זכוכית page; with a quote id and no order id, creates one for that job. */
  function openGlassOrder(target: { orderId?: string; quoteId?: string }) {
    setState((s) => {
      const owner = (quoteId?: string) => s.quotes.find((q) => q.id === quoteId)?.customerId ?? s.ui.customerId;
      if (target.orderId) {
        const quoteId = s.production.glassOrders.find((o) => o.id === target.orderId)?.quoteId;
        return { ...s, ui: { ...s.ui, tab: "glassOrders", glassOrderId: target.orderId, glassSettings: false, customerId: owner(quoteId) } };
      }
      const { production, order } = createGlassOrder(s, target.quoteId);
      return { ...s, production, ui: { ...s.ui, tab: "glassOrders", glassOrderId: order.id, glassSettings: false, customerId: owner(target.quoteId) } };
    });
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  /**
   * Opens a job on an order page. Glass: the job's newest order, or a new one when it has none.
   * Profiles / hardware: the job's order on that page.
   */
  function openOrders(kind: OrderKind, quoteId: string) {
    if (kind === "glass") {
      const latest = [...state.production.glassOrders].filter((o) => o.quoteId === quoteId).sort((a, b) => b.number - a.number)[0];
      openGlassOrder(latest ? { orderId: latest.id } : { quoteId });
      return;
    }
    setState((s) => ({ ...s, ui: { ...s.ui, tab: JOB_PAGE_TAB[kind], orderQuoteId: quoteId, projectQuoteId: quoteId, orderSettings: false, customerId: s.quotes.find((q) => q.id === quoteId)?.customerId ?? s.ui.customerId } }));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  /** Opens the motor price list (הזמנת מנועים ← מחירון מנועים ותריסים). */
  function openMotorSettings() {
    setState((s) => ({ ...s, ui: { ...s.ui, tab: JOB_PAGE_TAB.motors, orderSettings: true } }));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  function updateProduction(fn: (p: AppState["production"]) => AppState["production"]) {
    setState((s) => ({ ...s, production: fn(s.production) }));
  }

  async function deleteQuote(quoteId: string) {
    const q = state.quotes.find((x) => x.id === quoteId);
    if (!q) return;
    const customer = state.customers.find((c) => c.id === q.customerId);
    const label = documentTypeLabel(q.documentType);
    const confirmed = await confirmDestructive(
      `האם אתה בטוח שברצונך למחוק את ה${label} מתאריך ${new Date(q.date).toLocaleDateString("he-IL")}${
        customer ? ` של "${customer.name}"` : ""
      }?`
    );
    if (!confirmed) return;
    setState((s) => ({
      ...s,
      quotes: s.quotes.filter((x) => x.id !== quoteId),
      // Clearing the open copy keeps the next auto-save from bringing the deleted quote back.
      current: s.current.quoteId === quoteId ? emptyCurrentState() : s.current,
    }));
    if (state.current.quoteId === quoteId) clearCurrentForm();
    showToast(`ה${label} נמחקה`, "success");
  }

  async function deleteCustomer(customerId: string) {
    const customer = state.customers.find((c) => c.id === customerId);
    const name = customer?.name ? ` "${customer.name}"` : "";
    const message = `האם אתה בטוח שברצונך למחוק את הלקוח${name}? פעולה זו תמחק גם את כל ההצעות השמורות של הלקוח.`;
    const confirmed = await confirmDestructive(message);
    if (!confirmed) return false;
    setState((s) => ({
      ...s,
      customers: s.customers.filter((c) => c.id !== customerId),
      quotes: s.quotes.filter((q) => q.customerId !== customerId),
      ui: s.ui.customerId === customerId ? { ...s.ui, customerId: undefined } : s.ui,
    }));
    return true;
  }

  function duplicateCustomer(customerId: string) {
    const quoteCount = state.quotes.filter((q) => q.customerId === customerId).length;
    setState((s) => {
      const src = s.customers.find((c) => c.id === customerId);
      if (!src) return s;
      const created: Customer = {
        id: uuid(),
        name: makeDuplicateCustomerName(s, src.name),
        phone: src.phone,
        email: src.email,
        notes: src.notes,
        createdAt: Date.now(),
      };
      let nextNum =
        typeof s.nextPaymentRequestNumber === "number" && s.nextPaymentRequestNumber > 0
          ? Math.floor(s.nextPaymentRequestNumber)
          : 1;
      let nextQuoteNum =
        typeof s.nextQuoteNumber === "number" && s.nextQuoteNumber > 0 ? Math.floor(s.nextQuoteNumber) : 1;
      const clonedQuotes = s.quotes
        .filter((q) => q.customerId === src.id)
        .map((q) => {
          const documentType = normalizeDocumentType(q.documentType);
          if (documentType === "payment_request") {
            const assigned = nextNum;
            nextNum += 1;
            return cloneQuoteForNewCustomer(q, created.id, { documentNumber: assigned });
          }
          // Each copied quote gets its own number so no two quotes share one.
          const quoteNumber = nextQuoteNum;
          nextQuoteNum += 1;
          return { ...cloneQuoteForNewCustomer(q, created.id), quoteNumber };
        });
      return {
        ...s,
        customers: [...s.customers, created],
        quotes: [...s.quotes, ...clonedQuotes],
        nextPaymentRequestNumber: nextNum,
        nextQuoteNumber: nextQuoteNum,
      };
    });
    showToast(
      quoteCount > 0
        ? "הלקוח וההצעות השמורות שוכפלו"
        : "הלקוח שוכפל (לא נמצאו הצעות שמורות ללקוח המקורי)",
      "success"
    );
  }

  /** Copy one saved quote under the same customer, with a fresh number and today's date. */
  function duplicateQuote(quoteId: string) {
    const src = state.quotes.find((q) => q.id === quoteId);
    if (!src) return;
    const label = documentTypeLabel(src.documentType);
    setState((s) => {
      const q = s.quotes.find((x) => x.id === quoteId);
      if (!q) return s;
      const documentType = normalizeDocumentType(q.documentType);
      let nextQuoteNumber =
        typeof s.nextQuoteNumber === "number" && s.nextQuoteNumber > 0 ? Math.floor(s.nextQuoteNumber) : 1;
      let nextPaymentRequestNumber =
        typeof s.nextPaymentRequestNumber === "number" && s.nextPaymentRequestNumber > 0
          ? Math.floor(s.nextPaymentRequestNumber)
          : 1;
      const base = cloneQuoteForNewCustomer(q, q.customerId);
      let copy: Quote;
      if (documentType === "payment_request") {
        copy = { ...base, date: Date.now(), documentNumber: nextPaymentRequestNumber };
        nextPaymentRequestNumber += 1;
      } else {
        copy = { ...base, date: Date.now(), quoteNumber: nextQuoteNumber };
        nextQuoteNumber += 1;
      }
      return {
        ...s,
        quotes: [...s.quotes, copy],
        nextQuoteNumber,
        nextPaymentRequestNumber,
      };
    });
    showToast(`ה${label} שוכפלה`, "success");
  }

  function importCustomers(rows: DraftRow[]) {
    const { customers, added, updated } = applyCustomerImport(state.customers, rows, uuid);
    setState((s) => ({ ...s, customers }));
    const parts = [added ? `${added} לקוחות נוספו` : "", updated ? `${updated} לקוחות עודכנו` : ""].filter(Boolean);
    showToast(parts.length ? `הייבוא הושלם: ${parts.join(", ")}` : "לא נמצאו לקוחות חדשים לייבוא", parts.length ? "success" : "info");
  }

  // ======== PDF EXPORT =========
  const handleExportPdf = async () => {
    if (!state.current.customerName.trim()) {
      showToast("אנא הזן/י שם לקוח לפני יצוא PDF", "error");
      return;
    }
    if (!state.current.items.length && !state.current.freeFormAdditions.length) {
      showToast("ההצעה ריקה. הוסף/י פריטים לפני יצוא PDF.", "error");
      return;
    }

    try {
      // Save the current quote to the system behind the scenes before exporting
      const { nextState, quote, quoteUnchanged, error: saveError } = saveQuoteToState(state);
      if (saveError) {
        showToast(saveError, "error");
        return;
      }
      setState(nextState);

      const result = await exportQuotePdf(
        toCustomerPdfPayload(nextState.current, {
          pdfSaveFolder: nextState.pdfSaveFolder,
          dimensionUnit: nextState.dimensionUnit ?? "cm",
          pdfDateMs: quote?.date,
          quoteUnchanged: quoteUnchanged === true,
          profiles: nextState.profiles,
          manufacturers: nextState.manufacturers,
          glassTypes: nextState.production.settings.glassTypes,
          eklienDefaults: nextState.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS,
        })
      );

      if (result.success === false) {
        showToast(result.error, "error");
        return;
      }

      showToast("ה-PDF נשמר ונפתח — אותו מסמך כמו בהדפסה.", "success");
    } catch (err: any) {
      const msg = err?.message || String(err) || "שגיאה ביצוא PDF";
      showToast(msg, "error");
    }
  };

  const handlePrintPdf = async () => {
    if (!state.current.customerName.trim()) {
      showToast("אנא הזן/י שם לקוח לפני הדפסה", "error");
      return;
    }
    if (!state.current.items.length && !state.current.freeFormAdditions.length) {
      showToast("ההצעה ריקה. הוסף/י פריטים לפני הדפסה.", "error");
      return;
    }

    try {
      const { nextState, quote, error: saveError } = saveQuoteToState(state);
      if (saveError) {
        showToast(saveError, "error");
        return;
      }
      setState(nextState);

      const result = await printQuotePdf(
        toCustomerPdfPayload(nextState.current, {
          pdfSaveFolder: nextState.pdfSaveFolder,
          dimensionUnit: nextState.dimensionUnit ?? "cm",
          pdfDateMs: quote?.date,
          profiles: nextState.profiles,
          manufacturers: nextState.manufacturers,
          glassTypes: nextState.production.settings.glassTypes,
          eklienDefaults: nextState.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS,
        })
      );

      if (result.success === false) {
        showToast(result.error, "error");
        return;
      }

      showToast("ה-PDF נפתח — ניתן להדפיס ולבחור מדפסת מהתפריט.", "success");
    } catch (err: any) {
      const msg = err?.message || String(err) || "שגיאה בהדפסת PDF";
      showToast(msg, "error");
    }
  };

  /**
   * Saves the quote, exports the PDF exactly like יצוא PDF (same folder and file), and opens the customer's WhatsApp
   * chat with that file; with no phone for the customer, shares the PDF instead.
   */
  const handleSendWhatsapp = async () => {
    const phone = normalizeWhatsappPhone(customerPhoneFor(state));
    if (!state.current.customerName.trim()) {
      showToast("אנא הזן/י שם לקוח לפני שליחה", "error");
      return;
    }
    if (!state.current.items.length && !state.current.freeFormAdditions.length) {
      showToast("ההצעה ריקה. הוסף/י פריטים לפני שליחה.", "error");
      return;
    }
    try {
      const { nextState, quote, quoteUnchanged, error: saveError } = saveQuoteToState(state);
      if (saveError) {
        showToast(saveError, "error");
        return;
      }
      setState(nextState);
      const payload = toCustomerPdfPayload(nextState.current, {
        pdfSaveFolder: nextState.pdfSaveFolder,
        dimensionUnit: nextState.dimensionUnit ?? "cm",
        pdfDateMs: quote?.date,
        quoteUnchanged: quoteUnchanged === true,
        profiles: nextState.profiles,
        manufacturers: nextState.manufacturers,
        glassTypes: nextState.production.settings.glassTypes,
        eklienDefaults: nextState.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS,
      });
      // Desktop: the same file as יצוא PDF, saved in the PDF folder but not opened in a viewer. Browser / phone: built
      // in memory, so it can go to the share sheet (or be downloaded once) instead of opening a tab.
      let savedPath: string | undefined;
      let bytes: Uint8Array | undefined;
      if (isTauri()) {
        const exported = await exportQuotePdf(payload, { openAfterSave: false });
        if (exported.success === false) {
          showToast(exported.error, "error");
          return;
        }
        savedPath = exported.savedPath;
      } else {
        const built = await buildQuotePdfForSharing(payload);
        if (built.success === false) {
          showToast(built.error, "error");
          return;
        }
        bytes = built.bytes;
      }
      const filename = getPdfFilename(
        payload.customerName,
        payload.pdfDateMs,
        normalizeDocumentType(payload.documentType),
        payload.documentNumber,
        pdfCompanyNames(payload.items)
      );
      const documentType = normalizeDocumentType(nextState.current.documentType);
      const message = buildWhatsappMessage({
        customerName: nextState.current.customerName,
        documentLabel: documentTypeLabel(documentType),
        documentNumber: documentType === "payment_request" ? quote?.documentNumber : quote?.quoteNumber ?? nextState.current.quoteNumber,
        title: nextState.current.title,
        grandTotal: quote?.totals?.grand,
        showTotal: nextState.current.showTotals !== false,
        companyName: nextState.rfqSettings?.companyDefaults?.name,
      });
      const result = await sendPdfOnWhatsapp({ savedPath, bytes, filename, phone, message });
      if (result.success === false) {
        showToast(result.error, "error");
        return;
      }
      showToast(whatsappSentMessage(result), "success");
    } catch (err: any) {
      showToast(err?.message || String(err) || "שגיאה בשליחה לוואטסאפ", "error");
    }
  };

  const handleOpenPdfFolder = async () => {
    const result = await openPdfSaveFolder(
      state.pdfSaveFolder,
      state.current.documentType
    );
    if (result.success) {
      showToast("התיקייה נפתחה", "success");
    } else {
      showToast(result.error || "לא ניתן לפתוח את התיקייה", "error");
    }
  };

  // Export last quote for customer from לקוחות page
  function exportLastQuoteForCustomer(customerId: string) {
    const hasQuote = state.quotes.some((q) => q.customerId === customerId);
    if (!hasQuote) {
      showToast("אין הצעה שמורה ללקוח זה", "error");
      return;
    }
    openLastQuoteForCustomer(customerId);
    setTimeout(() => {
      handleExportPdf();
    }, 0);
  }

  /** ======= Settings dialog: profiles CRUD ======= */
  const profileFormRef = useRef<HTMLDivElement>(null);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const addonFormRef = useRef<HTMLDivElement>(null);

  const [profileDraft, setProfileDraft] = useState<{
    id?: string;
    name: string;
    unitPrice: string;
    manufacturerId?: string;
  }>({ name: "", unitPrice: "" });
  const [companyDraft, setCompanyDraft] = useState<{ name: string; logoUrl?: string }>({ name: "" });
  const companyLogoInputRef = useRef<HTMLInputElement>(null);

  /** Inline edit in profiles table: which cell (profile id + field) and draft value */
  const [editingProfileCell, setEditingProfileCell] = useState<{ id: string; field: "name" | "unitPrice" } | null>(null);
  const [editingProfileValue, setEditingProfileValue] = useState("");

  /** בדיקת מחירי שוק per profile (profiles settings) */
  const profileMarket = useProfileMarket(state, setState);
  const [expandedMarketProfile, setExpandedMarketProfile] = useState<string | null>(null);
  const [expandedSpecProfile, setExpandedSpecProfile] = useState<string | null>(null);
  /** עלות למ״ר: expense of a 1 m² sample of each profile, from the production price list. */
  const [expandedCostProfile, setExpandedCostProfile] = useState<string | null>(null);
  const profileCosts = useMemo(
    () => profileUnitCosts(state.profiles, state.production.settings, effectiveCatalog(state.production.settings), state.shutterMotors, state.addons),
    [state.profiles, state.production.settings, state.shutterMotors, state.addons]
  );
  async function checkAllProfilesMarket() {
    const ids = state.profiles.map((p) => p.id);
    if (!ids.length) return;
    const costNote =
      state.marketSettings.mode === "gemini"
        ? "החיפוש דרך Gemini בחינם (במסלול החינמי יש מגבלת בקשות ליום — אם נחסמים, ממתינים ומנסים שוב)."
        : state.marketSettings.mode === "proxy"
          ? "העלות לפי שרת הביניים."
          : `כל בדיקה עולה כ-1–3 ₪ (סה״כ כ-${ids.length}–${ids.length * 3} ₪).`;
    const ok = await confirmDestructive(
      `לבדוק מחיר שוק ל-${ids.length} פרופילים? כל בדיקה מחפשת באינטרנט 1–3 דקות. ${costNote}`,
      { title: "בדיקת מחירי שוק", okLabel: "כן, לבדוק", cancelLabel: "ביטול" }
    );
    if (ok) void profileMarket.check(ids);
  }

  /** ======= Settings dialog: addons CRUD ======= */
  const [addonDraft, setAddonDraft] = useState<{
    id?: string;
    name: string;
    price: string;
  }>({ name: "", price: "" });

  /** Inline edit in addons table: which cell (addon id + field) and draft value */
  const [editingAddonCell, setEditingAddonCell] = useState<{ id: string; field: "name" | "price" } | null>(null);
  const [editingAddonValue, setEditingAddonValue] = useState("");

  /** Move a saved document along: draft → sent → approved / rejected. */
  function setQuoteStatus(quoteId: string, status: QuoteStatus) {
    setState((s) => {
      const next = { ...s, quotes: s.quotes.map((q) => (q.id === quoteId ? { ...q, status, statusChangedAt: Date.now() } : q)) };
      // Approved: the job appears under עבודות ביצוע, with its supplier request prepared (saved, never sent).
      return status === "approved" ? ensureSupplierRequest(next, quoteId) : next;
    });
    const q = state.quotes.find((x) => x.id === quoteId);
    if (status === "approved" && q?.documentType !== "payment_request") showToast("ההצעה אושרה ונוספה לעבודות ביצוע — בקשה לספק הוכנה לבדיקה", "success");
  }

  /** Opens an approved job under עבודות ביצוע, on its first section (ייצור ועלויות) unless another is given. */
  function openProject(quoteId: string, section: AppTab = "jobHome") {
    const q = state.quotes.find((x) => x.id === quoteId);
    if (!q) return;
    setState((s) => {
      const base = { ...s, ui: { ...s.ui, projectQuoteId: quoteId, customerId: q.customerId } };
      return sectionState(ensureSupplierRequest(base, quoteId), quoteId, section);
    });
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  /** The state with one section of a job open (the page ids each section reads). */
  function sectionState(s: AppState, quoteId: string, section: AppTab): AppState {
    const ui = { ...s.ui, projectQuoteId: quoteId, orderSettings: false, glassSettings: false, settingsOpen: false, profilesSettingsOpen: false };
    if (section === "production") return { ...s, ui: { ...ui, tab: "production", productionQuoteId: quoteId } };
    if (section === "glassOrders") {
      const latest = [...s.production.glassOrders].filter((o) => o.quoteId === quoteId).sort((a, b) => b.number - a.number)[0];
      if (latest) return { ...s, ui: { ...ui, tab: "glassOrders", glassOrderId: latest.id } };
      const { production, order } = createGlassOrder(s, quoteId);
      return { ...s, production, ui: { ...ui, tab: "glassOrders", glassOrderId: order.id } };
    }
    if (section === "rfq") {
      const quote = s.quotes.find((q) => q.id === quoteId);
      const mine = quote ? projectRequests(s, quote) : [];
      const draftIsMine = s.rfqDraft && mine.some((r) => r.id === s.rfqDraft!.id);
      // Open the job's newest request, unless one of its requests is already open (maybe with unsaved edits).
      const rfqDraft = draftIsMine ? s.rfqDraft : mine[0] ? structuredClone(mine[0]) : s.rfqDraft;
      return { ...s, rfqDraft, ui: { ...ui, tab: "rfq" } };
    }
    if (section in JOB_PAGE_KIND) return { ...s, ui: { ...ui, tab: section, orderQuoteId: quoteId } };
    return { ...s, ui: { ...ui, tab: section } };
  }

  function openSection(section: AppTab) {
    const id = state.ui.projectQuoteId;
    if (!id) return navigateTo(section);
    setState((s) => sectionState(s, id, section));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  function navigateTo(tab: AppState["ui"]["tab"]) {
    setState((s) => ({ ...s, ui: { ...s.ui, tab, settingsOpen: false, profilesSettingsOpen: false, orderSettings: false, glassSettings: false } }));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }
  // Settings and the catalog return to the page they were opened from (the open customer / quote / job stay as they were).
  const returnTabRef = useRef<AppState["ui"]["tab"]>("customers");
  useEffect(() => {
    if (state.ui.tab !== "settings" && state.ui.tab !== "catalog") returnTabRef.current = state.ui.tab;
  }, [state.ui.tab]);
  function closeSettings() {
    navigateTo(returnTabRef.current);
  }

  /** ======= Customers first: the customer's card is the starting point for their documents and orders ======= */
  const [customerForm, setCustomerForm] = useState<{ mode: "new" } | { mode: "edit"; id: string } | null>(null);

  function openCustomer(customerId: string) {
    setState((s) => ({ ...s, ui: { ...s.ui, tab: "customer", customerId, settingsOpen: false, profilesSettingsOpen: false, orderSettings: false, glassSettings: false } }));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  function submitCustomerForm(draft: CustomerDraft) {
    if (!customerForm) return;
    if (customerForm.mode === "new") {
      const created: Customer = { id: uuid(), name: draft.name, phone: draft.phone.trim() || undefined, email: draft.email.trim() || undefined, notes: draft.notes.trim() || undefined, createdAt: Date.now() };
      setState((s) => ({ ...s, customers: [...s.customers, created], ui: { ...s.ui, tab: "customer", customerId: created.id } }));
      showToast(`הלקוח "${created.name}" נוסף`, "success");
    } else {
      const id = customerForm.id;
      setState((s) => {
        const before = s.customers.find((c) => c.id === id);
        if (!before) return s;
        const after: Customer = { ...before, name: draft.name, phone: draft.phone.trim() || undefined, email: draft.email.trim() || undefined, notes: draft.notes.trim() || undefined };
        // The open document finds its customer by name: keep it pointing at the same customer.
        const openIsTheirs = s.current.quoteId ? s.quotes.find((q) => q.id === s.current.quoteId)?.customerId === id : s.current.customerName.trim() === before.name;
        return {
          ...s,
          customers: s.customers.map((c) => (c.id === id ? after : c)),
          current: openIsTheirs ? { ...s.current, customerName: after.name, customerPhone: after.phone ?? "", customerEmail: after.email ?? "", customerNotes: after.notes ?? "" } : s.current,
        };
      });
      showToast("פרטי הלקוח עודכנו", "success");
    }
    setCustomerForm(null);
  }

  /** New empty quotation already addressed to this customer. */
  function newQuoteForCustomer(customerId: string) {
    const c = state.customers.find((x) => x.id === customerId);
    if (!c) return;
    setState((s) => {
      const { nextState } = saveQuoteToState(s);
      return {
        ...nextState,
        ui: { ...nextState.ui, tab: "quote", customerId },
        current: { ...emptyCurrentState(), customerName: c.name, customerPhone: c.phone ?? "", customerEmail: c.email ?? "", customerNotes: c.notes ?? "" },
      };
    });
    clearCurrentForm();
    setActiveProfileId(undefined);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  /** "Back" from a job page: to the customer's card when the job is theirs, otherwise to the page's own list. */
  function backFromJob(_quoteId: string | undefined, fallback: () => void) {
    if (projectQuote) navigateTo("projects");
    else fallback();
  }
  function openProfilesSettings() {
    navigateTo("catalog");
  }
  function closeProfilesSettings() {
    navigateTo(returnTabRef.current);
    setProfileDraft({ name: "", unitPrice: "" });
    setAddonDraft({ name: "", price: "" });
    setEditingProfileCell(null);
    setEditingAddonCell(null);
  }

  function startProfileCellEdit(id: string, field: "name" | "unitPrice", currentValue: string | number) {
    setEditingProfileCell({ id, field });
    setEditingProfileValue(field === "unitPrice" ? String(currentValue) : String(currentValue));
  }

  function commitProfileCellEdit() {
    if (!editingProfileCell) return;
    const { id, field } = editingProfileCell;
    setState((s) => ({
      ...s,
      profiles: s.profiles.map((p) =>
        p.id !== id
          ? p
          : field === "name"
            ? { ...p, name: editingProfileValue.trim() || p.name }
            : { ...p, unitPrice: parseLooseNumber(editingProfileValue) ?? p.unitPrice }
      ),
    }));
    setEditingProfileCell(null);
  }

  function cancelProfileCellEdit() {
    setEditingProfileCell(null);
  }

  function startAddonCellEdit(id: string, field: "name" | "price", currentValue: string) {
    setEditingAddonCell({ id, field });
    setEditingAddonValue(currentValue);
  }

  function commitAddonCellEdit() {
    if (!editingAddonCell) return;
    const { id, field } = editingAddonCell;
    setState((s) => ({
      ...s,
      addons: s.addons.map((a) =>
        a.id !== id
          ? a
          : field === "name"
            ? { ...a, name: editingAddonValue.trim() || a.name }
            : { ...a, price: editingAddonValue.trim() !== "" ? editingAddonValue : a.price }
      ),
    }));
    setEditingAddonCell(null);
  }

  function cancelAddonCellEdit() {
    setEditingAddonCell(null);
  }

  /** A new price profile with its fields read from the name (the typed name is kept). */
  function analyzedProfile(s: AppState, p: Profile): Profile {
    return organizeProfiles([p], linkCatalog(s.production.settings), { rename: false })[0];
  }

  function updateProfile(id: string, patch: Partial<Profile>) {
    setState((s) => ({ ...s, profiles: s.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  }

  function openProfileSpec(id: string) {
    setExpandedSpecProfile(id);
    setTimeout(() => document.getElementById(`profile-row-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }

  function addProfile() {
    const name = profileDraft.name.trim() || `פרופיל חדש`;
    const unitPrice = parseLooseNumber(profileDraft.unitPrice) || 0;
    const manufacturerId = profileDraft.manufacturerId;
    setState((s) => ({
      ...s,
      profiles: [...s.profiles, analyzedProfile(s, { id: uuid(), name, unitPrice, manufacturerId })],
    }));
    setProfileDraft({ name: "", unitPrice: "", manufacturerId });
  }

  function setProfileManufacturer(id: string, manufacturerId: string | undefined) {
    setState((s) => ({
      ...s,
      profiles: s.profiles.map((p) => (p.id === id ? { ...p, manufacturerId } : p)),
    }));
  }

  async function pickCompanyLogo(file: File | undefined) {
    if (!file) return;
    try {
      const logoUrl = await logoFileToPngDataUrl(file);
      setCompanyDraft((d) => ({ ...d, logoUrl }));
    } catch {
      showToast("לא ניתן לקרוא את קובץ הלוגו. בחר/י קובץ תמונה (PNG, JPG, SVG).", "error");
    }
  }

  function addCompany() {
    const name = companyDraft.name.trim();
    if (!name) {
      showToast("אנא הזן/י שם חברה", "error");
      return;
    }
    setState((s) => ({
      ...s,
      manufacturers: [...s.manufacturers, { id: `mfr-${uuid()}`, name, logoUrl: companyDraft.logoUrl }],
    }));
    setCompanyDraft({ name: "" });
    if (companyLogoInputRef.current) companyLogoInputRef.current.value = "";
  }

  async function deleteCompany(id: string) {
    const company = state.manufacturers.find((m) => m.id === id);
    if (!company || company.builtin) return;
    const used = state.profiles.filter((p) => p.manufacturerId === id).length;
    const confirmed = await confirmDestructive(
      `האם למחוק את החברה "${company.name}"?${used ? ` ${used} פרופילים יישארו ללא חברה.` : ""}`
    );
    if (!confirmed) return;
    setState((s) => ({
      ...s,
      manufacturers: s.manufacturers.filter((m) => m.id !== id),
      profiles: s.profiles.map((p) => (p.manufacturerId === id ? { ...p, manufacturerId: undefined } : p)),
    }));
  }

  /** Add a profile from the quote page dropdown; returns the new profile id and selects it. */
  function addProfileQuick(name: string, unitPrice: number, manufacturerId?: string): string {
    const trimmedName = name.trim() || `פרופיל חדש`;
    const price = parseLooseNumber(String(unitPrice)) || 0;
    const id = uuid();
    setState((s) => ({
      ...s,
      profiles: [...s.profiles, analyzedProfile(s, { id, name: trimmedName, unitPrice: price, manufacturerId })],
    }));
    setActiveProfileId(id);
    setItemEditor((e) => ({
      ...e,
      profileId: id,
      profileName: trimmedName,
      unitPrice: String(price),
      priceBasis: "per_m2",
    }));
    return id;
  }

  /** Update an existing profile from the quote page profile popup; keeps row labels in sync by profile id. */
  function updateProfileQuick(id: string, name: string, unitPrice: number, manufacturerId?: string) {
    const trimmedName = name.trim() || `פרופיל חדש`;
    const price = parseLooseNumber(String(unitPrice)) || 0;
    setState((s) => ({
      ...s,
      profiles: s.profiles.map((p) =>
        p.id === id ? { ...p, name: trimmedName, unitPrice: price, manufacturerId } : p
      ),
      current: {
        ...s.current,
        items: s.current.items.map((it) =>
          it.profileId === id ? { ...it, profileName: trimmedName } : it
        ),
      },
    }));
    if (activeProfileId === id) {
      setItemEditor((e) => ({
        ...e,
        profileName: trimmedName,
        unitPrice: String(price),
        priceBasis: "per_m2",
      }));
    }
  }
  function editProfile(p: Profile) {
    setAddonDraft({ name: "", price: "" }); // exit addon edit mode
    setProfileDraft({ id: p.id, name: p.name, unitPrice: String(p.unitPrice), manufacturerId: p.manufacturerId });
  }
  function closeProfileDialog() {
    setProfileDialogOpen(false);
    setProfileDraft((d) => ({ name: "", unitPrice: "", manufacturerId: d.manufacturerId }));
  }

  function saveProfileEdit() {
    if (!profileDraft.id) return;
    setState((s) => ({
      ...s,
      profiles: s.profiles.map((p) =>
        p.id === profileDraft.id
          ? {
              ...p,
              name: profileDraft.name.trim() || p.name,
              unitPrice: parseLooseNumber(profileDraft.unitPrice),
              manufacturerId: profileDraft.manufacturerId,
            }
          : p
      ),
    }));
    setProfileDraft({ name: "", unitPrice: "" });
  }
  async function deleteProfile(id: string) {
    const p = state.profiles.find((x) => x.id === id);
    const label = p?.name ? ` "${p.name}"` : "";
    const confirmed = await confirmDestructive(
      `האם אתה בטוח שברצונך למחוק את הפרופיל${label}?`
    );
    if (!confirmed) return;
    setState((s) => {
      const { [id]: _removed, ...profileMarket } = s.profileMarket;
      return { ...s, profiles: s.profiles.filter((x) => x.id !== id), profileMarket };
    });
    if (activeProfileId === id) setActiveProfileId(undefined);
  }

  function addAddon() {
    const name = addonDraft.name.trim() || `תוספת חדשה`;
    const price = addonDraft.price.trim() || "0";
    setState((s) => ({
      ...s,
      addons: [...s.addons, { id: uuid(), name, price, checked: false }],
    }));
    setAddonDraft({ name: "", price: "" });
  }

  function editAddon(a: Addon) {
    setProfileDraft({ name: "", unitPrice: "" }); // exit profile edit mode
    setAddonDraft({ id: a.id, name: a.name, price: a.price });
    setTimeout(() => addonFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  function saveAddonEdit() {
    if (!addonDraft.id) return;
    setState((s) => ({
      ...s,
      addons: s.addons.map((a) =>
        a.id === addonDraft.id
          ? {
              ...a,
              name: addonDraft.name.trim() || a.name,
              price: addonDraft.price.trim() || a.price,
            }
          : a
      ),
    }));
    setAddonDraft({ name: "", price: "" });
  }

  async function deleteAddon(id: string) {
    const a = state.addons.find((x) => x.id === id);
    const label = a?.name ? ` "${a.name}"` : "";
    const confirmed = await confirmDestructive(
      `האם אתה בטוח שברצונך למחוק את התוספת${label}?`
    );
    if (!confirmed) return;
    setState((s) => ({
      ...s,
      addons: s.addons.filter((x) => x.id !== id),
    }));
  }

  /** ======= Settings: PDF Save Folder ======= */
  async function selectPdfSaveFolder() {
    if (!isTauri()) {
      showToast("פונקציה זו זמינה רק באפליקציה", "error");
      return;
    }

    try {
      const dialogModule = await import("@tauri-apps/plugin-dialog");
      const fsModule = await import("@tauri-apps/plugin-fs");
      
      const selected = await dialogModule.open({
        directory: true,
        multiple: false,
        title: "בחר תיקייה לשמירת קבצי PDF",
        defaultPath: state.pdfSaveFolder || undefined,
      });

      if (selected) {
        // Handle both string and array responses
        const folderPath = typeof selected === "string" ? selected : (Array.isArray(selected) && selected.length > 0 ? selected[0] : null);
        
        if (folderPath) {
          // Request permission for the selected folder
          try {
            // In Tauri 2.0, when a folder is selected via dialog, we need to scope it
            // The dialog should automatically grant permission, but let's explicitly scope it
            const exists = await fsModule.exists(folderPath);
            if (!exists) {
              showToast(`התיקייה לא קיימת: ${folderPath}`, "error");
              return;
            }
            
            // Request scope for the folder recursively (to allow subdirectories)
            try {
              console.log("Requesting scope for selected folder:", folderPath);
              console.log("Available fsModule methods:", Object.keys(fsModule));
              
              const fsModuleAny = fsModule as any;
              if (typeof fsModuleAny.scope === "function") {
                await fsModuleAny.scope(folderPath, { recursive: true });
                console.log("✓ Scope granted for folder:", folderPath);
              } else if (fsModuleAny.allowScope) {
                await fsModuleAny.allowScope(folderPath, { recursive: true });
                console.log("✓ Scope granted for folder (via allowScope):", folderPath);
              } else {
                console.warn("⚠ No scope method found. Available methods:", Object.keys(fsModule));
              }
            } catch (scopeError: any) {
              console.error("❌ Scope error in folder selection:", {
                message: scopeError?.message,
                name: scopeError?.name,
                stack: scopeError?.stack,
                fullError: JSON.stringify(scopeError, Object.getOwnPropertyNames(scopeError), 2)
              });
              // Continue anyway - the folder might already be in scope from dialog selection
            }
            
            setState((s) => ({ ...s, pdfSaveFolder: folderPath }));
            showToast(`תיקיית שמירה עודכנה: ${folderPath}`, "success");
          } catch (permError: any) {
            console.error("Error verifying folder permissions:", permError);
            showToast(`שגיאה באימות הרשאות לתיקייה: ${permError?.message || permError}`, "error");
          }
        }
      }
    } catch (error: any) {
      console.error("Error selecting folder:", error);
      showToast(`שגיאה בבחירת תיקייה: ${error?.message || error}`, "error");
    }
  }

  function clearPdfSaveFolder() {
    setState((s) => ({ ...s, pdfSaveFolder: undefined }));
    showToast("תיקיית שמירה אופסה - יישמר בשולחן העבודה", "info");
  }

  /** The customer being worked on: the one whose card is open, or the owner of the open document / job. */
  const activeCustomer = (() => {
    const c = state.customers.find((x) => x.id === state.ui.customerId);
    if (!c) return undefined;
    if (state.ui.tab === "quote") {
      const owner = state.current.quoteId ? state.quotes.find((q) => q.id === state.current.quoteId)?.customerId : undefined;
      if (owner ? owner !== c.id : state.current.customerName.trim() !== c.name) return undefined;
    }
    return c;
  })();
  /** The approved job open under עבודות ביצוע (only while on one of its sections). */
  const projectQuote = (() => {
    const q = state.quotes.find((x) => x.id === state.ui.projectQuoteId);
    return q && isProjectQuote(q) ? q : undefined;
  })();
  const inProject = Boolean(projectQuote && PROJECT_TABS.includes(state.ui.tab));
  /** The open customer's folder, shown in the quote pages' breadcrumb. */
  const contextPage: string | null = state.ui.tab === "quote" ? documentTypeLabel(state.current.documentType) : null;

  /** What + does on this page (phones: the raised button; wide screens: the button at the top of the menu). */
  const addAction: AddAction | undefined = (() => {
    const t = state.ui.tab;
    if (t === "customers" || t === "quotes" || t === "dashboard") return { label: "לקוח חדש", run: () => setCustomerForm({ mode: "new" }) };
    if (t === "customer" && state.ui.customerId) return { label: "הצעת מחיר חדשה", run: () => newQuoteForCustomer(state.ui.customerId!) };
    if (t === "quote") return { label: "הוספת מוצר", run: () => window.dispatchEvent(new CustomEvent("aluprice:add-item")) };
    if (t === "catalog") return { label: "פרופיל חדש", run: () => (setProfileDraft((d) => ({ name: "", unitPrice: "", manufacturerId: d.manufacturerId })), setProfileDialogOpen(true)) };
    if (inProject && projectQuote) {
      if (t === "glassOrders" && !state.ui.glassSettings)
        return {
          label: "הזמנת זכוכית נוספת",
          run: () =>
            setState((s) => {
              const { production, order } = createGlassOrder(s, projectQuote.id);
              return { ...s, production, ui: { ...s.ui, glassOrderId: order.id, glassSettings: false } };
            }),
        };
      if (t === "rfq") return { label: "בקשה חדשה לספק", run: () => window.dispatchEvent(new CustomEvent("aluprice:new-project-request")) };
    }
    return undefined;
  })();

  /** ======= UI ========= */
  return (
    <div className="app-shell">
      <AppSidebar
        tab={state.ui.tab}
        onNavigate={navigateTo}
        addAction={addAction}
        customer={activeCustomer ? { id: activeCustomer.id, name: activeCustomer.name } : undefined}
        onOpenCustomer={openCustomer}
        project={projectQuote ? { id: projectQuote.id, label: `${customerName(state.customers, projectQuote.customerId)} · ${quoteDisplayNumber(projectQuote)}` } : undefined}
        onOpenProject={(id) => openProject(id)}
        cloud={cloud}
        onOpenCloud={() => setCloudOpen(true)}
      />
      {cloudOpen && <CloudDialog sync={cloud} onClose={() => setCloudOpen(false)} />}
      <main className="app-main">
        {activeCustomer && contextPage !== null && (
          <CustomerContextBar customerName={activeCustomer.name} page={contextPage} onCustomers={() => navigateTo("customers")} onCustomer={() => openCustomer(activeCustomer.id)} />
        )}
        {inProject && projectQuote && (
          <ProjectHeader
            state={state}
            quote={projectQuote}
            tab={state.ui.tab}
            onSection={openSection}
            onBack={() => navigateTo("projects")}
            onOpenQuote={openQuote}
            onSetStatus={setQuoteStatus}
            onUpdateProduction={updateProduction}
          />
        )}
        {customerForm && (
          <CustomerFormDialog
            title={customerForm.mode === "new" ? "לקוח חדש" : "עריכת פרטי לקוח"}
            submitLabel={customerForm.mode === "new" ? "הוספה ופתיחת כרטיס" : "שמירה"}
            initial={customerForm.mode === "edit" ? state.customers.find((c) => c.id === customerForm.id) : undefined}
            existingNames={state.customers.filter((c) => customerForm.mode === "new" || c.id !== customerForm.id).map((c) => c.name)}
            onSubmit={submitCustomerForm}
            onClose={() => setCustomerForm(null)}
          />
        )}
        {/* Pages */}
        {state.ui.tab === "home" ? (
          <HomePage state={state} onNavigate={navigateTo} />
        ) : state.ui.tab === "jobHome" ? (
          projectQuote ? (
            <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
              <JobHubPage state={state} quote={projectQuote} onSection={openSection} />
            </React.Suspense>
          ) : (
            <HomePage state={state} onNavigate={navigateTo} />
          )
        ) : state.ui.tab === "projects" ? (
          <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
            <ProjectsPage state={state} onOpenProject={(id) => openProject(id)} onOpenCustomers={() => navigateTo("customers")} onOpenAllRequests={() => setState((s) => ({ ...s, ui: { ...s.ui, tab: "rfq", projectQuoteId: undefined } }))} />
          </React.Suspense>
        ) : state.ui.tab === "analytics" ? (
          <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
            <AnalyticsPage state={state} onOpenProject={(id) => openProject(id)} />
          </React.Suspense>
        ) : state.ui.tab === "quotes" || state.ui.tab === "dashboard" || state.ui.tab === "customers" ? (
          <QuotesPage
            onOpenCustomer={openCustomer}
            onNewCustomer={() => setCustomerForm({ mode: "new" })}
            onImportCustomers={importCustomers}
            onNewQuoteForCustomer={newQuoteForCustomer}
            quotes={state.quotes}
            customers={state.customers}
            onOpenQuote={openQuote}
            onSetStatus={setQuoteStatus}
          />
        ) : state.ui.tab === "quote" ? (
          <QuotePage
            state={state}
            itemEditor={itemEditor}
            activeProfileId={activeProfileId}
            updateCurrent={updateCurrent}
            setItemEditor={setItemEditor}
            setActiveProfileId={setActiveProfileId}
            openProfilesSettings={openProfilesSettings}
            onAddItem={(draft) => addItem(draft ?? itemEditor)}
            onResetItemEditor={resetItemEditor}
            onRemoveItem={removeItem}
            onEditItem={editItem}
            onUpdateItem={updateItem}
            onMoveItemUp={moveItemUp}
            onMoveItemDown={moveItemDown}
            onAddFreeFormAddition={addFreeFormAddition}
            onUpdateFreeFormAddition={updateFreeFormAddition}
            onRemoveFreeFormAddition={removeFreeFormAddition}
            onReorderFreeFormAdditions={reorderFreeFormAdditions}
            onSaveQuote={saveQuote}
            isSaved={Boolean(savedQuote) && !hasUnsavedChanges}
            hasUnsavedChanges={hasUnsavedChanges}
            onExportPdf={handleExportPdf}
            onPrintPdf={handlePrintPdf}
            onSendWhatsapp={handleSendWhatsapp}
            whatsappPhone={customerPhoneFor(state)}
            showPdfFolderControl={isTauri()}
            pdfSaveFolder={state.pdfSaveFolder}
            onOpenPdfFolder={handleOpenPdfFolder}
            dimensionUnit={state.dimensionUnit ?? "cm"}
            onAddProfileQuick={addProfileQuick}
            onUpdateProfileQuick={updateProfileQuick}
            onEklienDefaults={saveEklienDefaults}
            onAddConfiguredLines={addConfiguredLines}
            onDuplicateItem={duplicateItem}
            onRemapQuoteProfiles={remapQuoteProfiles}
            savedQuote={state.quotes.find((q) => q.id === state.current.quoteId)}
            onSetQuoteStatus={setQuoteStatus}
            onOpenProduction={() => {
              if (state.current.quoteId) openProject(state.current.quoteId);
            }}
          />
        ) : state.ui.tab === "rfq" ? (
          <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
            {inProject && projectQuote && hasEklienLines(projectQuote, state) && (
              <EklienJobOrderCard
                state={state}
                quote={projectQuote}
                pdfSaveFolder={state.pdfSaveFolder}
                showToast={showToast}
                onSaveRequest={(req) =>
                  setState((s) => {
                    const exists = s.supplierRequests.some((r) => r.id === req.id);
                    return {
                      ...s,
                      supplierRequests: exists ? s.supplierRequests.map((r) => (r.id === req.id ? req : r)) : [...s.supplierRequests, req],
                      nextSupplierRequestNumber: exists ? s.nextSupplierRequestNumber : Math.max(s.nextSupplierRequestNumber, (req.number ?? 0) + 1),
                      rfqDraft: s.rfqDraft?.id === req.id ? req : s.rfqDraft,
                    };
                  })
                }
              />
            )}
            <RfqPage
              key={inProject ? `project-${projectQuote?.id}` : "all"}
              slice={rfqSlice}
              onChange={updateRfqSlice}
              appDimensionUnit={state.dimensionUnit ?? "cm"}
              pdfSaveFolder={state.pdfSaveFolder}
              showToast={showToast}
              onConvertToCustomerQuote={inProject ? undefined : convertRfqToCustomerQuote}
              project={
                inProject && projectQuote
                  ? {
                      quoteId: projectQuote.id,
                      requestIds: projectRequests(state, projectQuote).map((r) => r.id),
                      prepare: () => {
                        setState((s) => ({ ...s, rfqDraft: supplierRequestFromQuote(s, projectQuote) }));
                      },
                    }
                  : undefined
              }
            />
          </React.Suspense>
        ) : state.ui.tab === "customer" && state.ui.customerId ? (
          <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
            <CustomerHubPage
              state={state}
              customerId={state.ui.customerId}
              onBack={() => navigateTo("customers")}
              onEdit={() => setCustomerForm({ mode: "edit", id: state.ui.customerId! })}
              onNewQuote={() => newQuoteForCustomer(state.ui.customerId!)}
              onOpenQuote={openQuote}
              onDuplicateQuote={duplicateQuote}
              onDeleteQuote={deleteQuote}
              onSetStatus={setQuoteStatus}
              onOpenProject={(id) => openProject(id)}
              onDuplicateCustomer={() => duplicateCustomer(state.ui.customerId!)}
              onDeleteCustomer={async () => {
                const id = state.ui.customerId!;
                if (await deleteCustomer(id)) navigateTo("customers");
              }}
              onOpenPdfFolder={isTauri() ? handleOpenPdfFolder : undefined}
            />
          </React.Suspense>
        ) : state.ui.tab === "production" ? (
          <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
            <ProductionPage
              embedded={inProject}
              state={state}
              quoteId={state.ui.productionQuoteId}
              initialCustomerId={state.ui.customerId}
              unsavedForQuote={state.current.quoteId === state.ui.productionQuoteId && hasUnsavedChanges}
              onSelectQuote={(id) =>
                id ? setState((s) => ({ ...s, ui: { ...s.ui, productionQuoteId: id } })) : backFromJob(state.ui.productionQuoteId, () => setState((s) => ({ ...s, ui: { ...s.ui, productionQuoteId: id } })))
              }
              onUpdateProduction={updateProduction}
              onOpenQuote={openQuote}
              onSetStatus={setQuoteStatus}
              onOpenOrders={openOrders}
              showToast={showToast}
            />
          </React.Suspense>
        ) : state.ui.tab === "glassOrders" ? (
          <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
            <GlassOrdersPage
              embedded={inProject}
              state={state}
              orderId={state.ui.glassOrderId}
              initialCustomerId={state.ui.customerId}
              onSelectOrder={(id) => {
                const select = () => setState((s) => ({ ...s, ui: { ...s.ui, glassOrderId: id, glassSettings: false } }));
                if (id) select();
                else backFromJob(state.production.glassOrders.find((o) => o.id === state.ui.glassOrderId)?.quoteId, select);
              }}
              settingsOpen={!!state.ui.glassSettings}
              onSettingsOpen={(open) => {
                setState((s) => ({ ...s, ui: { ...s.ui, glassSettings: open } }));
                if (typeof window !== "undefined") window.scrollTo({ top: 0 });
              }}
              onUpdateProduction={updateProduction}
              onOpenProduction={openProduction}
              onOpenQuote={openQuote}
              onOpenOrders={openOrders}
              showToast={showToast}
            />
          </React.Suspense>
        ) : state.ui.tab in JOB_PAGE_KIND ? (
          <React.Suspense fallback={<div className="card p-6 text-center text-slate-500">…</div>}>
            <JobOrdersPage
              embedded={inProject}
              key={state.ui.tab}
              kind={JOB_PAGE_KIND[state.ui.tab as keyof typeof JOB_PAGE_KIND]}
              state={state}
              quoteId={state.ui.orderQuoteId}
              onSelectQuote={(id) => {
                const select = () => setState((s) => ({ ...s, ui: { ...s.ui, orderQuoteId: id, orderSettings: false } }));
                if (id) select();
                else backFromJob(state.ui.orderQuoteId, select);
              }}
              initialCustomerId={state.ui.customerId}
              settingsOpen={!!state.ui.orderSettings}
              onSettingsOpen={(open) => {
                setState((s) => ({ ...s, ui: { ...s.ui, orderSettings: open } }));
                if (typeof window !== "undefined") window.scrollTo({ top: 0 });
              }}
              onUpdateProduction={updateProduction}
              onUpdateMotors={(shutterMotors) => setState((s) => ({ ...s, shutterMotors }))}
              onOpenProduction={openProduction}
              onOpenQuote={openQuote}
              onOpenOrders={openOrders}
              showToast={showToast}
            />
          </React.Suspense>
        ) : null}

        {/* App Settings Dialog (top bar) – PDF folder, dimension unit, data file */}
        {state.ui.tab === "settings" && (
          <PageView
            onClose={closeSettings}
            title={
              <>
                <Settings className="w-5 h-5 shrink-0 text-sky-600" aria-hidden />
                הגדרות
              </>
            }
          >
            <div className="modal-body p-3 sm:p-4 space-y-3 sm:space-y-4 overflow-y-auto max-h-[80vh]">
              <MissingDataSetup
                state={state}
                onUpdateProduction={updateProduction}
                onOpenProject={(id) => openProject(id)}
                showToast={showToast}
              />
              {/* Default PDF save folder – chosen folder is saved and used every time */}
              <div className="border rounded-lg p-4 bg-blue-50 border-blue-200">
                <div className="text-base font-semibold text-slate-800 mb-2">
                  תיקיית ברירת מחדל לשמירת PDF
                </div>
                <div className="text-sm text-slate-600 mb-3">
                  בחר תיקייה לשמירת קבצי ה-PDF. הבחירה נשמרת ותישמש בכל פתיחה של האפליקציה. הקבצים יאורגנו לפי שנה בתיקייה.
                </div>
                <div className="space-y-3">
                  {state.pdfSaveFolder ? (
                    <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-slate-500 mb-1">תיקייה נבחרה:</div>
                        <div className="text-sm text-slate-700 bg-white border rounded-lg px-3 py-2 break-all">
                          {state.pdfSaveFolder}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="px-4 py-2 rounded-lg bg-white border text-sm hover:bg-slate-50"
                          onClick={selectPdfSaveFolder}
                        >
                          שינוי תיקייה
                        </button>
                        <button
                          type="button"
                          className="px-4 py-2 rounded-lg bg-white border text-sm hover:bg-slate-50"
                          onClick={handleOpenPdfFolder}
                        >
                          פתח תיקייה
                        </button>
                        <button
                          type="button"
                          className="px-4 py-2 rounded-lg bg-white border text-sm text-slate-600 hover:bg-slate-50"
                          onClick={clearPdfSaveFolder}
                          title="חזרה לשמירה בשולחן העבודה"
                        >
                          איפוס
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                      <span className="text-sm text-slate-600">לא נבחרה תיקייה — הקבצים נשמרים בשולחן העבודה</span>
                      <button
                        type="button"
                        className="px-4 py-2 rounded-lg bg-sky-500 text-white text-sm hover:opacity-95"
                        onClick={selectPdfSaveFolder}
                      >
                        בחר תיקייה
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Dimension unit: cm or mm */}
              <div className="border rounded-lg p-4 bg-slate-50 border-slate-200">
                <div className="text-base font-semibold text-slate-800 mb-2">
                  יחידת מידות (רוחב × גובה)
                </div>
                <div className="text-sm text-slate-600 mb-3">
                  בחר באיזו יחידה להציג ולהזין מידות במחשבון ובטבלת הפריטים.
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="dimensionUnit"
                      checked={(state.dimensionUnit ?? "cm") === "cm"}
                      onChange={() => setState((s) => ({ ...s, dimensionUnit: "cm" }))}
                      className="w-4 h-4"
                    />
                    <span>ס״מ (סנטימטרים)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="dimensionUnit"
                      checked={(state.dimensionUnit ?? "cm") === "mm"}
                      onChange={() => setState((s) => ({ ...s, dimensionUnit: "mm" }))}
                      className="w-4 h-4"
                    />
                    <span>מ״מ (מילימטרים)</span>
                  </label>
                </div>
              </div>

              {/* Labour and default project expenses */}
              <React.Suspense fallback={null}>
                <LaborSettings production={state.production} onUpdate={updateProduction} />
              </React.Suspense>

              {/* App data file location (Tauri) */}
              {isTauri() && (
                <DataFileLocation />
              )}
            </div>
            <div className="p-3 border-t flex flex-wrap gap-2">
              <button
                className="px-4 py-2 rounded-lg bg-slate-800 text-white"
                onClick={closeSettings}
              >
                שמירה ויציאה
              </button>
            </div>
          </PageView>
        )}

        {/* Profiles & Addons Settings Dialog (beside מחשבון פריט) */}
        {state.ui.tab === "catalog" && (
          <PageView
            onClose={closeProfilesSettings}
            title={
              <>
                <Settings className="w-5 h-5 shrink-0 text-sky-600" aria-hidden />
                קטלוג — חברות, פרופילים ותוספות
              </>
            }
          >
            <div className="modal-body p-3 sm:p-4 space-y-3 sm:space-y-4 overflow-y-auto max-h-[80vh]">
              {/* Aluminium system companies (logo shown per profile, in the quote and in the PDF) */}
              <div className="border rounded-lg p-3 sm:p-4 bg-slate-50 border-slate-200 space-y-3">
                <div>
                  <div className="text-base font-semibold text-slate-800">חברות (מערכות אלומיניום)</div>
                  <div className="text-sm text-slate-600">
                    לכל פרופיל אפשר לבחור חברה. הלוגו שלה יוצג בהצעה וב-PDF. פרופיל בלי חברה — לא יוצג לוגו.
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {state.manufacturers.map((m) => (
                    <div key={m.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <ManufacturerBadge manufacturer={m} className="h-7" />
                      <span className="text-sm text-slate-700">{m.name}</span>
                      <span className="text-xs text-slate-500">
                        ({state.profiles.filter((p) => p.manufacturerId === m.id).length})
                      </span>
                      {!m.builtin && (
                        <button
                          type="button"
                          className="text-xs text-red-600 hover:underline"
                          onClick={() => deleteCompany(m.id)}
                        >
                          מחיקה
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 items-end">
                  <SettingsInput
                    label="שם חברה חדשה"
                    value={companyDraft.name}
                    onChange={(v) => setCompanyDraft((d) => ({ ...d, name: v }))}
                  />
                  <label className="grid gap-1.5">
                    <span className="text-sm text-slate-700">לוגו (תמונה)</span>
                    <div className="flex items-center gap-2">
                      <input
                        ref={companyLogoInputRef}
                        type="file"
                        accept="image/*"
                        className="text-sm min-w-0 flex-1"
                        onChange={(e) => pickCompanyLogo(e.target.files?.[0])}
                      />
                      {companyDraft.logoUrl && (
                        <img src={companyDraft.logoUrl} alt="" className="h-7 w-auto max-w-[100px] object-contain" />
                      )}
                    </div>
                  </label>
                  <div>
                    <button
                      type="button"
                      className="px-3 py-2 rounded-lg bg-sky-500 text-white text-sm sm:text-base"
                      onClick={addCompany}
                    >
                      הוספת חברה
                    </button>
                  </div>
                </div>
              </div>

              <EklienPriceListCard defaults={state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS} onChange={saveEklienDefaults} />

              <div ref={profileFormRef} className="flex flex-wrap items-center justify-between gap-2 text-sm sm:text-base text-slate-600">
                <span>פרופילים (למשל 4300, 7300) עם מחיר למ״ר.</span>
                <button type="button" className="btn btn-primary" onClick={() => (setProfileDraft({ name: "", unitPrice: "", manufacturerId: profileDraft.manufacturerId }), setProfileDialogOpen(true))}>
                  + פרופיל חדש
                </button>
              </div>

              {(profileDialogOpen || profileDraft.id) && (
                <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4" onClick={closeProfileDialog}>
                  <div role="dialog" aria-modal="true" aria-label={profileDraft.id ? "עריכת פרופיל" : "פרופיל חדש"} className="center-panel w-full max-w-lg rounded-2xl bg-white shadow-2xl p-4 sm:p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-semibold">{profileDraft.id ? "עריכת פרופיל" : "פרופיל חדש"}</h2>
                      <button type="button" className="btn btn-ghost px-2" onClick={closeProfileDialog} aria-label="סגירה">
                        ✕
                      </button>
                    </div>
                    <label className="grid gap-1.5">
                      <span className="text-sm text-slate-700">חברה</span>
                      <CompanySelect value={profileDraft.manufacturerId} manufacturers={state.manufacturers} onChange={(id) => setProfileDraft({ ...profileDraft, manufacturerId: id })} />
                    </label>
                    <SettingsInput label="שם פרופיל" value={profileDraft.name} onChange={(v) => setProfileDraft({ ...profileDraft, name: v })} />
                    <SettingsInput label="מחיר למ״ר" value={profileDraft.unitPrice} onChange={(v) => setProfileDraft({ ...profileDraft, unitPrice: v })} inputMode="numeric" />
                    <p className="text-xs text-slate-500">הסדרה, סוג הפתיחה, התוספות ונוסחאות החיתוך מקטלוג קליל / אלומיל מזוהים מהשם — ואפשר לתקן אותם ברשימה.</p>
                    <div className="flex justify-end gap-2 pt-1">
                      <button type="button" className="btn btn-secondary" onClick={closeProfileDialog}>
                        ביטול
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          if (profileDraft.id) saveProfileEdit();
                          else addProfile();
                          setProfileDialogOpen(false);
                        }}
                      >
                        {profileDraft.id ? "שמירה" : "הוספת פרופיל"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <ProfileDuplicatesCard state={state} setState={setState} />

              <ProfileMarketToolbar
                state={state}
                setState={setState}
                runningCount={profileMarket.running.size}
                banner={profileMarket.banner}
                onCheckAll={() => void checkAllProfilesMarket()}
                onClearBanner={profileMarket.clearBanner}
              />

              <ProfileAnalysisPanel
                profiles={state.profiles}
                manufacturers={state.manufacturers}
                settings={state.production.settings}
                onReplaceProfiles={(profiles) => setState((s) => ({ ...s, profiles }))}
                onOpenProfile={openProfileSpec}
              />

              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full min-w-[1040px] text-sm table-fixed">
                  <colgroup>
                    <col className="w-[28%]" />
                    <col className="w-[11rem]" />
                    <col className="w-[7.5rem]" />
                    <col className="w-[9.5rem]" />
                    <col className="w-[11rem]" />
                    <col className="w-[8.5rem]" />
                    <col className="w-[4.5rem]" />
                  </colgroup>
                  <thead className="bg-slate-50">
                    <tr>
                      <ThSettings>שם</ThSettings>
                      <ThSettings>מפרט וחיתוך</ThSettings>
                      <ThSettings>מחיר למ״ר</ThSettings>
                      <ThSettings>עלות למ״ר</ThSettings>
                      <ThSettings>מחיר שוק למ״ר</ThSettings>
                      <ThSettings>חברה</ThSettings>
                      <ThSettings>פעולות</ThSettings>
                    </tr>
                  </thead>
                  <tbody>
                    {state.profiles.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-6 text-center text-slate-500"
                        >
                          אין פרופילים
                        </td>
                      </tr>
                    ) : (
                      groupProfilesByManufacturer(state.profiles, state.manufacturers).flatMap((group) => [
                        <tr key={`group-${group.manufacturer?.id ?? "none"}`} className="border-t bg-slate-100/70">
                          <td colSpan={7} className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              {group.manufacturer ? (
                                <>
                                  <ManufacturerBadge manufacturer={group.manufacturer} className="h-6" />
                                  <span className="font-semibold text-slate-800">{group.manufacturer.name}</span>
                                </>
                              ) : (
                                <span className="font-semibold text-slate-600">ללא חברה</span>
                              )}
                              <span className="text-xs text-slate-500">({group.profiles.length})</span>
                            </div>
                          </td>
                        </tr>,
                        ...group.profiles.flatMap((p) => {
                        const marketStats = profileMarketStats(p, state.manufacturers, state.profileMarket[p.id]);
                        const marketSnap = state.profileMarket[p.id];
                        const marketOpen = expandedMarketProfile === p.id && Boolean(marketSnap);
                        return [
                        <tr key={p.id} id={`profile-row-${p.id}`} className="border-t">
                          <TdSettings className="whitespace-normal">
                            {editingProfileCell?.id === p.id && editingProfileCell?.field === "name" ? (
                              <input
                                type="text"
                                className="w-full min-w-[80px] px-2 py-1 border rounded text-sm bg-white text-right"
                                value={editingProfileValue}
                                onChange={(e) => setEditingProfileValue(e.target.value)}
                                onBlur={commitProfileCellEdit}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitProfileCellEdit();
                                  if (e.key === "Escape") cancelProfileCellEdit();
                                }}
                                autoFocus
                              />
                            ) : (
                              <button
                                type="button"
                                className="w-full text-right min-h-[28px] px-2 py-1 rounded hover:bg-slate-100"
                                onClick={() => startProfileCellEdit(p.id, "name", p.name)}
                              >
                                {p.name}
                                {p.originalName && p.originalName !== p.name && (
                                  <span className="block text-[11px] text-slate-400 leading-tight" title="השם לפני הסידור">
                                    {p.originalName}
                                  </span>
                                )}
                                {(() => {
                                  const series = eklienSeriesForProfile(p);
                                  return series ? (
                                    <span className="block text-[11px] text-sky-700 leading-tight mt-0.5" title="בשורה בהצעה המחיר מחושב במחשבון EKLIEN">
                                      מחירון EKLIEN: {eklienPriceListSummary(series)}
                                    </span>
                                  ) : null;
                                })()}
                              </button>
                            )}
                          </TdSettings>
                          <TdSettings className="whitespace-normal">
                            <ProfileSpecSummary
                              profile={p}
                              expanded={expandedSpecProfile === p.id}
                              onToggle={() => setExpandedSpecProfile((cur) => (cur === p.id ? null : p.id))}
                            />
                          </TdSettings>
                          <TdSettings>
                            {editingProfileCell?.id === p.id && editingProfileCell?.field === "unitPrice" ? (
                              <input
                                type="text"
                                inputMode="numeric"
                                className="w-full min-w-[80px] px-2 py-1 border rounded text-sm bg-white text-right"
                                value={editingProfileValue}
                                onChange={(e) => setEditingProfileValue(e.target.value)}
                                onBlur={commitProfileCellEdit}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitProfileCellEdit();
                                  if (e.key === "Escape") cancelProfileCellEdit();
                                }}
                                autoFocus
                              />
                            ) : (
                              <button
                                type="button"
                                className="w-full text-right min-h-[28px] px-2 py-1 rounded hover:bg-slate-100"
                                onClick={() => startProfileCellEdit(p.id, "unitPrice", p.unitPrice)}
                              >
                                {fmtCurrency.format(p.unitPrice)}
                              </button>
                            )}
                          </TdSettings>
                          <TdSettings className="whitespace-normal">
                            {(() => {
                              // EKLIEN arrives ready-made: the cost is the supplier's price-list rate, not a production estimate.
                              const series = eklienSeriesForProfile(p);
                              if (!series) {
                                return (
                                  <ProfileUnitCostCell
                                    cost={profileCosts.get(p.id)}
                                    expanded={expandedCostProfile === p.id}
                                    onToggle={() => setExpandedCostProfile((cur) => (cur === p.id ? null : p.id))}
                                  />
                                );
                              }
                              const rate = (state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS).usdToIls;
                              const cost = Math.round(series.usdPerM2 * rate);
                              const profit = p.unitPrice - cost;
                              return (
                                <span className="grid gap-0.5 px-1.5 py-1" title="עלות בסיס לפי מחירון EKLIEN, בלי מינימום שטח ותוספות">
                                  <span className="font-medium text-slate-800">{fmtCurrency.format(cost)}</span>
                                  <span className="text-[11px] leading-tight text-slate-500">
                                    עלות ספק ${series.usdPerM2} × {rate}
                                    {p.unitPrice > 0 && (
                                      <span className={profit >= 0 ? "text-emerald-700" : "text-red-600"}>
                                        {" "}· {profit >= 0 ? "רווח" : "הפסד"} {fmtCurrency.format(Math.abs(profit))}
                                      </span>
                                    )}
                                  </span>
                                </span>
                              );
                            })()}
                          </TdSettings>
                          <TdSettings className="whitespace-normal">
                            <ProfileMarketCell
                              stats={marketStats}
                              running={profileMarket.running.has(p.id)}
                              expanded={marketOpen}
                              onCheck={() => {
                                setExpandedMarketProfile(p.id);
                                void profileMarket.check([p.id]);
                              }}
                              onToggle={() => setExpandedMarketProfile((cur) => (cur === p.id ? null : p.id))}
                            />
                          </TdSettings>
                          <TdSettings>
                            <CompanySelect
                              showLogo={false}
                              value={p.manufacturerId}
                              manufacturers={state.manufacturers}
                              onChange={(id) => setProfileManufacturer(p.id, id)}
                            />
                          </TdSettings>
                          <TdSettings>
                            <button
                              className="px-2 py-1.5 rounded-md bg-red-600 text-white text-xs"
                              onClick={() => deleteProfile(p.id)}
                            >
                              מחיקה
                            </button>
                          </TdSettings>
                        </tr>,
                        ...(expandedSpecProfile === p.id
                          ? [
                              <tr key={`${p.id}-spec`}>
                                <td colSpan={7} className="p-0">
                                  <ProfileSpecEditor profile={p} settings={state.production.settings} onChange={(patch) => updateProfile(p.id, patch)} />
                                </td>
                              </tr>,
                            ]
                          : []),
                        ...(expandedCostProfile === p.id && profileCosts.get(p.id)
                          ? [
                              <tr key={`${p.id}-cost`} className="border-t border-slate-200">
                                <td colSpan={7} className="p-0">
                                  <ProfileUnitCostDetails profile={p} cost={profileCosts.get(p.id)!} settings={state.production.settings} onUpdateProduction={updateProduction} />
                                </td>
                              </tr>,
                            ]
                          : []),
                        ...(marketOpen && marketSnap
                          ? [
                              <tr key={`${p.id}-market`} className="border-t border-sky-100">
                                <td colSpan={7} className="p-0">
                                  <ProfileMarketDetails profile={p} stats={marketStats} snapshot={marketSnap} />
                                </td>
                              </tr>,
                            ]
                          : []),
                        ];
                        }),
                      ])
                    )}
                  </tbody>
                </table>
              </div>

              {/* Shutter motors: the price list lives on the motor order page (הזמנת מנועים ← מחירון מנועים) */}
              <div className="border-t pt-4 mt-4 flex flex-wrap items-center gap-3 text-sm">
                <div className="flex-1 min-w-[16rem]">
                  <div className="font-semibold text-slate-800">מנועים לתריסים — {state.shutterMotors.supplier}</div>
                  <div className="text-slate-600">
                    תוספת ״מנוע״ בפריט מתומחרת לפי משקל התריס (רוחב × גובה × {state.shutterMotors.kgPerM2} ק״ג/מ״ר) + תוספת של ₪{state.shutterMotors.markup} למנוע
                    {state.shutterMotors.autoAdd ? " · נוסף אוטומטית לפריט עם תריס גלילה" : ""}.
                  </div>
                </div>
                <button type="button" className="btn btn-secondary" onClick={openMotorSettings}>
                  מחירון מנועים
                </button>
              </div>

              {/* Addons Management Section */}
              <div className="border-t pt-4 mt-4">
                <div ref={addonFormRef} className="text-sm text-slate-600 mb-3">
                  הוספה/עריכה של תוספות (מחיר ליח׳) - יופיעו במחשבון הפריט.
                  {addonDraft.id && (
                    <span className="mr-2 inline-block mt-1 text-sky-600 font-medium">— מעריכים תוספת</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 mb-3">
                  <SettingsInput
                    label="שם תוספת"
                    value={addonDraft.name}
                    onChange={(v) =>
                      setAddonDraft({ ...addonDraft, name: v })
                    }
                  />
                  <SettingsInput
                    label="מחיר"
                    value={addonDraft.price}
                    onChange={(v) =>
                      setAddonDraft({ ...addonDraft, price: v })
                    }
                    inputMode="numeric"
                  />
                  <div className="flex items-end gap-2 flex-wrap sm:flex-nowrap">
                    {addonDraft.id ? (
                      <button
                        className="px-3 py-2 rounded-lg bg-sky-500 text-white text-sm sm:text-base flex-1 sm:flex-none"
                        onClick={saveAddonEdit}
                      >
                        שמירת עריכה
                      </button>
                    ) : (
                      <button
                        className="px-3 py-2 rounded-lg bg-sky-500 text-white text-sm sm:text-base flex-1 sm:flex-none"
                        onClick={addAddon}
                      >
                        הוספת תוספת
                      </button>
                    )}
                    <button
                      className="px-3 py-2 rounded-lg bg-white border text-sm sm:text-base flex-1 sm:flex-none"
                      onClick={() =>
                        setAddonDraft({ name: "", price: "" })
                      }
                    >
                      ניקוי
                    </button>
                  </div>
                </div>

                <div className="border rounded-lg overflow-x-auto">
                  <table className="w-full text-sm min-w-[400px]">
                    <thead className="bg-slate-50">
                      <tr>
                        <ThSettings>שם</ThSettings>
                        <ThSettings>מחיר</ThSettings>
                        <ThSettings>פעולות</ThSettings>
                      </tr>
                    </thead>
                    <tbody>
                      {state.addons.length === 0 ? (
                        <tr>
                          <td
                            colSpan={3}
                            className="py-6 text-center text-slate-500"
                          >
                            אין תוספות
                          </td>
                        </tr>
                      ) : (
                        state.addons.map((a) => (
                          <tr key={a.id} className="border-t">
                            <TdSettings>
                              {editingAddonCell?.id === a.id && editingAddonCell?.field === "name" ? (
                                <input
                                  type="text"
                                  className="w-full min-w-[80px] px-2 py-1 border rounded text-sm bg-white"
                                  value={editingAddonValue}
                                  onChange={(e) => setEditingAddonValue(e.target.value)}
                                  onBlur={commitAddonCellEdit}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") commitAddonCellEdit();
                                    if (e.key === "Escape") cancelAddonCellEdit();
                                  }}
                                  autoFocus
                                />
                              ) : (
                                <button
                                  type="button"
                                  className="w-full text-right min-h-[28px] px-2 py-1 rounded hover:bg-slate-100"
                                  onClick={() => startAddonCellEdit(a.id, "name", a.name)}
                                >
                                  {a.name}
                                </button>
                              )}
                            </TdSettings>
                            <TdSettings>
                              {editingAddonCell?.id === a.id && editingAddonCell?.field === "price" ? (
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  className="w-full min-w-[80px] px-2 py-1 border rounded text-sm bg-white"
                                  value={editingAddonValue}
                                  onChange={(e) => setEditingAddonValue(e.target.value)}
                                  onBlur={commitAddonCellEdit}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") commitAddonCellEdit();
                                    if (e.key === "Escape") cancelAddonCellEdit();
                                  }}
                                  autoFocus
                                />
                              ) : (
                                <button
                                  type="button"
                                  className="w-full text-right min-h-[28px] px-2 py-1 rounded hover:bg-slate-100"
                                  onClick={() => startAddonCellEdit(a.id, "price", a.price)}
                                >
                                  {fmtCurrency.format(parseLooseNumber(a.price))}
                                </button>
                              )}
                            </TdSettings>
                            <TdSettings>
                              <div className="flex flex-wrap gap-1 sm:gap-2">
                                <button
                                  className="px-2 sm:px-3 py-1.5 rounded-md bg-red-600 text-white text-xs sm:text-sm"
                                  onClick={() => deleteAddon(a.id)}
                                >
                                  מחיקה
                                </button>
                              </div>
                            </TdSettings>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div className="p-3 border-t flex flex-wrap gap-2">
              <button
                className="px-4 py-2 rounded-lg bg-slate-800 text-white"
                onClick={closeProfilesSettings}
              >
                שמירה ויציאה
              </button>
            </div>
          </PageView>
        )}
      </main>

      {/* Toast UI */}
      {toast && (
        <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 pointer-events-none">
          <div
            className={`pointer-events-auto max-w-sm w-full rounded-2xl shadow-lg px-4 py-3 text-sm text-white flex items-center gap-3 ${
              toast.variant === "error"
                ? "bg-rose-500"
                : toast.variant === "info"
                ? "bg-slate-800"
                : "bg-emerald-600"
            }`}
          >
            <span className="text-lg" aria-hidden="true">
              {toast.variant === "error" ? "⚠️" : "✅"}
            </span>
            <span className="flex-1 text-right leading-relaxed">
              {toast.message}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Small UI bits for Settings dialog */
function SettingsInput(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  return (
    <label className="grid gap-1.5 w-full">
      <span className="text-sm text-slate-700">{props.label}</span>
      <input
        type="text"
        inputMode={props.inputMode}
        className="w-full rounded-md bg-white border border-slate-300 px-3 py-2"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

function ThSettings({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-right px-2 sm:px-3 py-2 text-slate-700 font-medium whitespace-nowrap text-xs sm:text-sm">
      {children}
    </th>
  );
}
function TdSettings({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <td className={`text-right px-2 py-1.5 align-middle whitespace-nowrap text-xs sm:text-sm ${className}`}>
      {children}
    </td>
  );
}

/** Shows where the app data file is stored (Tauri only) */
function DataFileLocation() {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    getDataFilePath().then(setPath);
  }, []);
  return (
    <div className="border rounded-lg p-4 bg-slate-50 border-slate-200">
      <div className="text-base font-semibold text-slate-800 mb-2">
        קובץ נתוני האפליקציה
      </div>
      <div className="text-sm text-slate-600 mb-2">
        כל הנתונים (לקוחות, הצעות, פרופילים, תוספות והגדרות) נשמרים אוטומטית בקובץ אחד בתיקיית האפליקציה.
      </div>
      {path && (
        <div className="text-xs text-slate-500 bg-white border rounded-lg px-3 py-2 break-all font-mono">
          {path}
        </div>
      )}
    </div>
  );
}

/** A full page inside the main area (settings, catalog) — same header style as the other pages. */
function PageView({
  title,
  onClose,
  children,
}: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="card page-view w-full">
      <div className="px-4 sm:px-5 py-3 border-b flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold flex items-center gap-2">{title}</h2>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          חזרה
        </button>
      </div>
      {children}
    </section>
  );
}

