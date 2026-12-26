// FILE: src/QuotePage.tsx
import React, { useMemo } from "react";
import { normalizeWhatsappPhone } from "./share/whatsapp";
import { Calculator, FileDown, FolderOpen, Mail, Pencil, Plus, Printer, Save, Settings, SlidersHorizontal, Trash2, X } from "lucide-react";
import {
  AppState,
  LineItem,
  FreeFormAddition,
  DocumentType,
  DOCUMENT_TYPE_LABELS,
  ADDITION_PROFILE_LABEL,
} from "./types";
import { isOpenAreaRate, lineSubAddons, lineTotal, lineUnitPrice, parseMoneyInput, quoteMoney, subAddonSum, type DiscountMode } from "./quote/pricing";

const SUB_ADDON_PROFILE_LABEL = `↳ ${ADDITION_PROFILE_LABEL}`;
import {
  withoutOtherMakersEklien,
  cloneConfiguration,
  collectQuoteProfileSources,
  withSubtotal,
  withSyncedConfiguration,
} from "./quote/windowLine";
import { afterGlassEdit } from "./quote/glassChange";
import GlassChangeDialog from "./quote/GlassChangeDialog";
import { swapLineProfile } from "./quote/remapQuote";
import { nextWindowReference } from "./quote/WindowTypeSelector";
import ProfilePicker from "./quote/ProfilePicker";
import ProductWizard, { type WizardShape } from "./quote/ProductWizard";
import { isDreikipAddon, withAutoAddons } from "./quote/productConfig";
import ItemShapePicker from "./quote/ItemShapePicker";
import { applySuggestionToConfig, preferredType, profileWindowSuggestion, reshape, shapeInfo, type WindowSuggestion } from "./quote/profileWindow";
import QuoteStatusSelect from "./pages/QuoteStatusSelect";
import type { QuoteStatus } from "./quote/status";
import type { Profile, Quote } from "./types";
import { buildDiagram } from "./rfq/diagram";
import { DiagramSvg } from "./rfq/RfqDiagram";
import { createRfqItem } from "./rfq/presets";
import type { RfqOpeningType } from "./rfq/types";
import QuoteProductList from "./quote/QuoteProductList";
import ManufacturerBadge from "./quote/ManufacturerBadge";
import { QuoteNameEdit } from "./pages/QuoteIdentity";
import { CompanySelect, ProfileOptions } from "./quote/ProfileOptions";
import { EklienPricingPanel } from "./quote/EklienPricingPanel";
import { EklienCatalogPanel } from "./quote/EklienCatalogPanel";
import { EklienLinkBanner } from "./quote/EklienLinkBanner";
import { applyEklienToLine, DEFAULT_EKLIEN_DEFAULTS, type EklienDefaults } from "./quote/eklienPricing";
import { eklienConfigForSeries, eklienSeriesForProfile } from "./quote/eklienCatalog";
import { drawnConfiguration, eklienConfigFromShape, withEklienShape } from "./quote/eklienShape";
import { SupplierGapCard } from "./quote/SupplierGapCard";
import { AgreedPricePanel } from "./quote/AgreedPricePanel";
import { agreedPricing } from "./quote/agreedPrice";
import { EKLEIN_ID, lineManufacturer, quoteManufacturers } from "./quote/manufacturers";
import { SeriesAppendixControls } from "./quote/series/SeriesAppendixControls";
import { defaultSeriesAppendix, normalizeSeriesAppendix } from "./quote/series/settings";
import DocumentHeader from "./brand/DocumentHeader";
import WindowImportNote from "./quote/WindowImportNote";
import WindowImportPreview from "./quote/WindowImportPreview";
import type { WindowImportResult } from "./quote/windowImport";
import { importWindowsFromFile, quoteLineFromWindow } from "./quote/windowImport";
import { useHeightVar } from "./production/OrderActionBar";
import RfqItemEditor from "./rfq/RfqItemEditor";
import BlindsPicker from "./quote/BlindsPicker";
import { lineBlinds, makerHasBlinds, withBlindsPriced } from "./quote/blinds";
import { sizedMotor, withAutoMotor } from "./quote/shutterMotors";
import RfqImportDialog from "./rfq/RfqImportDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function uuid() {
  if ((crypto as any)?.randomUUID) return crypto.randomUUID();
  const buf = new Uint8Array(16);
  (crypto as any).getRandomValues?.(buf);
  buf[6] = (buf[6] & 0x0f) | 0x40;
  buf[8] = (buf[8] & 0x3f) | 0x80;
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return [...buf].map(toHex).join("");
}

// Local helpers (same logic as in App)
const fmtNumber = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
const fmtCurrency = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
});

function parseLooseNumber(s: string): number {
  if (!s || !s.trim()) return 0;
  const cleaned = s.replace(/[^\d.,-]/g, "").replace(",", ".");
  const n = parseFloat(cleaned);
  return isFinite(n) ? n : 0;
}

/** Same totals logic as App.addItem — used when saving an edited line from the add-item modal. */
function buildLineItemFromItemEditor(draft: LineItem, id: string): LineItem {
  return withSubtotal({
    ...draft,
    id,
    widthCm: draft.widthCm ?? "",
    heightCm: draft.heightCm ?? "",
    qty: draft.qty ?? "",
    unitPrice: draft.unitPrice ?? "0",
    manualUnitPrice: (draft.manualUnitPrice ?? "").trim() || undefined,
    location: draft.location ?? "",
    details: draft.details ?? "",
    addons: (draft.addons ?? []).map((a) => ({ ...a })),
    subtotal: 0,
  });
}

/** Small drawing for a table row; cached per configuration object. */
const thumbCache = new WeakMap<object, ReturnType<typeof buildDiagram>>();
function tableThumb(cfg: NonNullable<LineItem["configuration"]>) {
  let spec = thumbCache.get(cfg);
  if (!spec) {
    spec = buildDiagram(cfg, { width: 120, height: 90, customPlaceholder: "?", showDimensions: false, showReference: false });
    thumbCache.set(cfg, spec);
  }
  return spec;
}

type QuoteSection = "customer" | "items" | "terms" | "series";
const QUOTE_SECTIONS: { key: QuoteSection; label: string }[] = [
  { key: "customer", label: "לקוח ומסמך" },
  { key: "items", label: "פריטים" },
  { key: "terms", label: "תנאים והערות" },
  { key: "series", label: "דפי סדרות וקטלוג" },
];

type QuotePageProps = {
  state: AppState;
  itemEditor: LineItem;
  activeProfileId?: string;
  updateCurrent: <K extends keyof AppState["current"]>(
    key: K,
    val: AppState["current"][K]
  ) => void;
  setItemEditor: React.Dispatch<React.SetStateAction<LineItem>>;
  setActiveProfileId: React.Dispatch<React.SetStateAction<string | undefined>>;
  openProfilesSettings: () => void;
  onAddItem: (draft?: LineItem) => void;
  onResetItemEditor?: () => void;
  onRemoveItem: (id: string) => void;
  onEditItem: (id: string) => void;
  onUpdateItem: (id: string, updated: LineItem) => void;
  onMoveItemUp: (id: string) => void;
  onMoveItemDown: (id: string) => void;
  onAddFreeFormAddition: () => void;
  onUpdateFreeFormAddition: (id: string, updated: any) => void;
  onRemoveFreeFormAddition: (id: string) => void;
  onReorderFreeFormAdditions: (reordered: FreeFormAddition[]) => void;
  onSaveQuote: () => void;
  isSaved: boolean;
  hasUnsavedChanges: boolean;
  onExportPdf: () => void;
  /** Open PDF in a viewer for printing / printer selection */
  onPrintPdf?: () => void;
  /** Opens the customer's WhatsApp chat with the PDF; shown only when the customer has a phone number. */
  onSendWhatsapp?: () => void;
  /** Sends the PDF to the customer by email. */
  onSendEmail?: () => void;
  /** Phone used for WhatsApp: the quote's, or the customer card's. */
  whatsappPhone?: string;
  /** When true, show PDF save folder control beside export button (Tauri only) */
  showPdfFolderControl?: boolean;
  pdfSaveFolder?: string;
  /** Open the folder where PDFs are saved (Tauri only) */
  onOpenPdfFolder?: () => void;
  dimensionUnit?: "cm" | "mm";
  onAddProfileQuick?: (name: string, unitPrice: number, manufacturerId?: string) => string;
  onUpdateProfileQuick?: (id: string, name: string, unitPrice: number, manufacturerId?: string) => void;
  onAddConfiguredLines?: (items: LineItem[]) => void;
  onDuplicateItem?: (id: string) => void;
  /** Map source profile keys → target catalog profile ids for the whole quotation. */
  onRemapQuoteProfiles?: (mapping: Record<string, string>, opts?: { asCopy?: boolean }) => void;
  /** The lines after one glass was chosen for many windows, and which ones changed. */
  onChangeGlass?: (items: LineItem[], ids: string[]) => void;
  /** Saved copy of the open document (for its status). */
  savedQuote?: Quote;
  onRenameQuote?: (quoteId: string, name: string) => void;
  onSetQuoteStatus?: (quoteId: string, status: QuoteStatus) => void;
  /** Saves the document and opens internal costing / supplier orders / cutting for it. */
  onOpenProduction?: () => void;
  /** Saves the EKLIEN calculator's default USD rate and internal markup. */
  onEklienDefaults?: (d: EklienDefaults) => void;
};


/** Convert stored cm to display value (cm or mm) */
function cmToDisplay(cm: number, unit: "cm" | "mm"): number {
  return unit === "mm" ? cm * 10 : cm;
}
/** Convert display value to stored cm */
function displayToCm(display: number, unit: "cm" | "mm"): number {
  return unit === "mm" ? display / 10 : display;
}

/** ===== Items table: column widths sized to their content (same idea as the PDF table) ===== */
type ItemsColKey = "num" | "profile" | "dims" | "location" | "details" | "unitPrice" | "qty" | "total" | "actions";
const ITEMS_COL_ORDER: ItemsColKey[] = ["num", "profile", "dims", "location", "details", "unitPrice", "qty", "total", "actions"];
type ItemsColumnContent = Record<ItemsColKey, string[]> & {
  headers: Record<ItemsColKey, string>;
  /** Drawing references shown next to the thumbnail in the profile column */
  thumbRefs: string[];
};

// Sizes in rem, matching the Tailwind classes used by the cells
const CELL_PAD_X_REM = 1.5; // px-3 on both sides of every cell
const COMPACT_CELL_PAD_X_REM = 0.75; // .items-compact: px-1.5 on both sides
const MERGED_CELL_PAD_X_REM = 0.5; // .items-merged: px-1 on both sides
const DELETE_ICON_BTN_REM = 2; // icon-only delete button (w-4 icon + p-1.5 + border)
const THUMB_BLOCK_REM = 4.5; // w-14 thumbnail + gap-2 + px-1 of the drawing button
const EDITABLE_BTN_PAD_REM = 0.5; // px-1 inside the full-width click-to-edit buttons
const DRAG_HANDLE_GAP_REM = 0.5; // gap-2 between "⋮⋮" and the row number
// pencil (w-4 + p-1 + gap-1) and the dropdown chevron (w-4 + gap) + px-1 of the trigger
const PROFILE_CONTROLS_REM = 3.25;
const MERGED_HEADERS = { location: "מיקום / פרטים", unitPrice: "מחיר ליח׳ / כמות" };
const DELETE_BTN_PAD_REM = 1.25; // px-2.5 on the delete button
const PROFILE_MAX_SHARE = 0.4;
const PROFILE_MIN_REM = 12; // on narrow windows keep the profile readable and scroll the table instead

type ItemsTableMetrics = { fontFamily: string; rem: number };

let measureCtx: CanvasRenderingContext2D | null = null;
function measureTextPx(text: string, font: string): number {
  if (!text) return 0;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 8;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

/**
 * - normal: one-line headers, dimensions on one line, text "מחיקה" button.
 * - compact: tighter padding, wrapping headers, width/height on two lines, icon-only delete button.
 * - merged: compact, and also location+details share one column and quantity sits under the unit price.
 * The first layout whose minimum widths fit the available width wins; only if even "merged" is too
 * wide does the table scroll.
 */
type ItemsLayoutMode = "normal" | "compact" | "merged";
type ItemsColumnLayout = { widths: Record<ItemsColKey, number>; mode: ItemsLayoutMode };
const MERGED_HIDDEN_COLS: ItemsColKey[] = ["details", "qty"];
const PROFILE_COMPACT_MIN_REM = 6.5;

function computeItemsColumnWidths(
  content: ItemsColumnContent,
  available: number,
  metrics: ItemsTableMetrics
): ItemsColumnLayout {
  if (available <= 0) return { widths: layoutItemsColumns(content, available, metrics, "normal").widths, mode: "normal" };
  let last: ReturnType<typeof layoutItemsColumns> | null = null;
  for (const mode of ["normal", "compact", "merged"] as const) {
    last = layoutItemsColumns(content, available, metrics, mode);
    if (last.minTotal <= available) return { widths: last.widths, mode };
  }
  return { widths: last!.widths, mode: "merged" };
}

function layoutItemsColumns(
  baseContent: ItemsColumnContent,
  available: number,
  { fontFamily, rem }: ItemsTableMetrics,
  mode: ItemsLayoutMode
): { widths: Record<ItemsColKey, number>; minTotal: number } {
  const compact = mode !== "normal";
  const merged = mode === "merged";
  const content: ItemsColumnContent = merged
    ? {
        ...baseContent,
        headers: { ...baseContent.headers, location: MERGED_HEADERS.location, unitPrice: MERGED_HEADERS.unitPrice },
        location: [...baseContent.location, ...baseContent.details],
        unitPrice: [...baseContent.unitPrice, ...baseContent.qty.map((q) => `כמות: ${q}`)],
        details: [],
        qty: [],
      }
    : baseContent;
  const fontPx = 0.875 * rem; // text-sm
  const cellFont = `600 ${fontPx}px ${fontFamily}`;
  const headerFont = `500 ${fontPx}px ${fontFamily}`;
  const smallFont = `600 ${0.75 * rem}px ${fontFamily}`; // text-xs (drawing reference)
  const cellPad = (merged ? MERGED_CELL_PAD_X_REM : compact ? COMPACT_CELL_PAD_X_REM : CELL_PAD_X_REM) * rem;
  const editPad = EDITABLE_BTN_PAD_REM * rem;
  const m = (t: string, font = cellFont) => measureTextPx(t, font);
  const longestWord = (t: string, font = cellFont) => Math.max(0, ...t.split(/\s+/).map((w) => m(w, font)));
  // +4px so sub-pixel rounding never pushes a value onto a second line
  const headerW = (k: ItemsColKey) =>
    (compact ? longestWord(content.headers[k], headerFont) : m(content.headers[k], headerFont)) + cellPad + 4;
  const fitValues = (k: ItemsColKey, values: string[], extra = 0) =>
    Math.ceil(Math.max(headerW(k), ...values.map((v) => m(v) + cellPad + extra + 4)));
  const fit = (k: ItemsColKey, extra = 0) => fitValues(k, content[k], extra);
  // Compact: "3,520" on the first line, "×2,900" on the second
  const dimsParts = content.dims.flatMap((d) => {
    const i = d.indexOf("×");
    return i < 0 ? [d] : [d.slice(0, i), d.slice(i)];
  });

  const widths: Record<ItemsColKey, number> = {
    num: fit("num", m("⋮⋮") + DRAG_HANDLE_GAP_REM * rem),
    profile: 0,
    dims: compact ? fitValues("dims", dimsParts, editPad) : fit("dims", editPad),
    location: 0,
    details: 0,
    unitPrice: fit("unitPrice", editPad),
    qty: fit("qty", editPad),
    total: fit("total"),
    actions: compact
      ? Math.ceil(Math.max(headerW("actions"), DELETE_ICON_BTN_REM * rem + cellPad + 4))
      : fit("actions", DELETE_BTN_PAD_REM * rem + 2),
  };

  // Drawing thumbnail + reference shown under the profile name
  const thumbMin = content.thumbRefs.length
    ? Math.ceil(THUMB_BLOCK_REM * rem + Math.max(...content.thumbRefs.map((r) => m(r, smallFont))) + cellPad + 4)
    : 0;

  // Text columns: at least header / longest word, then the profile is widened toward one line
  // (up to PROFILE_MAX_SHARE of the table), then the rest is shared; never shrink below the minimum.
  const flexKeys = merged ? (["profile", "location"] as const) : (["profile", "location", "details"] as const);
  const flexCols = flexKeys.map((k) => {
    const extra = k === "profile" ? PROFILE_CONTROLS_REM * rem + 2 : editPad;
    const texts = content[k];
    const wordMin = Math.ceil(Math.max(headerW(k), ...texts.map((t) => longestWord(t) + cellPad + extra + 4)));
    const natural = Math.ceil(Math.max(wordMin, ...texts.map((t) => m(t) + cellPad + extra + 4)));
    const min =
      k === "profile"
        ? Math.max(wordMin, thumbMin, Math.min(natural, (compact ? PROFILE_COMPACT_MIN_REM : PROFILE_MIN_REM) * rem))
        : wordMin;
    return { k, min, wordMin, natural: Math.max(natural, min) };
  });
  flexCols.forEach((c) => (widths[c.k] = c.min));
  if (merged) {
    MERGED_HIDDEN_COLS.forEach((k) => (widths[k] = 0));
    // Last resort before scrolling: let the profile give up its comfort width (down to its longest word)
    const excess = ITEMS_COL_ORDER.reduce((s, k) => s + widths[k], 0) - available;
    const p = flexCols[0];
    const hardMin = Math.max(p.wordMin, thumbMin);
    if (excess > 0 && widths.profile > hardMin) widths.profile -= Math.min(excess, widths.profile - hardMin);
  }
  const minTotal = ITEMS_COL_ORDER.reduce((s, k) => s + widths[k], 0);
  let remaining = available - minTotal;
  if (remaining > 0) {
    const profileTarget = Math.max(widths.profile, Math.min(flexCols[0].natural, available * PROFILE_MAX_SHARE));
    const add = Math.min(remaining, profileTarget - widths.profile);
    widths.profile += add;
    remaining -= add;
  }
  for (let pass = 0; pass < 4 && remaining > 0.5; pass++) {
    const needy = flexCols.filter((c) => widths[c.k] < c.natural);
    if (!needy.length) break;
    let given = 0;
    needy.forEach((c) => {
      const add = Math.min(c.natural - widths[c.k], remaining / needy.length);
      widths[c.k] += add;
      given += add;
    });
    remaining -= given;
  }
  if (remaining > 0) {
    widths[merged ? "location" : "details"] += remaining * 0.5;
    widths.profile += remaining * 0.5;
  }
  return { widths, minTotal };
}

/** Tracks the table container width and font, and returns content-based column widths. */
function useItemsColumnWidths(content: ItemsColumnContent) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [available, setAvailable] = React.useState(0);
  const [metrics, setMetrics] = React.useState<ItemsTableMetrics>({ fontFamily: "sans-serif", rem: 16 });
  const [fontsLoaded, setFontsLoaded] = React.useState(0);

  React.useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setAvailable(el.clientWidth);
      // The root font size changes with the window size, so re-read it on every resize
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const fontFamily = getComputedStyle(el).fontFamily || "sans-serif";
      setMetrics((prev) => (prev.rem === rem && prev.fontFamily === fontFamily ? prev : { fontFamily, rem }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) setFontsLoaded((n) => n + 1);
    });
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, []);

  const { widths, mode } = useMemo(
    () => computeItemsColumnWidths(content, available, metrics),
    // fontsLoaded: re-measure once web fonts finish loading
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content, available, metrics, fontsLoaded]
  );
  const totalWidth = ITEMS_COL_ORDER.reduce((s, k) => s + widths[k], 0);
  const merged = mode === "merged";
  const visibleCols = merged ? ITEMS_COL_ORDER.filter((k) => !MERGED_HIDDEN_COLS.includes(k)) : ITEMS_COL_ORDER;
  return { containerRef, widths, totalWidth, compact: mode !== "normal", merged, visibleCols };
}

const QuotePage: React.FC<QuotePageProps> = ({
  state,
  itemEditor,
  activeProfileId,
  updateCurrent,
  setItemEditor,
  setActiveProfileId,
  openProfilesSettings,
  onAddItem,
  onResetItemEditor,
  onRemoveItem,
  onEditItem,
  onUpdateItem,
  onMoveItemUp,
  onMoveItemDown,
  onAddFreeFormAddition,
  onUpdateFreeFormAddition,
  onRemoveFreeFormAddition,
  onReorderFreeFormAdditions,
  onSaveQuote,
  isSaved,
  hasUnsavedChanges,
  onExportPdf,
  onPrintPdf,
  onSendWhatsapp,
  onSendEmail,
  whatsappPhone: whatsappPhoneRaw,
  showPdfFolderControl,
  pdfSaveFolder,
  onOpenPdfFolder,
  dimensionUnit = "cm",
  onAddProfileQuick,
  onUpdateProfileQuick,
  onAddConfiguredLines,
  onDuplicateItem,
  onRemapQuoteProfiles,
  onChangeGlass,
  savedQuote,
  onSetQuoteStatus,
  onRenameQuote,
  onOpenProduction,
}) => {
  const whatsappPhone = normalizeWhatsappPhone(whatsappPhoneRaw ?? state.current.customerPhone);
  const [editingItemId, setEditingItemId] = React.useState<string | null>(null);
  const [showAddProfileModal, setShowAddProfileModal] = React.useState(false);
  const [showRemapProfilesModal, setShowRemapProfilesModal] = React.useState(false);
  /** sourceKey → target profile id; empty / missing means leave unchanged */
  const [remapDraft, setRemapDraft] = React.useState<Record<string, string>>({});
  const [remapApplyAllId, setRemapApplyAllId] = React.useState<string>("");
  const [remapAsCopy, setRemapAsCopy] = React.useState(true);
  const [remapModalContentEl, setRemapModalContentEl] = React.useState<HTMLElement | null>(null);
  /** When set, the profile popup is editing this existing profile; when null, it is add-new mode. */
  const [profileModalEditId, setProfileModalEditId] = React.useState<string | null>(null);
  const [addProfileDraft, setAddProfileDraft] = React.useState<{ name: string; unitPrice: string; manufacturerId?: string }>({
    name: "",
    unitPrice: "",
  });
  const [editDraft, setEditDraft] = React.useState<LineItem | null>(null);
  const [editActiveProfileId, setEditActiveProfileId] = React.useState<string | undefined>(undefined);
  const [showAddItemModal, setShowAddItemModal] = React.useState(false);
  /** When set, the add-item calculator modal is editing this existing line instead of adding a new one. */
  const [addItemModalEditingId, setAddItemModalEditingId] = React.useState<string | null>(null);
  const [editItemModalContentEl, setEditItemModalContentEl] = React.useState<HTMLDivElement | null>(null);
  const [customAddonDraft, setCustomAddonDraft] = React.useState<{ name: string; price: string }>({ name: "", price: "" });
  const [showFreeFormInput, setShowFreeFormInput] = React.useState(false);
  const [newFreeFormDraft, setNewFreeFormDraft] = React.useState<{ name: string; price: string; qty: string }>({
    name: "",
    price: "0",
    qty: "1",
  });
  /** Inline edit: which cell is being edited (field: profile | dims | location | details | unitPrice | qty) */
  const [editingCell, setEditingCell] = React.useState<{ itemId: string; field: string } | null>(null);
  const [editingValue, setEditingValue] = React.useState("");
  /** Inline edit for free-form additions: which cell (addon id + field) and draft value */
  const [editingFreeFormCell, setEditingFreeFormCell] = React.useState<{ id: string; field: "name" | "price" | "qty" } | null>(null);
  const [editingFreeFormValue, setEditingFreeFormValue] = React.useState("");
  /** Pointer-based drag: type + id + label for preview, and cursor position for floating card */
  const [dragState, setDragState] = React.useState<{
    type: "item" | "freeform";
    id: string;
    label: string;
  } | null>(null);
  const [dragPreviewPos, setDragPreviewPos] = React.useState<{ x: number; y: number } | null>(null);
  const [calcDrawingOpen, setCalcDrawingOpen] = React.useState(false);
  const [itemsView, setItemsView] = React.useState<"table" | "cards">(() => {
    try {
      const saved = localStorage.getItem("aluprice:itemsView");
      if (saved === "cards" || saved === "table") return saved;
      // Phones: one card per item reads better than a wide table.
      return typeof window !== "undefined" && window.innerWidth < 640 ? "cards" : "table";
    } catch {
      return "table";
    }
  });
  const changeItemsView = (view: "table" | "cards") => {
    setItemsView(view);
    try {
      localStorage.setItem("aluprice:itemsView", view);
    } catch {
      /* remembered per device only */
    }
  };
  const customerDisplayName = state.current.customerName.replace(/^לכבוד\s+/, "").trim();
  const [section, setSection] = React.useState<QuoteSection>(() => (customerDisplayName ? "items" : "customer"));
  const [showGlassChange, setShowGlassChange] = React.useState(false);
  const [drawingEditId, setDrawingEditId] = React.useState<string | null>(null);
  const windowFileRef = React.useRef<HTMLInputElement>(null);
  const [windowImportNote, setWindowImportNote] = React.useState<{ text: string; tone: "ok" | "warn" | "error" } | null>(null);
  const [windowImportReview, setWindowImportReview] = React.useState<{ file: File; unit: "cm" | "mm" } | null>(null);
  const [windowImportPreview, setWindowImportPreview] = React.useState<{ result: WindowImportResult; mode: "append" | "replace" } | null>(null);
  const itemsRef = React.useRef(state.current.items);
  const freeFormRef = React.useRef(state.current.freeFormAdditions);
  itemsRef.current = state.current.items;
  freeFormRef.current = state.current.freeFormAdditions;

  function closeProfileModal() {
    setShowAddProfileModal(false);
    setProfileModalEditId(null);
    setAddProfileDraft({ name: "", unitPrice: "" });
  }

  const usedManufacturers = useMemo(
    () => quoteManufacturers(state.current.items, state.profiles, state.manufacturers),
    [state.current.items, state.profiles, state.manufacturers]
  );

  const quoteProfileSources = useMemo(
    () => collectQuoteProfileSources(state.current.items),
    [state.current.items]
  );

  const canRemapAsCopy = Boolean(state.current.customerName.trim());

  function openRemapProfilesModal() {
    const initial: Record<string, string> = {};
    for (const src of collectQuoteProfileSources(state.current.items)) {
      initial[src.key] = "";
    }
    setRemapDraft(initial);
    setRemapApplyAllId("");
    setShowRemapProfilesModal(true);
  }

  function closeRemapProfilesModal() {
    setShowRemapProfilesModal(false);
    setRemapDraft({});
    setRemapApplyAllId("");
  }

  function commitRemapProfiles() {
    if (!onRemapQuoteProfiles) return;
    const mapping: Record<string, string> = {};
    for (const [key, targetId] of Object.entries(remapDraft)) {
      if (targetId) mapping[key] = targetId;
    }
    if (Object.keys(mapping).length === 0) {
      closeRemapProfilesModal();
      return;
    }
    onRemapQuoteProfiles(mapping, { asCopy: remapAsCopy && canRemapAsCopy });
    closeRemapProfilesModal();
  }

  function commitProfileModal() {
    const name = addProfileDraft.name.trim() || "פרופיל חדש";
    const unitPrice = parseLooseNumber(addProfileDraft.unitPrice) || 0;
    const manufacturerId = addProfileDraft.manufacturerId;
    if (profileModalEditId && onUpdateProfileQuick) {
      onUpdateProfileQuick(profileModalEditId, name, unitPrice, manufacturerId);
    } else if (onAddProfileQuick) {
      const newId = onAddProfileQuick(name, unitPrice, manufacturerId);
      if (editingItemId) {
        setEditActiveProfileId(newId);
        setEditDraft((d) =>
          d
            ? {
                ...d,
                profileId: newId,
                profileName: name.trim() || "פרופיל חדש",
                unitPrice: String(unitPrice),
                priceBasis: "per_m2",
              }
            : d
        );
      }
    }
    closeProfileModal();
  }

  /** Open the full item calculator (same as + הוסף פריט) with this line’s data. */
  function openExistingLineInAddItemModal(itemId: string) {
    onEditItem(itemId);
    setAddItemModalEditingId(itemId);
    setShowAddItemModal(true);
  }

  function closeFreeFormModal() {
    setShowFreeFormInput(false);
    setNewFreeFormDraft({ name: "", price: "0", qty: "1" });
  }

  function closeAddItemModal() {
    setShowAddItemModal(false);
    setCalcDrawingOpen(false);
    setAddItemModalEditingId(null);
    closeProfileModal();
    setCustomAddonDraft({ name: "", price: "" });
    onResetItemEditor?.();
  }

  function addCustomAddonToEditor() {
    const name = customAddonDraft.name.trim();
    if (!name) return;
    setItemEditor({
      ...itemEditor,
      addons: [
        ...itemEditor.addons,
        { id: uuid(), name, price: customAddonDraft.price.trim() || "0", checked: true, custom: true },
      ],
    });
    setCustomAddonDraft({ name: "", price: "" });
  }

  function updateCustomAddonInEditor(id: string, patch: { name?: string; price?: string }) {
    setItemEditor({
      ...itemEditor,
      addons: itemEditor.addons.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  }

  // Motor add-ons follow the window size: the shutter weight (W × H × kg/m²) picks the motor and its price
  // (factory price + markup), unless the price was typed for this line. Over the largest motor: priced by hand.
  const editorWidthCm = parseLooseNumber(itemEditor.widthCm);
  const editorHeightCm = parseLooseNumber(itemEditor.heightCm);
  React.useEffect(() => {
    let changed = false;
    const addons = itemEditor.addons.map((a) => {
      if (a.priceManual || (a.custom && !a.autoMotor)) return a;
      const m = sizedMotor(a.name, editorWidthCm, editorHeightCm, state.shutterMotors);
      if (!m) return a;
      const price = m.sale == null ? a.price : String(m.sale);
      if (a.price === price && a.sizedNote === m.label) return a;
      changed = true;
      return { ...a, price, sizedNote: m.label };
    });
    // Merge into the latest editor: the EKLIEN calculator re-prices the same line on the same size change.
    if (changed) setItemEditor((e) => ({ ...e, addons: e.addons.map((a) => addons.find((x) => x.id === a.id) ?? a) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-price only when the size or the motor table changes
  }, [editorWidthCm, editorHeightCm, state.shutterMotors, itemEditor.addons.length]);

  // The blind (צילון) is priced per m²: its price follows the size too.
  React.useEffect(() => {
    setItemEditor((e) => withBlindsPriced(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-price only when the size changes
  }, [editorWidthCm, editorHeightCm]);

  function removeCustomAddonFromEditor(id: string) {
    setItemEditor({ ...itemEditor, addons: itemEditor.addons.filter((a) => a.id !== id) });
  }

  /** References already used by other windows in this quote (the line being edited is excluded). */
  function otherWindowReferences(): string[] {
    return state.current.items.flatMap((item) =>
      item.id !== addItemModalEditingId && item.configuration?.reference ? [item.configuration.reference] : []
    );
  }

  /** Pick the window / door type in the calculator: the line gets a drawing like the ones in "מוצרים בהצעה". */
  /** The shape on this line was set from the profile; choosing a shape by hand or in the detailed editor clears it. */
  const [shapeAuto, setShapeAuto] = React.useState(true);
  React.useEffect(() => {
    if (showAddItemModal) setShapeAuto(!addItemModalEditingId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset once per opening of the calculator
  }, [showAddItemModal, addItemModalEditingId]);
  // An EKLIEN line is priced by the calculator (no active profile); its catalog profile still gives the shapes.
  const activeProfile = state.profiles.find((p) => p.id === (activeProfileId ?? eklienCatalogProfileId(itemEditor)));
  const shapeSuggestion = React.useMemo(() => profileWindowSuggestion(activeProfile), [activeProfile]);
  const quoteProfileIds = React.useMemo(() => {
    const count = new Map<string, number>();
    for (const it of state.current.items) if (it.profileId) count.set(it.profileId, (count.get(it.profileId) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [state.current.items]);

  /** The editor with a fresh drawing of `type` (keeps the line's size, reference and quantity). */
  function editorWithShape(editor: LineItem, type: RfqOpeningType | null, suggestion?: WindowSuggestion): LineItem {
    if (!type) return { ...editor, configuration: undefined, configurationNeedsReview: undefined };
    const prev = editor.configuration;
    const prevRef = prev?.reference?.trim() ?? "";
    const sameKind = prevRef !== "" && prevRef.startsWith(type.includes("door") ? "D" : "W");
    const hasWidth = parseLooseNumber(editor.widthCm) > 0;
    const hasHeight = parseLooseNumber(editor.heightCm) > 0;
    let cfg = createRfqItem({
      id: prev?.id ?? uuid(),
      openingType: type,
      unit: dimensionUnit,
      reference: sameKind ? prevRef : nextWindowReference(type, otherWindowReferences(), prevRef),
      withDefaultSize: true,
    });
    if (hasWidth) cfg = { ...cfg, widthCm: parseLooseNumber(editor.widthCm) };
    if (hasHeight) cfg = { ...cfg, heightCm: parseLooseNumber(editor.heightCm) };
    cfg = applySuggestionToConfig(cfg, suggestion);
    const next: LineItem = {
      ...editor,
      widthCm: hasWidth ? editor.widthCm : cfg.widthCm != null ? String(cfg.widthCm) : "",
      heightCm: hasHeight ? editor.heightCm : cfg.heightCm != null ? String(cfg.heightCm) : "",
      configuration: cfg,
      configurationNeedsReview: false,
    };
    return withSyncedConfiguration(next);
  }

  /** Shape chosen by hand. */
  function chooseEditorOpeningType(type: RfqOpeningType | null) {
    setShapeAuto(false);
    if (type && itemEditor.configuration?.openingType === type) return;
    setItemEditor(withEklienShape(editorWithShape(itemEditor, type, shapeSuggestion)));
  }

  /** A catalog profile that stands for an EKLIEN price-list series prices the line in the EKLIEN calculator. */
  function withEklienProfile(line: LineItem, profile: Profile | undefined): LineItem | null {
    const series = eklienSeriesForProfile(profile);
    if (!series) return null;
    const base = eklienConfigForSeries(series.id, line.eklien, line.configuration?.openingType, state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS, profile?.name);
    return applyEklienToLine(line, eklienConfigFromShape(base, line.configuration), parseLooseNumber);
  }

  /** The catalog profile of the line's EKLIEN series (shown as the chosen profile). */
  function eklienCatalogProfileId(line: LineItem): string | undefined {
    const seriesId = line.eklien?.seriesId;
    return seriesId ? state.profiles.find((p) => eklienSeriesForProfile(p)?.id === seriesId)?.id : undefined;
  }

  /**
   * A profile was chosen: draw the window its series makes. A shape set from the previous profile is replaced; a shape
   * chosen by hand stays when the new profile makes it too, and a compound window drawn by hand is never thrown away.
   */
  function pickProfile(id: string | undefined, chosenType?: RfqOpeningType, shape?: Omit<WizardShape, "type">) {
    const profile = state.profiles.find((p) => p.id === id);
    const eklienProfile = Boolean(eklienSeriesForProfile(profile));
    let editor = itemEditor;
    if (editor.eklien && id && !eklienProfile) editor = { ...editor, eklien: undefined, manualUnitPrice: "", priceBasis: "per_m2" };
    const sug = profileWindowSuggestion(profile);
    const cur = editor.configuration;
    if (chosenType) {
      // Chosen by shape first: draw that shape with this profile, whatever was drawn before.
      if (cur?.openingType !== chosenType) editor = editorWithShape(editor, chosenType, sug);
      // Chosen in the product steps: the drawing has the chosen sashes and fixed light.
      if (shape && editor.configuration && editor.configuration.openingType === chosenType) {
        const info = shapeInfo(editor.configuration);
        if (info.structure !== shape.structure || info.count !== shape.panels) {
          editor = withSyncedConfiguration({ ...editor, configuration: reshape(editor.configuration, shape.structure, shape.panels) });
        }
      }
      setShapeAuto(false);
    } else if (sug) {
      const want = preferredType(sug, parseLooseNumber(editor.heightCm));
      const handDrawn = Boolean(cur && !shapeAuto);
      const compound = Boolean(cur && cur.openingType !== "custom" && shapeInfo(cur).structure === "custom");
      if (!cur) {
        if (want) {
          editor = editorWithShape(editor, want, sug);
          setShapeAuto(true);
        }
      } else if (!handDrawn) {
        editor = want ? editorWithShape(editor, want, sug) : editorWithShape(editor, null);
        setShapeAuto(true);
      } else if (!compound && cur.openingType !== "custom" && !sug.types.includes(cur.openingType) && want) {
        editor = editorWithShape(editor, want, sug);
        setShapeAuto(true);
      }
    }
    // EKLIEN price-list series: the calculator prices the line, following the drawn shape.
    const priced = withEklienProfile(editor, profile);
    if (priced) {
      setItemEditor(priced);
      setActiveProfileId(undefined);
      return;
    }
    if (editor !== itemEditor) setItemEditor(editor);
    setActiveProfileId(id);
  }

  /** Another maker was chosen in the product steps: its product, price, drawing and automatic add-ons are cleared. */
  function clearForManufacturer() {
    setActiveProfileId(undefined);
    setShapeAuto(true);
    setItemEditor({
      ...itemEditor,
      eklien: undefined,
      profileId: undefined,
      profileName: undefined,
      unitPrice: "0",
      manualUnitPrice: "",
      priceBasis: "per_m2",
      configuration: undefined,
      configurationNeedsReview: undefined,
      addons: itemEditor.addons
        .filter((a) => !(a.custom && a.autoMotor) && !a.blinds)
        .map((a) => (a.autoRule ? { ...a, checked: false, autoRule: undefined } : a)),
    });
  }

  // Add-ons the configuration requires (the tilt-and-turn mechanism) follow the drawing and the product.
  React.useEffect(() => {
    if (!showAddItemModal) return;
    setItemEditor((e) => {
      // EKLIEN windows take their mechanism from the EKLIEN picker, not from the Klil / Alumil add-ons.
      if (e.eklien || activeProfile?.manufacturerId === EKLEIN_ID) {
        const cleared = e.addons.filter((a) => !a.autoRule && !a.blinds);
        return cleared.length === e.addons.length ? e : { ...e, addons: cleared };
      }
      const addons = withAutoAddons(e.addons, state.addons, e.configuration, activeProfile);
      return addons === e.addons ? e : { ...e, addons };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check when the drawing or the product changes
  }, [showAddItemModal, itemEditor.configuration, activeProfile?.id, state.addons]);

  // The quick-add button (+) of the app shell opens the item calculator.
  React.useEffect(() => {
    const open = () => {
      setAddItemModalEditingId(null);
      setShowAddItemModal(true);
    };
    window.addEventListener("aluprice:add-item", open);
    return () => window.removeEventListener("aluprice:add-item", open);
  }, []);

  /** Height typed: a profile-drawn window turns into the door of the same system at 2 m and back. */
  function editorAfterHeight(editor: LineItem): LineItem {
    if (!shapeAuto || !shapeSuggestion || !editor.configuration) return editor;
    const want = preferredType(shapeSuggestion, parseLooseNumber(editor.heightCm));
    if (!want || want === editor.configuration.openingType) return editor;
    if (shapeInfo(editor.configuration).structure === "custom") return editor;
    return editorWithShape(editor, want, shapeSuggestion);
  }

  React.useEffect(() => {
    if (!dragState) return;
    const onMove = (e: PointerEvent) => setDragPreviewPos({ x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const tr = el?.closest("tr[data-drag-row]");
      const targetId = tr?.getAttribute(dragState.type === "item" ? "data-item-id" : "data-freeform-id") ?? null;
      if (targetId && targetId !== dragState.id) {
        if (dragState.type === "item") {
          const items = [...itemsRef.current];
          const fromIdx = items.findIndex((i) => i.id === dragState.id);
          const toIdx = items.findIndex((i) => i.id === targetId);
          if (fromIdx !== -1 && toIdx !== -1) {
            const [removed] = items.splice(fromIdx, 1);
            items.splice(toIdx, 0, removed);
            updateCurrent("items", items);
          }
        } else {
          const list = [...freeFormRef.current];
          const fromIdx = list.findIndex((a) => a.id === dragState.id);
          const toIdx = list.findIndex((a) => a.id === targetId);
          if (fromIdx !== -1 && toIdx !== -1) {
            const [removed] = list.splice(fromIdx, 1);
            list.splice(toIdx, 0, removed);
            onReorderFreeFormAdditions(list);
          }
        }
      }
      setDragState(null);
      setDragPreviewPos(null);
    };
    window.addEventListener("pointermove", onMove, { capture: true });
    window.addEventListener("pointerup", onUp, { capture: true });
    return () => {
      window.removeEventListener("pointermove", onMove, { capture: true });
      window.removeEventListener("pointerup", onUp, { capture: true });
    };
  }, [dragState, updateCurrent, onReorderFreeFormAdditions]);

  React.useEffect(() => {
    if (showAddItemModal && !addItemModalEditingId) onResetItemEditor?.();
  }, [showAddItemModal, addItemModalEditingId, onResetItemEditor]);

  // Only when the edited row changes — not on every items save — avoids a feedback loop with the auto-save effect below.
  React.useEffect(() => {
    if (!editingItemId) return;
    const item = state.current.items.find((it) => it.id === editingItemId);
    if (item) {
      setEditDraft({ ...item });
      setEditActiveProfileId(item.profileId);
    }
  }, [editingItemId]);

  React.useEffect(() => {
    if (editDraft && editActiveProfileId) {
      const p = state.profiles.find((p) => p.id === editActiveProfileId);
      if (p) {
        setEditDraft((d) => ({
          ...withoutOtherMakersEklien(d!, p),
          profileId: p.id,
          profileName: p.name,
          unitPrice: String(p.unitPrice),
          priceBasis: "per_m2",
          // A newly chosen profile with a roller shutter ticks the motor add-on (setting "auto add").
          addons:
            d!.profileId === p.id
              ? d!.addons
              : withAutoMotor(d!.addons, state.addons, p, parseLooseNumber(d!.widthCm), parseLooseNumber(d!.heightCm), state.shutterMotors, uuid),
        }));
      }
    } else if (editDraft && !editActiveProfileId) {
      // A line priced by the EKLIEN calculator keeps the name the calculator wrote.
      setEditDraft((d) => (d!.eklien ? d! : {
        ...d!,
        profileId: undefined,
        profileName: undefined,
      }));
    }
  }, [editActiveProfileId, state.profiles]);

  // Auto-save item edits to state (and thus to storage) on every change in the edit modal
  React.useEffect(() => {
    if (!editingItemId || !editDraft) return;
    const manual = (editDraft.manualUnitPrice ?? "").trim();
    const updated: LineItem = {
      ...editDraft,
      manualUnitPrice: manual || undefined,
      subtotal: lineTotal({ ...editDraft, manualUnitPrice: manual || undefined }),
    };
    onUpdateItem(editingItemId, updated);
  }, [editingItemId, editDraft, onUpdateItem]);

  const handleSaveEdit = () => {
    if (!editDraft || !editingItemId) return;
    
    const manual = (editDraft.manualUnitPrice ?? "").trim();
    const subtotal = lineTotal({ ...editDraft, manualUnitPrice: manual || undefined });

    const updated: LineItem = {
      ...editDraft,
      manualUnitPrice: manual || undefined,
      subtotal,
    };

    onUpdateItem(editingItemId, updated);
    setEditingItemId(null);
    setEditDraft(null);
    setEditActiveProfileId(undefined);
  };

  const liveArea = useMemo(() => {
    const w = parseLooseNumber(itemEditor.widthCm);
    const h = parseLooseNumber(itemEditor.heightCm);
    return (w * h) / 10000;
  }, [itemEditor.widthCm, itemEditor.heightCm]);

  const liveAddonsSumPerItem = useMemo(
    () =>
      itemEditor.addons.reduce(
        (sum, a) => sum + (a.checked ? parseLooseNumber(a.price) : 0),
        0
      ),
    [itemEditor.addons]
  );

  const livePerItemPrice = useMemo(() => lineUnitPrice(itemEditor), [itemEditor]);

  const liveQty = useMemo(
    () => Math.max(0, parseLooseNumber(itemEditor.qty)),
    [itemEditor.qty]
  );
  const liveLineSubtotal = useMemo(
    () => livePerItemPrice * liveQty,
    [livePerItemPrice, liveQty]
  );

  const { priced, agreed } = useMemo(
    () => {
      const input = {
        lines: state.current.items,
        freeForm: state.current.freeFormAdditions,
        taxPercentText: state.current.taxPercentText ?? "18",
        discountPercentText: state.current.discountPercentText,
        discountMode: state.current.discountMode,
        discountFinalText: state.current.discountFinalText,
        agreedPriceText: state.current.agreedPriceText,
      };
      const agreed = agreedPricing(input);
      return { agreed, priced: agreed?.money ?? quoteMoney(input) };
    },
    [
      state.current.items,
      state.current.freeFormAdditions,
      state.current.taxPercentText,
      state.current.discountPercentText,
      state.current.discountMode,
      state.current.discountFinalText,
      state.current.agreedPriceText,
    ]
  );
  /** The items as the customer sees them: at the agreed price when there is one. */
  const soldItems = agreed?.lines ?? state.current.items;
  const totalSubTotal = priced.sub;

  /** The discount / VAT side panel — hidden by default so the document gets the full width; remembered between visits. */
  const [summaryPanelOpen, setSummaryPanelOpen] = React.useState(() => {
    try { return localStorage.getItem("quote.summaryPanelOpen") === "1"; } catch { return false; }
  });
  const summaryPanelRef = React.useRef<HTMLElement>(null);
  const toggleSummaryPanel = React.useCallback(() => {
    // On a narrow screen the panel is below the items: bring it into view when it opens.
    window.setTimeout(() => {
      if (window.innerWidth < 1024) summaryPanelRef.current?.scrollIntoView({ block: "start" });
    }, 60);
    setSummaryPanelOpen((open) => {
      try { localStorage.setItem("quote.summaryPanelOpen", open ? "0" : "1"); } catch { /* ignore */ }
      return !open;
    });
  }, []);

  const taxDecimal = useMemo(() => {
    const raw = state.current.taxPercentText ?? "18";
    const n = parseLooseNumber(raw);
    if (n === 0) return 0;
    if (n > 1.0) return n / 100;
    return n;
  }, [state.current.taxPercentText]);

  const taxValue = priced.tax;
  const grandTotal = priced.grand;

  const itemsColumnContent = useMemo<ItemsColumnContent>(() => {
    const items = soldItems;
    const rows = items.flatMap((it) => {
      const w = parseLooseNumber(it.widthCm);
      const h = parseLooseNumber(it.heightCm);
      const perItem = lineUnitPrice(it) - subAddonSum(it);
      const qty = Math.max(0, parseLooseNumber(it.qty));
      const addonsText = it.addons
        .filter((a) => a.checked && !a.custom)
        .map((a) => `${a.name} (${fmtCurrency.format(parseLooseNumber(a.price))})`)
        .join(" • ");
      return [
        {
          dims:
            dimensionUnit === "mm"
              ? `${fmtNumber.format(Math.round(cmToDisplay(w, dimensionUnit)))}×${fmtNumber.format(Math.round(cmToDisplay(h, dimensionUnit)))}`
              : `${fmtNumber.format(w)}×${fmtNumber.format(h)}`,
          perItem,
          qty,
          // The row shows the selected profile's name (falls back to the stored name)
          profile: state.profiles.find((p) => p.id === it.profileId)?.name || it.profileName || "",
          location: it.location || "",
          details: it.configuration ? addonsText : [it.details, addonsText].filter(Boolean).join(" — "),
        },
        ...lineSubAddons(it).map((a) => ({
          dims: "",
          perItem: parseLooseNumber(a.price),
          qty,
          profile: SUB_ADDON_PROFILE_LABEL,
          location: "",
          details: a.name,
        })),
      ];
    });
    state.current.freeFormAdditions.forEach((add) => {
      rows.push({
        dims: "",
        perItem: parseLooseNumber(add.price),
        qty: Math.max(0, parseLooseNumber(add.qty)),
        profile: ADDITION_PROFILE_LABEL,
        location: "",
        details: add.name || "",
      });
    });
    return {
      headers: {
        num: "מס׳",
        profile: "פרופיל",
        dims: dimensionUnit === "mm" ? "מידות (מ״מ)" : "מידות (ס״מ)",
        location: "מיקום",
        details: "פרטים",
        unitPrice: "מחיר ליח׳",
        qty: "כמות",
        total: "סה״כ",
        actions: "פעולות",
      },
      num: rows.map((_, i) => String(i + 1)),
      profile: rows.map((r) => r.profile),
      dims: rows.map((r) => r.dims),
      location: rows.map((r) => r.location),
      details: rows.map((r) => r.details),
      unitPrice: rows.map((r) => fmtCurrency.format(r.perItem)),
      qty: rows.map((r) => fmtNumber.format(r.qty)),
      total: rows.map((r) => fmtCurrency.format(r.perItem * r.qty)),
      actions: rows.length ? ["מחיקה"] : [],
      thumbRefs: items.filter((it) => it.configuration).map((it) => it.configuration!.reference || ""),
    };
  }, [state.current.items, state.current.freeFormAdditions, state.profiles, dimensionUnit]);
  const itemsColumns = useItemsColumnWidths(itemsColumnContent);
  // Compact layout lets the dimensions wrap before "×" (width on top, height below)
  const dimsColClass = itemsColumns.compact ? "td-dims-compact" : "td-nowrap-col";
  const merged = itemsColumns.merged;
  /** Location+details (and unit price+quantity) share one cell in the merged layout. */
  const pairCells = (
    first: React.ReactNode,
    second: React.ReactNode,
    firstClass: string,
    secondClass: string,
    secondLabel?: string
  ) =>
    merged ? (
      <Td className={firstClass}>
        {first}
        {second != null && (
          <div className="mt-1 flex items-start gap-1 text-xs text-slate-600">
            {secondLabel && <span className="shrink-0 pt-0.5">{secondLabel}</span>}
            <div className="min-w-0 flex-1">{second}</div>
          </div>
        )}
      </Td>
    ) : (
      <>
        <Td className={firstClass}>{first}</Td>
        <Td className={secondClass}>{second}</Td>
      </>
    );
  const formatDims = (a: string, b: string) =>
    itemsColumns.compact ? (
      // LTR so the "×" stays next to the height: "3,520" / "×2,900"
      <bdi dir="ltr">
        {a}
        <wbr />×{b}
      </bdi>
    ) : (
      `${a}×${b}`
    );
  const deleteButton = (onClick: () => void, label: string) =>
    itemsColumns.compact ? (
      <button
        type="button"
        className="inline-flex items-center justify-center rounded-md border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
        onClick={onClick}
        aria-label={label}
        title="מחק"
      >
        <Trash2 className="w-4 h-4" aria-hidden />
      </button>
    ) : (
      <button
        type="button"
        className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-sm font-medium text-red-600 hover:bg-red-100"
        onClick={onClick}
        aria-label={label}
        title="מחק"
      >
        מחיקה
      </button>
    );

  const toolbarRef = React.useRef<HTMLDivElement>(null);
  useHeightVar(toolbarRef, "--quote-toolbar-h");

  return (
    <section className="flex flex-col gap-4 min-w-0 w-full">
      {/* Floating drag preview — follows cursor when reordering */}
      {dragState && (
        <div
          dir="rtl"
          className="fixed z-[99999] pointer-events-none text-sm font-semibold text-slate-800 bg-white rounded-xl shadow-lg border-2 border-sky-400 px-4 py-2 whitespace-nowrap"
          style={{
            left: (dragPreviewPos?.x ?? 0) + 12,
            top: (dragPreviewPos?.y ?? 0) + 12,
          }}
        >
          {dragState.label} — גרור לסידור
        </div>
      )}
      {/* Workspace header — the document, its customer and the main actions stay on screen at every width. Labels shorten by the width of the bar itself, so it never takes more than two rows */}
      <div ref={toolbarRef} data-testid="quote-toolbar" className="quote-toolbar quote-toolbar-pinned @container z-30 px-3 sm:px-4 py-2 sm:py-2.5 bg-white border border-slate-200 rounded-xl shadow-md flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-[9rem]">
          <div className="text-xs text-slate-500">
            {DOCUMENT_TYPE_LABELS[state.current.documentType ?? "quote"]}
            {state.current.documentType !== "payment_request" && state.current.quoteNumber
              ? ` · מס׳ ${String(state.current.quoteNumber).padStart(4, "0")}`
              : state.current.documentType === "payment_request" && state.current.documentNumber
              ? ` · מס׳ ${String(state.current.documentNumber).padStart(4, "0")}`
              : ""}
            <SavedNote isSaved={isSaved} hasUnsavedChanges={hasUnsavedChanges} className="ms-2 @[860px]:hidden" />
          </div>
          {customerDisplayName ? (
            <div className="text-lg font-semibold truncate">{customerDisplayName}</div>
          ) : (
            <button type="button" className="text-lg font-semibold text-amber-700 hover:underline" onClick={() => setSection("customer")}>
              הזן/י שם לקוח
            </button>
          )}
          {(usedManufacturers.length > 0 || (savedQuote && onRenameQuote)) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {usedManufacturers.map((m) => (
                <ManufacturerBadge key={m.id} manufacturer={m} className="h-4" />
              ))}
              {savedQuote && onRenameQuote && <QuoteNameEdit quote={savedQuote} onRename={onRenameQuote} />}
            </div>
          )}
        </div>
        {savedQuote && onSetQuoteStatus && (
          <QuoteStatusSelect quote={savedQuote} onChange={(status) => onSetQuoteStatus(savedQuote.id, status)} />
        )}
        <div className="basis-full @[860px]:basis-auto flex flex-wrap items-center gap-1.5 @[860px]:gap-2.5">
        <SaveQuoteControl onSave={onSaveQuote} isSaved={isSaved} hasUnsavedChanges={hasUnsavedChanges} />
        {onOpenProduction && savedQuote?.status === "approved" && state.current.documentType !== "payment_request" && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onOpenProduction}
            title="לעבודת הביצוע: ההצעה אושרה — ייצור, הזמנות ובקשות לספק"
            aria-label="לעבודת הביצוע"
          >
            <Calculator className="w-4 h-4 shrink-0" aria-hidden />
            <span className="hidden @[860px]:inline">לעבודת הביצוע</span>
            <span className="hidden @[500px]:inline @[860px]:hidden">לעבודה</span>
          </button>
        )}
        {onPrintPdf && (
          <button type="button" className="btn btn-secondary" onClick={onPrintPdf} title="פתיחת ה-PDF בצופה להדפסה ובחירת מדפסת" aria-label="הדפסה">
            <Printer className="w-4 h-4 shrink-0" aria-hidden />
            <span className="hidden @[560px]:inline">הדפסה</span>
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={onExportPdf} aria-label="ייצוא PDF">
          <FileDown className="w-4 h-4 shrink-0" aria-hidden />
          <span>
            <span className="hidden @[620px]:inline">ייצוא </span>PDF
          </span>
        </button>
        {onSendWhatsapp && (
          <button
            type="button"
            className="btn text-white bg-[#25D366] hover:bg-[#1ebe5b] border border-[#1ebe5b]"
            onClick={onSendWhatsapp}
            aria-label="שליחה בוואטסאפ"
            title={
              whatsappPhone
                ? `שליחת ה-PDF ללקוח בוואטסאפ (${whatsappPhoneRaw || state.current.customerPhone})`
                : "שיתוף ה-PDF (וואטסאפ או כל אפליקציה). לשליחה ישר ללקוח — מוסיפים טלפון בכרטיס הלקוח"
            }
          >
            <WhatsappIcon className="w-4 h-4 shrink-0" />
            <span className="hidden @[860px]:inline">שליחה בוואטסאפ</span>
            <span className="hidden @[400px]:inline @[860px]:hidden">וואטסאפ</span>
          </button>
        )}
        {onSendEmail && (
          <button type="button" className="btn btn-secondary" onClick={onSendEmail} aria-label="שליחה במייל" title="שליחת ה-PDF ללקוח במייל">
            <Mail className="w-4 h-4 shrink-0" aria-hidden />
            <span className="hidden @[500px]:inline">מייל</span>
          </button>
        )}
        {showPdfFolderControl && onOpenPdfFolder && (
          <button
            type="button"
            className="btn btn-ghost px-2"
            onClick={onOpenPdfFolder}
            title={pdfSaveFolder ? `פתח את תיקיית ה-PDF: ${pdfSaveFolder}` : "פתח את תיקיית ה-PDF (משנים אותה בהגדרות)"}
            aria-label="פתח תיקיית PDF"
          >
            <FolderOpen className="w-4 h-4" aria-hidden />
          </button>
        )}
        </div>
      </div>

      {/* Sections of the document */}
      <nav className="flex gap-1 border-b border-slate-200 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="חלקי המסמך">
        {QUOTE_SECTIONS.map((entry) => {
          const active = section === entry.key;
          const count = entry.key === "items" ? state.current.items.length + (state.current.freeFormAdditions?.length ?? 0) : 0;
          return (
            <button
              key={entry.key}
              type="button"
              aria-current={active ? "page" : undefined}
              className={`px-3 sm:px-4 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${
                active ? "border-sky-600 text-sky-700" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
              onClick={() => setSection(entry.key)}
            >
              {entry.label}
              {count > 0 && <span className="ms-1.5 rounded-full bg-slate-100 text-slate-600 text-xs px-1.5">{count}</span>}
              {entry.key === "customer" && !customerDisplayName && <span className="ms-1.5 text-amber-600" aria-label="חסר">●</span>}
            </button>
          );
        })}
      </nav>

      <div className={`grid gap-4 items-start ${summaryPanelOpen ? "lg:grid-cols-[minmax(0,1fr)_300px]" : ""}`}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 min-w-0">
          {section === "customer" && (
            <>
            {/* Document type */}
            <section className="card p-4 w-full">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                <DocumentHeader
                  title={DOCUMENT_TYPE_LABELS[state.current.documentType ?? "quote"]}
                  subtitle={
                    state.current.documentType !== "payment_request" && state.current.quoteNumber
                      ? `הצעה מס׳ ${String(state.current.quoteNumber).padStart(4, "0")}`
                      : "סוג מסמך"
                  }
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-slate-700">סוג הקובץ</label>
                  <Select
                    value={state.current.documentType ?? "quote"}
                    onValueChange={(v) =>
                      updateCurrent("documentType", (v === "payment_request" ? "payment_request" : "quote") as DocumentType)
                    }
                  >
                    <SelectTrigger className="w-full bg-white">
                      <SelectValue placeholder="בחר סוג מסמך" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="quote">{DOCUMENT_TYPE_LABELS.quote}</SelectItem>
                      <SelectItem value="payment_request">
                        {DOCUMENT_TYPE_LABELS.payment_request}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {state.current.documentType === "payment_request" && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    {state.current.documentNumber != null && state.current.documentNumber > 0 ? (
                      <>
                        מספר חשבון עסקה:{" "}
                        <span className="font-semibold tabular-nums">
                          {String(state.current.documentNumber).padStart(4, "0")}
                        </span>
                      </>
                    ) : (
                      <>מספר רץ יוקצה אוטומטית בשמירה / ייצוא</>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Customer inline form */}
            <section className="card p-4 w-full">
              <h2 className="text-xl font-semibold mb-3">פרטי לקוח</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <LabeledInput
                  label="שם לקוח* (לכבוד)"
                  placeholder="חובה - יופיע 'לכבוד' אוטומטית"
                  value={state.current.customerName.startsWith("לכבוד ") 
                    ? state.current.customerName.replace(/^לכבוד\s+/, "")
                    : state.current.customerName}
                  onChange={(v) => {
                    // Always add "לכבוד" prefix if not already present
                    // Preserve ALL spaces in the name (allows multiple names with spaces)
                    // Remove "לכבוד " prefix if user typed it
                    let namePart = v.replace(/^לכבוד\s+/, "");
              
                    // Check if empty (only trim for the check, don't modify the actual value)
                    const isEmpty = !namePart.trim();
              
                    if (isEmpty) {
                      updateCurrent("customerName", "");
                    } else {
                      // Preserve ALL spaces - don't trim! Only remove leading spaces from the beginning
                      // This allows users to type "John Smith" or "John  Smith" with spaces
                      const withoutLeadingSpaces = namePart.replace(/^\s+/, "");
                
                      // Add "לכבוד" prefix with the name (ALL spaces preserved, including trailing)
                      updateCurrent("customerName", `לכבוד ${withoutLeadingSpaces}`);
                    }
                  }}
                />
                <LabeledInput
                  label="טלפון"
                  placeholder="אופציונלי"
                  value={state.current.customerPhone}
                  onChange={(v) => updateCurrent("customerPhone", v)}
                  inputMode="tel"
                />
                <LabeledInput
                  label="אימייל"
                  placeholder="אופציונלי"
                  value={state.current.customerEmail}
                  onChange={(v) => updateCurrent("customerEmail", v)}
                  inputMode="email"
                />
                <LabeledInput
                  label="הערות ללקוח (לא חובה)"
                  placeholder=""
                  value={state.current.customerNotes}
                  onChange={(v) => updateCurrent("customerNotes", v)}
                  multiline
                  rows={3}
                />
              </div>
            </section>
            </>
          )}
          {section === "items" && (
            <>
            {/* Items Table + totals + save/export */}
            <section className="card p-4 w-full">
              <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-semibold">
                    {state.current.documentType === "payment_request" ? "פריטי החשבון" : "פריטי ההצעה"}
                  </h2>
                  <input
                    ref={windowFileRef}
                    type="file"
                    accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (!file) return;
                      void (async () => {
                        const result = importWindowsFromFile({
                          fileName: file.name,
                          bytes: new Uint8Array(await file.arrayBuffer()),
                          profiles: state.profiles,
                          addons: state.addons,
                          existingReferences: state.current.items.flatMap((item) => (item.configuration?.reference ? [item.configuration.reference] : [])),
                          dimensionUnit,
                        });
                        if (result.lines.length) {
                          setWindowImportPreview({ result, mode: "append" });
                          setWindowImportReview(null);
                        } else if (result.needsReview) {
                          setWindowImportReview({ file, unit: result.unit ?? dimensionUnit });
                        } else {
                          setWindowImportReview(null);
                        }
                        const tone = result.lines.length === 0 ? "error" : result.skipped.length || result.message.includes("בלי פרופיל") ? "warn" : "ok";
                        setWindowImportNote({ text: result.message, tone });
                      })();
                    }}
                  />
                  <button
                    type="button"
                    className="px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 text-sky-800 text-sm hover:bg-sky-100"
                    onClick={() => windowFileRef.current?.click()}
                  >
                    ייבוא חלונות מ-Excel / CSV
                  </button>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm" role="group" aria-label="תצוגת פריטים">
                    {([["table", "טבלה"], ["cards", "כרטיסים עם שרטוט"]] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={itemsView === key}
                        className={`px-3 py-1 rounded-md ${itemsView === key ? "bg-sky-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                        onClick={() => changeItemsView(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer" title="שרטוט ומפרט לכל חלון ודלת — אחרי טבלת הפריטים ב-PDF">
                    <input
                      type="checkbox"
                      className="w-4 h-4"
                      checked={state.current.includeProductDetails !== false}
                      onChange={(e) => updateCurrent("includeProductDetails", e.target.checked)}
                    />
                    <span>שרטוטים ב-PDF</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer" title="הסבר קצר על זכוכית שקופה, אנטי סאן ו-Low-E בסוף ה-PDF (ללא מחירים)">
                    <input
                      type="checkbox"
                      className="w-4 h-4"
                      checked={state.current.glassOptionsSection !== false}
                      onChange={(e) => updateCurrent("glassOptionsSection", e.target.checked)}
                    />
                    <span>אפשרויות זכוכית ב-PDF</span>
                  </label>
                  <label
                    className="flex items-center gap-2 text-sm cursor-pointer"
                    title="כל מוצרי הפרזול והאביזרים המסופקים במסגרת הצעת המחיר הינם מוצרים מקוריים של קליל ו/או הספקים המקוריים של המערכות הרלוונטיות."
                  >
                    <input
                      type="checkbox"
                      className="w-4 h-4"
                      checked={state.current.originalHardwareNote !== false}
                      onChange={(e) => updateCurrent("originalHardwareNote", e.target.checked)}
                    />
                    <span>הערת פרזול מקורי</span>
                  </label>
                  {onRemapQuoteProfiles && state.current.items.length > 0 && (
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm hover:bg-slate-50"
                      onClick={openRemapProfilesModal}
                      title="החלף פרופיל לכל הפריטים בהצעה ובדוק איך המחיר משתנה"
                    >
                      החלף פרופיל בהצעה
                    </button>
                  )}
                  {onChangeGlass && state.current.items.length > 0 && (
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm hover:bg-slate-50"
                      onClick={() => setShowGlassChange(true)}
                      title="בחירת זכוכית אחת לכל החלונות בהצעה, או לחלונות שיסומנו"
                    >
                      החלף זכוכית בהצעה
                    </button>
                  )}
                </div>
              </div>
              <WindowImportNote
                profileNames={state.profiles.map((profile) => profile.name)}
                addonNames={state.addons.map((addon) => addon.name)}
                customerName={state.current.customerName}
              />
              <EklienLinkBanner
                items={state.current.items}
                profiles={state.profiles}
                defaults={state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS}
                onApply={(items) => updateCurrent("items", items)}
              />
              <SupplierGapCard key={state.current.quoteId ?? "new"} items={state.current.items} onApply={(items) => updateCurrent("items", items)} />
              {usedManufacturers.length > 0 && (
                <div className="flex flex-wrap items-center gap-4 mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <span className="text-sm text-slate-600">
                    {usedManufacturers.length > 1 ? "מערכות אלומיניום בהצעה:" : "מערכת אלומיניום בהצעה:"}
                  </span>
                  {usedManufacturers.map((m) => (
                    <ManufacturerBadge key={m.id} manufacturer={m} className="h-7" />
                  ))}
                </div>
              )}
              {windowImportNote && (
                <p
                  className={`text-sm mb-3 ${windowImportNote.tone === "error" ? "text-rose-700" : windowImportNote.tone === "warn" ? "text-amber-800" : "text-emerald-800"}`}
                  role="status"
                >
                  {windowImportNote.text}
                </p>
              )}
              {itemsView === "cards" ? (
                <QuoteProductList
                  items={soldItems}
                  profiles={state.profiles}
                  manufacturers={state.manufacturers}
                  onEditDrawing={(id) => {
                    const item = state.current.items.find((line) => line.id === id);
                    if (item?.configuration) setDrawingEditId(id);
                  }}
                  onEditItem={openExistingLineInAddItemModal}
                  onDuplicate={(id) => onDuplicateItem?.(id)}
                  onRemove={onRemoveItem}
                  onMoveUp={onMoveItemUp}
                  onMoveDown={onMoveItemDown}
                />
              ) : (
              <div className="table-scroll" ref={itemsColumns.containerRef}>
                <table
                  className={`table-quote-items w-full text-sm ${itemsColumns.compact ? "items-compact" : "table-inner-min"} ${merged ? "items-merged" : ""}`}
                  style={{ minWidth: itemsColumns.totalWidth }}
                >
                  <colgroup>
                    {itemsColumns.visibleCols.map((k) => (
                      <col key={k} style={{ width: itemsColumns.widths[k] }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="border-b bg-slate-50">
                      <Th>מס׳</Th>
                      <Th className="td-wrap-col">פרופיל</Th>
                      <Th className={dimsColClass}>{dimensionUnit === "mm" ? "מידות (מ״מ)" : "מידות (ס״מ)"}</Th>
                      {merged ? (
                        <Th className="td-wrap-col">{MERGED_HEADERS.location}</Th>
                      ) : (
                        <>
                          <Th className="td-wrap-col">מיקום</Th>
                          <Th className="td-details-col">פרטים</Th>
                        </>
                      )}
                      {merged ? (
                        <Th>{MERGED_HEADERS.unitPrice}</Th>
                      ) : (
                        <>
                          <Th>מחיר ליח׳</Th>
                          <Th>כמות</Th>
                        </>
                      )}
                      <Th>סה״כ</Th>
                      <Th>פעולות</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.current.items.length === 0 && state.current.freeFormAdditions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={itemsColumns.visibleCols.length}
                          className="text-center py-6 text-slate-500"
                        >
                          אין פריטים עדיין
                        </td>
                      </tr>
                    ) : (
                      state.current.items.map((it, idx) => {
                        const w = parseLooseNumber(it.widthCm);
                        const h = parseLooseNumber(it.heightCm);
                        const addonsSum = it.addons.reduce(
                          (s, a) => s + (a.checked ? parseLooseNumber(a.price) : 0),
                          0
                        );
                        const subAddons = lineSubAddons(it);
                        const subSum = subAddonSum(it);
                        const rateOnly = isOpenAreaRate(it);
                        // Shown: the customer's price. Edited: the calculated one, which the agreed price never changes.
                        const sold = soldItems[idx] ?? it;
                        const calculatedUnit = rateOnly ? parseLooseNumber(it.unitPrice) : lineUnitPrice(it) - subSum;
                        const perItem = rateOnly ? calculatedUnit : lineUnitPrice(sold) - subSum;
                        const qty = Math.max(0, parseLooseNumber(it.qty));
                        const total = lineTotal(sold) - subSum * qty;
                        const totalWithVat = total * (1 + taxDecimal);

                        const addonsText = it.addons
                          .filter((a) => a.checked && !a.custom)
                          .map((a) =>
                            `${a.name} (${fmtCurrency.format(
                              parseLooseNumber(a.price)
                            )})`
                          )
                          .join(" • ");

                        return (
                          <React.Fragment key={it.id}>
                          <tr
                            data-drag-row="item"
                            data-item-id={it.id}
                            className={`border-b ${dragState?.type === "item" && dragState?.id === it.id ? "opacity-50" : ""}`}
                          >
                            <Td>
                              <div
                                className="flex items-center gap-2 cursor-grab active:cursor-grabbing select-none"
                                title="גרור לסידור מחדש"
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    setDragState({ type: "item", id: it.id, label: it.profileName || `פריט ${idx + 1}` });
                                    setDragPreviewPos({ x: e.clientX, y: e.clientY });
                                  }}
                              >
                                <span className="text-slate-400 hover:text-slate-600">⋮⋮</span>
                                <span>{idx + 1}</span>
                              </div>
                            </Td>
                            <Td className="td-wrap-col">
                              <div className="flex items-start justify-end gap-1 w-full min-w-0">
                                <Select
                                  value={state.profiles.some((p) => p.id === it.profileId) ? it.profileId : undefined}
                                  onValueChange={(id) => {
                                    const profile = state.profiles.find((p) => p.id === id);
                                    if (!profile) return;
                                    onUpdateItem(it.id, swapLineProfile(it, profile, { eklien: state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS, blinds: state.shutterMotors.blinds, newId: uuid }));
                                  }}
                                >
                                  <SelectTrigger
                                    className="h-auto min-h-8 flex-1 min-w-0 border-0 bg-transparent px-1 py-0.5 shadow-none whitespace-normal hover:bg-slate-100 [&>span]:line-clamp-none [&>span]:whitespace-normal"
                                    aria-label={`פרופיל שורה ${idx + 1}`}
                                    title="בחר פרופיל"
                                  >
                                    <SelectValue placeholder={it.profileName || "בחר פרופיל"} />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <ProfileOptions profiles={state.profiles} manufacturers={state.manufacturers} />
                                  </SelectContent>
                                </Select>
                                <button
                                  type="button"
                                  className="shrink-0 mt-0.5 p-1 rounded-md text-sky-700 hover:bg-sky-100 border border-transparent hover:border-sky-200"
                                  title="עריכת פריט"
                                  aria-label="עריכת פריט"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openExistingLineInAddItemModal(it.id);
                                  }}
                                >
                                  <Pencil className="w-4 h-4" aria-hidden />
                                </button>
                              </div>
                              {usedManufacturers.length > 0 && (
                                <div className="px-1 mt-0.5">
                                  <ManufacturerBadge
                                    manufacturer={lineManufacturer(it, state.profiles, state.manufacturers)}
                                    className="h-4"
                                  />
                                </div>
                              )}
                              {it.configuration && (
                                <button
                                  type="button"
                                  className="mt-1 flex items-center gap-2 rounded-md px-1 py-0.5 text-xs text-slate-600 hover:bg-sky-50 hover:text-sky-800"
                                  title="עריכת שרטוט"
                                  onClick={() => setDrawingEditId(it.id)}
                                >
                                  <DiagramSvg spec={tableThumb(drawnConfiguration(it) ?? it.configuration)} className="w-14 h-auto shrink-0 rounded border border-slate-200 bg-white" />
                                  <bdi className="font-semibold">{it.configuration.reference}</bdi>
                                </button>
                              )}
                            </Td>
                            <Td className={dimsColClass}>
                              {editingCell?.itemId === it.id && editingCell?.field === "dims" ? (
                                <EditableCellInput
                                  value={editingValue}
                                  onChange={setEditingValue}
                                  onCommit={() => {
                                    const parts = editingValue.split(/[×xX]/).map((s) => parseLooseNumber(s.trim()));
                                    const displayW = parts[0] ?? cmToDisplay(w, dimensionUnit);
                                    const displayH = parts[1] ?? cmToDisplay(h, dimensionUnit);
                                    const nw = displayToCm(displayW, dimensionUnit);
                                    const nh = displayToCm(displayH, dimensionUnit);
                                    const next = { ...it, widthCm: String(nw), heightCm: String(nh) };
                                    onUpdateItem(it.id, { ...next, subtotal: lineTotal(next) });
                                    setEditingCell(null);
                                    setEditingValue("");
                                  }}
                                  onCancel={() => { setEditingCell(null); setEditingValue(""); }}
                                />
                              ) : (
                                <EditableCellButton
                                  onClick={() => {
                                    setEditingCell({ itemId: it.id, field: "dims" });
                                    const dw = cmToDisplay(w, dimensionUnit);
                                    const dh = cmToDisplay(h, dimensionUnit);
                                    setEditingValue(dimensionUnit === "mm" ? `${Math.round(dw)}×${Math.round(dh)}` : `${w}×${h}`);
                                  }}
                                  title={dimensionUnit === "mm" ? "לחץ לעריכה (רוחב×גובה במ״מ)" : "לחץ לעריכה (רוחב×גובה)"}
                                >
                                  {rateOnly
                                    ? "—"
                                    : dimensionUnit === "mm"
                                    ? formatDims(fmtNumber.format(Math.round(cmToDisplay(w, dimensionUnit))), fmtNumber.format(Math.round(cmToDisplay(h, dimensionUnit))))
                                    : formatDims(fmtNumber.format(w), fmtNumber.format(h))}
                                </EditableCellButton>
                              )}
                            </Td>
                            {pairCells(
                              editingCell?.itemId === it.id && editingCell?.field === "location" ? (
                                <EditableCellInput
                                  value={editingValue}
                                  onChange={setEditingValue}
                                  onCommit={() => {
                                    onUpdateItem(it.id, { ...it, location: editingValue.trim() });
                                    setEditingCell(null);
                                    setEditingValue("");
                                  }}
                                  onCancel={() => { setEditingCell(null); setEditingValue(""); }}
                                />
                              ) : (
                                <EditableCellButton
                                  onClick={() => { setEditingCell({ itemId: it.id, field: "location" }); setEditingValue(it.location || ""); }}
                                  title="לחץ לעריכה"
                                >
                                  {it.location || ""}
                                </EditableCellButton>
                              ),
                              editingCell?.itemId === it.id && editingCell?.field === "details" ? (
                                <EditableCellInput
                                  value={editingValue}
                                  onChange={setEditingValue}
                                  onCommit={() => {
                                    onUpdateItem(it.id, { ...it, details: editingValue.trim() });
                                    setEditingCell(null);
                                    setEditingValue("");
                                  }}
                                  onCancel={() => { setEditingCell(null); setEditingValue(""); }}
                                />
                              ) : (
                                <EditableCellButton
                                  onClick={() => { setEditingCell({ itemId: it.id, field: "details" }); setEditingValue(it.details || ""); }}
                                  title="לחץ לעריכה"
                                >
                                  {it.configuration ? addonsText : [it.details, addonsText].filter(Boolean).join(" — ")}
                                </EditableCellButton>
                              ),
                              "td-wrap-col",
                              "td-details-col"
                            )}
                            {pairCells(
                              editingCell?.itemId === it.id && editingCell?.field === "unitPrice" ? (
                                <EditableCellInput
                                  value={editingValue}
                                  onChange={setEditingValue}
                                  inputMode="numeric"
                                  onCommit={() => {
                                    if (!editingValue.trim()) { setEditingCell(null); setEditingValue(""); return; }
                                    const num = parseLooseNumber(editingValue);
                                    if (rateOnly) {
                                      onUpdateItem(it.id, { ...it, unitPrice: String(Math.max(0, num)), manualUnitPrice: "" });
                                    } else {
                                      const newManual = Math.max(0, num - (addonsSum - subSum));
                                      const newSubtotal = (num + subSum) * qty;
                                      onUpdateItem(it.id, {
                                        ...it,
                                        manualUnitPrice: String(newManual),
                                        subtotal: newSubtotal,
                                      });
                                    }
                                    setEditingCell(null);
                                    setEditingValue("");
                                  }}
                                  onCancel={() => { setEditingCell(null); setEditingValue(""); }}
                                />
                              ) : (
                                <EditableCellButton
                                  onClick={() => {
                                    setEditingCell({ itemId: it.id, field: "unitPrice" });
                                    setEditingValue(calculatedUnit % 1 === 0 ? String(Math.round(calculatedUnit)) : String(calculatedUnit));
                                  }}
                                  title={agreed ? `לפי המחיר המוסכם. מחיר מחושב: ${fmtCurrency.format(calculatedUnit)}` : "לחץ לעריכת מחיר ליחידה"}
                                >
                                  {rateOnly ? `${fmtCurrency.format(perItem)} למ״ר` : fmtCurrency.format(perItem)}
                                </EditableCellButton>
                              ),
                              editingCell?.itemId === it.id && editingCell?.field === "qty" ? (
                                <EditableCellInput
                                  value={editingValue}
                                  onChange={setEditingValue}
                                  inputMode="numeric"
                                  onCommit={() => {
                                    const nq = Math.max(0, parseLooseNumber(editingValue));
                                    const newSubtotal = lineUnitPrice(it) * nq;
                                    onUpdateItem(it.id, {
                                      ...it,
                                      qty: String(nq),
                                      subtotal: newSubtotal,
                                    });
                                    setEditingCell(null);
                                    setEditingValue("");
                                  }}
                                  onCancel={() => { setEditingCell(null); setEditingValue(""); }}
                                />
                              ) : (
                                <EditableCellButton
                                  onClick={() => { setEditingCell({ itemId: it.id, field: "qty" }); setEditingValue(it.qty || ""); }}
                                  title="לחץ לעריכה"
                                >
                                  {fmtNumber.format(qty)}
                                </EditableCellButton>
                              ),
                              "td-keep-together",
                              "td-keep-together",
                              "כמות:"
                            )}
                            <Td className="font-medium td-keep-together">
                              <div className="flex flex-col items-end gap-0.5">
                                <span>{rateOnly ? "—" : fmtCurrency.format(total)}</span>
                                {!rateOnly && !state.current.showTotals && (
                                  <span className="text-xs text-slate-500 whitespace-normal">
                                    סה״כ עם מע״מ: {fmtCurrency.format(totalWithVat)}
                                  </span>
                                )}
                              </div>
                            </Td>
                            <Td className="td-keep-together">
                              {deleteButton(() => onRemoveItem(it.id), "מחק פריט")}
                            </Td>
                          </tr>
                          {subAddons.map((a) => {
                            const price = parseLooseNumber(a.price);
                            const subTotal = price * qty;
                            return (
                              <tr key={`${it.id}-${a.id}`} className="border-b bg-sky-50/40">
                                <Td>{null}</Td>
                                <Td className="td-wrap-col">
                                  <span className="inline-block rounded-md border border-sky-200 bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">
                                    {SUB_ADDON_PROFILE_LABEL}
                                  </span>
                                </Td>
                                <Td className={dimsColClass}>{null}</Td>
                                {merged ? (
                                  <Td className="td-wrap-col">{a.name}</Td>
                                ) : (
                                  <>
                                    <Td className="td-wrap-col">{null}</Td>
                                    <Td className="td-details-col">{a.name}</Td>
                                  </>
                                )}
                                {pairCells(
                                  fmtCurrency.format(price),
                                  fmtNumber.format(qty),
                                  "td-keep-together",
                                  "td-keep-together",
                                  "כמות:"
                                )}
                                <Td className="font-medium td-keep-together">
                                  <div className="flex flex-col items-end gap-0.5">
                                    <span>{fmtCurrency.format(subTotal)}</span>
                                    {!state.current.showTotals && (
                                      <span className="text-xs text-slate-500 whitespace-normal">
                                        סה״כ עם מע״מ: {fmtCurrency.format(subTotal * (1 + taxDecimal))}
                                      </span>
                                    )}
                                  </div>
                                </Td>
                                <Td>
                                  <button
                                    type="button"
                                    className="px-2 py-1 rounded-lg border border-red-200 text-red-600 text-xs hover:bg-red-50"
                                    onClick={() =>
                                      onUpdateItem(
                                        it.id,
                                        withSubtotal({ ...it, addons: it.addons.filter((x) => x.id !== a.id) })
                                      )
                                    }
                                    aria-label={`הסר תוספת ${a.name}`}
                                    title="הסר תוספת"
                                  >
                                    הסר
                                  </button>
                                </Td>
                              </tr>
                            );
                          })}
                          </React.Fragment>
                        );
                      })
                    )}
                    {state.current.freeFormAdditions.map((add, addIdx) => {
                      const price = parseLooseNumber(add.price);
                      const qty = Math.max(0, parseLooseNumber(add.qty));
                      const total = price * qty;
                      const totalWithVat = total * (1 + taxDecimal);
                      const isEditing = (f: "name" | "price" | "qty") =>
                        editingFreeFormCell?.id === add.id && editingFreeFormCell?.field === f;
                      const startEdit = (field: "name" | "price" | "qty") => {
                        setEditingFreeFormCell({ id: add.id, field });
                        setEditingFreeFormValue(add[field] || "");
                      };
                      const commitFreeForm = (field: "name" | "price" | "qty") => {
                        if (!editingFreeFormCell || editingFreeFormCell.id !== add.id || editingFreeFormCell.field !== field) return;
                        onUpdateFreeFormAddition(add.id, { ...add, [field]: editingFreeFormValue });
                        setEditingFreeFormCell(null);
                      };
                      return (
                        <tr
                          key={add.id}
                          data-drag-row="freeform"
                          data-freeform-id={add.id}
                          className={`border-b bg-amber-50/40 ${dragState?.type === "freeform" && dragState?.id === add.id ? "opacity-50" : ""}`}
                        >
                          <Td>
                            <div
                              className="flex items-center gap-2 cursor-grab active:cursor-grabbing select-none"
                              title="גרור לסידור מחדש (בין התוספות)"
                              onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                setDragState({ type: "freeform", id: add.id, label: add.name || `תוספת ${addIdx + 1}` });
                                setDragPreviewPos({ x: e.clientX, y: e.clientY });
                              }}
                            >
                              <span className="text-slate-400 hover:text-slate-600">⋮⋮</span>
                              <span>{state.current.items.length + addIdx + 1}</span>
                            </div>
                          </Td>
                          <Td className="td-wrap-col">
                            <span className="inline-block rounded-md border border-amber-200 bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                              {ADDITION_PROFILE_LABEL}
                            </span>
                          </Td>
                          <Td className={dimsColClass}>{null}</Td>
                          {!merged && <Td className="td-wrap-col">{null}</Td>}
                          <Td className={merged ? "td-wrap-col" : "td-details-col"}>
                            {isEditing("name") ? (
                              <EditableCellInput
                                value={editingFreeFormValue}
                                onChange={setEditingFreeFormValue}
                                onCommit={() => commitFreeForm("name")}
                                onCancel={() => setEditingFreeFormCell(null)}
                              />
                            ) : (
                              <EditableCellButton onClick={() => startEdit("name")} title="לחץ לעריכה">
                                {add.name}
                              </EditableCellButton>
                            )}
                          </Td>
                          {pairCells(
                            isEditing("price") ? (
                              <EditableCellInput
                                value={editingFreeFormValue}
                                onChange={setEditingFreeFormValue}
                                onCommit={() => commitFreeForm("price")}
                                onCancel={() => setEditingFreeFormCell(null)}
                                inputMode="numeric"
                              />
                            ) : (
                              <EditableCellButton onClick={() => startEdit("price")} title="לחץ לעריכה">
                                {fmtCurrency.format(price)}
                              </EditableCellButton>
                            ),
                            isEditing("qty") ? (
                              <EditableCellInput
                                value={editingFreeFormValue}
                                onChange={setEditingFreeFormValue}
                                onCommit={() => commitFreeForm("qty")}
                                onCancel={() => setEditingFreeFormCell(null)}
                                inputMode="numeric"
                              />
                            ) : (
                              <EditableCellButton onClick={() => startEdit("qty")} title="לחץ לעריכה">
                                {fmtNumber.format(qty)}
                              </EditableCellButton>
                            ),
                            "td-keep-together",
                            "td-keep-together",
                            "כמות:"
                          )}
                          <Td className="font-medium td-keep-together">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>{fmtCurrency.format(total)}</span>
                              {!state.current.showTotals && (
                                <span className="text-xs text-slate-500 whitespace-normal">
                                  סה״כ עם מע״מ: {fmtCurrency.format(totalWithVat)}
                                </span>
                              )}
                            </div>
                          </Td>
                          <Td className="td-keep-together">
                            {deleteButton(() => onRemoveFreeFormAddition(add.id), "מחק תוספת")}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </section>

            </>
          )}
          {section === "terms" && (
            <section className="card p-4 w-full">
              <h2 className="text-xl font-semibold mb-3">תנאים והערות למסמך</h2>
              {/* Footer notes - moved above date */}
              <div className="grid gap-3">
                <div className="grid sm:grid-cols-3 gap-3">
                  <LabeledInput label="תוקף ההצעה" value={state.current.validityText} onChange={(v) => updateCurrent("validityText", v)} placeholder="למשל 14 יום" />
                  <LabeledInput label="תנאי תשלום" value={state.current.paymentTerms} onChange={(v) => updateCurrent("paymentTerms", v)} />
                  <LabeledInput label="התקנה" value={state.current.installationTerms} onChange={(v) => updateCurrent("installationTerms", v)} />
                </div>
                <LabeledInput
                  label="הערות למסמך (יופיעו ב-PDF)"
                  value={state.current.notes}
                  onChange={(v) => updateCurrent("notes", v)}
                  multiline
                  rows={4}
                />
              </div>
            </section>
          )}
          {section === "series" && (
            <>
            <EklienCatalogPanel
              items={state.current.items}
              defaults={state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS}
              settings={state.current.eklienCatalog}
              onChange={(next) => updateCurrent("eklienCatalog", next)}
            />
            <SeriesAppendixControls
              items={state.current.items}
              profiles={state.profiles}
              manufacturers={state.manufacturers}
              settings={normalizeSeriesAppendix(state.current.seriesAppendix ?? defaultSeriesAppendix())}
              onChangeSettings={(next) => updateCurrent("seriesAppendix", next)}
              onMapItemSeries={(itemId, seriesKeys) => {
                const item = state.current.items.find((line) => line.id === itemId);
                if (!item) return;
                const next = { ...item };
                if (seriesKeys === undefined) delete next.seriesRefs;
                else next.seriesRefs = seriesKeys;
                onUpdateItem(itemId, withSubtotal(next));
              }}
            />
            </>
          )}
        </div>

        {/* Discount / VAT panel — opens beside the document on demand; the totals live in the bottom bar */}
        {summaryPanelOpen && (
        <aside ref={summaryPanelRef} className="grid gap-3 scroll-mt-48 lg:sticky lg:top-[calc(var(--quote-toolbar-h,68px)+12px)] min-w-0">
          <AgreedPricePanel state={state} onChange={(text) => updateCurrent("agreedPriceText", text)} />
          <section className="card p-4 w-full">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-lg font-semibold">הנחה ומע״מ</h2>
              <button
                type="button"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                onClick={toggleSummaryPanel}
                title="הסתר את הלוח"
                aria-label="הסתר את לוח ההנחה והמע״מ"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
            {/* Totals row + toggle — compact layout; money stays LTR so ₪ fits inside each card */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3">
                <div className="flex flex-col items-stretch gap-3">
                  {agreed && <p className="text-xs text-slate-500">כל עוד יש מחיר מוסכם, ההנחה אינה מחושבת.</p>}
                  <div className={`flex flex-wrap items-center gap-2 ${agreed ? "hidden" : ""}`}>
                    <label className="text-sm" htmlFor="discount-mode">הנחה:</label>
                    <select
                      id="discount-mode"
                      className="rounded-md bg-white border border-slate-300 px-2 py-1.5 text-sm"
                      value={state.current.discountMode}
                      onChange={(e) => {
                        const mode = e.target.value as DiscountMode;
                        // Switching mode keeps the discount already given.
                        if (priced.discount > 0 && mode !== "percent") {
                          updateCurrent("discountFinalText", String(mode === "final_gross" ? priced.grand : priced.net));
                        }
                        updateCurrent("discountMode", mode);
                      }}
                    >
                      <option value="percent">באחוזים (%)</option>
                      <option value="final_net">מחיר סופי לפני מע״מ</option>
                      <option value="final_gross">מחיר סופי כולל מע״מ</option>
                    </select>
                    {state.current.discountMode === "percent" ? (
                      <>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label="אחוז הנחה לפני מע״מ"
                          className="w-20 rounded-md bg-white border border-slate-300 px-2 py-1.5"
                          value={state.current.discountPercentText}
                          onChange={(e) => updateCurrent("discountPercentText", e.target.value)}
                        />
                        <span className="text-sm">% לפני מע״מ</span>
                      </>
                    ) : (
                      <>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={state.current.discountMode === "final_gross" ? "מחיר סופי כולל מע״מ" : "מחיר סופי לפני מע״מ"}
                          className="w-28 rounded-md bg-white border border-slate-300 px-2 py-1.5"
                          value={state.current.discountFinalText}
                          onChange={(e) => updateCurrent("discountFinalText", e.target.value)}
                        />
                        <span className="text-sm">₪</span>
                        {priced.discount > 0 ? (
                          <span className="text-xs text-slate-600" dir="rtl">
                            הנחה {fmtCurrency.format(priced.discount)} ({fmtNumber.format(priced.discountRate * 100)}%)
                          </span>
                        ) : (
                          parseMoneyInput(state.current.discountFinalText) > 0 && (
                            <span className="text-xs text-amber-700">המחיר שהוזן אינו נמוך מהמחיר ללא הנחה — לא תחושב הנחה</span>
                          )
                        )}
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-sm">מע״מ (% או עשרוני):</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="w-28 rounded-md bg-white border border-slate-300 px-2 py-1.5"
                      value={state.current.taxPercentText}
                      onChange={(e) => updateCurrent("taxPercentText", e.target.value)}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4"
                      checked={state.current.showTotals}
                      onChange={(e) => updateCurrent("showTotals", e.target.checked)}
                    />
                    <span>חשב והצג סיכום כללי (מחיר, מע״מ, סה״כ)</span>
                  </label>
                </div>
              </div>
            </div>
          </section>
        </aside>
        )}
      </div>

      {/* Totals bar — always visible at the bottom of the window */}
      <div className="quote-totals-bar sticky z-20 -mx-1 px-3 sm:px-4 py-2 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-[0_-2px_10px_rgba(15,23,42,0.08)] flex flex-wrap sm:flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-2 text-sm">
        <div className="flex items-center gap-2" role="group" aria-label="הוספה להצעה">
          {/* On phones the + button of the bottom bar adds a product. */}
          <span className="hidden lg:inline-flex">
          <button
            type="button"
            className="btn bg-sky-500 border-sky-500 text-white hover:bg-sky-600"
            onClick={() => {
              setAddItemModalEditingId(null);
              setShowAddItemModal(true);
            }}
            title="הוספת חלון / דלת / פריט להצעה"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden />
            פריט
          </button>
          </span>
          <button
            type="button"
            className="btn bg-amber-500 border-amber-500 text-white hover:bg-amber-600"
            onClick={() => setShowFreeFormInput(true)}
            title="הוספת תוספת חופשית (שורה עם מחיר וכמות)"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden />
            תוספת
          </button>
        </div>
        <span className="hidden sm:block w-px self-stretch bg-slate-200" aria-hidden />
        <button
          type="button"
          className={`btn ${summaryPanelOpen ? "btn-primary" : "btn-secondary"}`}
          onClick={toggleSummaryPanel}
          aria-expanded={summaryPanelOpen}
          title={summaryPanelOpen ? "הסתרת הלוח" : "מחיר מוסכם, הנחה ומע״מ"}
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden />
          <span className="hidden xl:inline">מחיר מוסכם, הנחה ומע״מ</span>
          <span className="xl:hidden">מחיר</span>
        </button>
        {state.current.showTotals ? (
          <>
            <BarAmount label="מחיר" amount={totalSubTotal} className="hidden xl:flex" />
            {priced.discount > 0 && <BarAmount label="הנחה" amount={priced.discount} />}
            <BarAmount label="מע״מ" amount={taxValue} className="hidden xl:flex" />
            <div className="ms-auto flex items-center gap-3 rounded-lg px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold text-base">
              <span>{agreed ? "סה״כ מוסכם" : "סה״כ לתשלום"}</span>
              <span className="tabular-nums whitespace-nowrap" dir="ltr">{formatMoneyDisplay(grandTotal)}</span>
            </div>
          </>
        ) : (
          <span className="text-slate-500">הסיכום הכללי כבוי — אפשר להפעיל אותו בלוח ״מחיר מוסכם, הנחה ומע״מ״</span>
        )}
      </div>

      {showGlassChange && onChangeGlass && (
        <GlassChangeDialog
          state={state}
          newId={uuid}
          onClose={() => setShowGlassChange(false)}
          onApply={(items, ids) => {
            onChangeGlass(items, ids);
            setShowGlassChange(false);
          }}
        />
      )}

      {/* Remap profiles for the whole quotation */}
      {showRemapProfilesModal && onRemapQuoteProfiles && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={closeRemapProfilesModal}
        >
          <div
            ref={(el) => el && setRemapModalContentEl(el)}
            className="bg-white rounded-lg shadow-xl max-w-lg w-full p-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold mb-1">החלפת פרופיל בהצעה</h3>
            <p className="text-sm text-slate-600 mb-4">
              בחרו פרופיל חדש לפריטים בהצעה — המחיר למ״ר והסיכום יתעדכנו מיד. תוספות חופשיות לא משתנות.
            </p>

            {quoteProfileSources.length === 0 ? (
              <p className="text-sm text-slate-500 mb-4">אין פריטים עם פרופיל בהצעה.</p>
            ) : (
              <div className="space-y-4">
                {quoteProfileSources.length > 1 && (
                  <label className="grid gap-1.5 w-full">
                    <span className="text-sm text-slate-700">החלף את כל הפרופילים ל־</span>
                    <Select
                      value={remapApplyAllId || "__keep__"}
                      onValueChange={(id) => {
                        if (id === "__keep__") {
                          setRemapApplyAllId("");
                          return;
                        }
                        setRemapApplyAllId(id);
                        setRemapDraft((d) => {
                          const next = { ...d };
                          for (const src of quoteProfileSources) next[src.key] = id;
                          return next;
                        });
                      }}
                    >
                      <SelectTrigger className="w-full rounded-md bg-white border border-slate-300 px-3 py-2 text-sm">
                        <SelectValue placeholder="— בחירה מהירה —" />
                      </SelectTrigger>
                      <SelectContent portalContainer={remapModalContentEl}>
                        <SelectItem value="__keep__">— בחירה מהירה —</SelectItem>
                        <ProfileOptions
                          profiles={state.profiles}
                          manufacturers={state.manufacturers}
                          label={(p) => `${p.name} (${fmtCurrency.format(p.unitPrice)} / מ״ר)`}
                        />
                      </SelectContent>
                    </Select>
                  </label>
                )}

                <div className="space-y-3">
                  {quoteProfileSources.map((src) => {
                    const targetId = remapDraft[src.key] || "";
                    const target = state.profiles.find((p) => p.id === targetId);
                    return (
                      <div
                        key={src.key}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2"
                      >
                        <div className="flex items-baseline justify-between gap-2 flex-wrap">
                          <div className="font-medium text-slate-900">{src.profileName}</div>
                          <div className="text-xs text-slate-500">
                            {src.count} פריטים · {fmtCurrency.format(parseLooseNumber(src.currentUnitPrice))} / מ״ר
                          </div>
                        </div>
                        <label className="grid gap-1.5 w-full">
                          <span className="text-sm text-slate-700">החלף ל־</span>
                          <Select
                            value={targetId || "__keep__"}
                            onValueChange={(id) => {
                              setRemapApplyAllId("");
                              setRemapDraft((d) => ({
                                ...d,
                                [src.key]: id === "__keep__" ? "" : id,
                              }));
                            }}
                          >
                            <SelectTrigger className="w-full rounded-md bg-white border border-slate-300 px-3 py-2 text-sm">
                              <SelectValue placeholder="— ללא שינוי —" />
                            </SelectTrigger>
                            <SelectContent portalContainer={remapModalContentEl}>
                              <SelectItem value="__keep__">— ללא שינוי —</SelectItem>
                              <ProfileOptions
                                profiles={state.profiles}
                                manufacturers={state.manufacturers}
                                label={(p) => `${p.name} (${fmtCurrency.format(p.unitPrice)} / מ״ר)`}
                              />
                            </SelectContent>
                          </Select>
                        </label>
                        {target && (
                          <div className="text-xs text-sky-800">
                            מחיר חדש: {fmtCurrency.format(target.unitPrice)} / מ״ר
                            {parseLooseNumber(src.currentUnitPrice) !== target.unitPrice && (
                              <span>
                                {" "}
                                (
                                {target.unitPrice > parseLooseNumber(src.currentUnitPrice) ? "+" : ""}
                                {fmtCurrency.format(
                                  target.unitPrice - parseLooseNumber(src.currentUnitPrice)
                                )}{" "}
                                למ״ר)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <p className="text-xs text-slate-500">
                  מחיר ידני ליחידה (אם הוגדר) יוסר כדי שהמחיר החדש למ״ר ייכנס לחישוב.
                </p>

                <label
                  className={`flex items-start gap-2 rounded-lg border p-3 ${
                    canRemapAsCopy ? "border-sky-200 bg-sky-50 cursor-pointer" : "border-slate-200 bg-slate-50 opacity-70"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4"
                    checked={remapAsCopy && canRemapAsCopy}
                    disabled={!canRemapAsCopy}
                    onChange={(e) => setRemapAsCopy(e.target.checked)}
                  />
                  <span className="text-sm text-slate-800">
                    שכפל את ההצעה — שמור את ההצעה הנוכחית כמו שהיא וצור הצעה חדשה לאותו לקוח עם הפרופילים החדשים
                    <span className="block text-xs text-slate-500 mt-0.5">
                      {canRemapAsCopy
                        ? "שתי ההצעות יופיעו בלשונית לקוחות, כך שאפשר להשוות ביניהן."
                        : "יש להזין שם לקוח כדי לשכפל את ההצעה."}
                    </span>
                  </span>
                </label>
              </div>
            )}

            <div className="flex gap-2 mt-4 justify-end">
              <button
                type="button"
                className="px-4 py-2 rounded-lg bg-white border hover:bg-slate-50"
                onClick={closeRemapProfilesModal}
              >
                ביטול
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg bg-sky-500 text-white hover:opacity-95 disabled:opacity-50"
                onClick={commitRemapProfiles}
                disabled={
                  quoteProfileSources.length === 0 ||
                  !Object.values(remapDraft).some((id) => Boolean(id))
                }
              >
                {remapAsCopy && canRemapAsCopy ? "צור הצעה חדשה עם הפרופילים" : "החלף ועדכן מחירים"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add profile standalone modal (only when add-item modal is not open) */}
      {showAddProfileModal &&
        !showAddItemModal &&
        (profileModalEditId ? onUpdateProfileQuick : onAddProfileQuick) && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={closeProfileModal}
        >
          <div
            className="bg-white rounded-lg shadow-xl max-w-sm w-full p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold mb-3">
              {profileModalEditId ? "עריכת פרופיל" : "הוספת פרופיל"}
            </h3>
            <div className="space-y-3">
              <LabeledInput
                label="שם הפרופיל"
                placeholder="למשל 4300 זכוכית ורשת"
                value={addProfileDraft.name}
                onChange={(v) => setAddProfileDraft((d) => ({ ...d, name: v }))}
              />
              <LabeledInput
                label="מחיר למ״ר (ברירת מחדל)"
                value={addProfileDraft.unitPrice}
                onChange={(v) => setAddProfileDraft((d) => ({ ...d, unitPrice: v }))}
                inputMode="numeric"
              />
              <label className="grid gap-1.5">
                <span className="text-sm text-slate-700">חברה (מערכת אלומיניום)</span>
                <CompanySelect
                  value={addProfileDraft.manufacturerId}
                  manufacturers={state.manufacturers}
                  onChange={(id) => setAddProfileDraft((d) => ({ ...d, manufacturerId: id }))}
                />
              </label>
            </div>
            <div className="flex gap-2 mt-4 justify-end">
              <button
                type="button"
                className="px-4 py-2 rounded-lg bg-white border hover:bg-slate-50"
                onClick={closeProfileModal}
              >
                ביטול
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg bg-sky-500 text-white hover:opacity-95"
                onClick={commitProfileModal}
              >
                {profileModalEditId ? "שמור" : "הוסף ובחר"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Item modal — מחשבון פריט popup (add-profile step shown inside when chosen) */}
      {showAddItemModal && (
        <div
          className="fixed inset-0 bg-slate-900/50 flex items-stretch sm:items-center justify-center z-50 sm:p-4"
          onClick={closeAddItemModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="center-panel bg-white shadow-2xl w-full max-w-3xl h-full sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl overflow-y-auto overflow-x-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b flex items-center justify-between sticky top-0 z-10 bg-white">
              <h2 className="text-xl font-semibold">
                {showAddProfileModal
                  ? profileModalEditId
                    ? "עריכת פרופיל — המשך הוספת פריט להצעה"
                    : "הוספת פרופיל — המשך הוספת פריט להצעה"
                  : addItemModalEditingId
                  ? "מחשבון פריט — עריכת פריט להצעה"
                  : "מחשבון פריט — הוספת פריט להצעה"}
              </h2>
              <div className="flex items-center gap-2">
                {!showAddProfileModal && (
                  <button
                    type="button"
                    className="px-3 py-1.5 rounded-xl bg-sky-100 border border-sky-300 text-sky-800 hover:bg-sky-200 text-sm inline-flex items-center gap-1.5"
                    onClick={openProfilesSettings}
                    title="ניהול פרופילים, תוספות וחברות בקטלוג"
                  >
                    <Settings className="w-4 h-4 shrink-0" aria-hidden />
                    קטלוג
                  </button>
                )}
                <button
                  type="button"
                  className="text-slate-500 hover:text-slate-700 p-1"
                  onClick={() => {
                    if (showAddProfileModal) closeProfileModal();
                    else closeAddItemModal();
                  }}
                  aria-label="סגירה"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="p-4 space-y-4">
              {showAddProfileModal && (onAddProfileQuick || onUpdateProfileQuick) ? (
                <>
                  <p className="text-sm text-slate-600">
                    {profileModalEditId
                      ? "עריכת הפרופיל הנבחר — השינויים יחולו על כל השורות שמשתמשות בפרופיל זה."
                      : "הוספת פרופיל חדש — לאחר ההוספה תוכל לבחור אותו בפרופיל ולהמשיך למלא את הפריט."}
                  </p>
                  <div className="space-y-3">
                    <LabeledInput
                      label="שם הפרופיל"
                      placeholder="למשל 4300 זכוכית ורשת"
                      value={addProfileDraft.name}
                      onChange={(v) => setAddProfileDraft((d) => ({ ...d, name: v }))}
                    />
                    <LabeledInput
                      label="מחיר למ״ר (ברירת מחדל)"
                      value={addProfileDraft.unitPrice}
                      onChange={(v) => setAddProfileDraft((d) => ({ ...d, unitPrice: v }))}
                      inputMode="numeric"
                    />
                    <label className="grid gap-1.5">
                      <span className="text-sm text-slate-700">חברה (מערכת אלומיניום)</span>
                      <CompanySelect
                        value={addProfileDraft.manufacturerId}
                        manufacturers={state.manufacturers}
                        onChange={(id) => setAddProfileDraft((d) => ({ ...d, manufacturerId: id }))}
                      />
                    </label>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg bg-white border hover:bg-slate-50"
                      onClick={closeProfileModal}
                    >
                      חזרה למחשבון
                    </button>
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg bg-sky-500 text-white hover:opacity-95"
                      onClick={commitProfileModal}
                    >
                      {profileModalEditId ? "שמור" : "הוסף ובחר"}
                    </button>
                  </div>
                </>
              ) : (
                <>
              <ItemStep n={1} title="מידות">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <LabeledInput
                    label={dimensionUnit === "mm" ? "רוחב (מ״מ)" : "רוחב (ס״מ)"}
                    value={
                      dimensionUnit === "mm"
                        ? String(Math.round(cmToDisplay(parseLooseNumber(itemEditor.widthCm), "mm")))
                        : itemEditor.widthCm
                    }
                    onChange={(v) =>
                      setItemEditor(withSyncedConfiguration({
                        ...itemEditor,
                        widthCm: String(displayToCm(parseLooseNumber(v), dimensionUnit)),
                      }))
                    }
                    inputMode="numeric"
                  />
                  <LabeledInput
                    label={dimensionUnit === "mm" ? "גובה (מ״מ)" : "גובה (ס״מ)"}
                    value={
                      dimensionUnit === "mm"
                        ? String(Math.round(cmToDisplay(parseLooseNumber(itemEditor.heightCm), "mm")))
                        : itemEditor.heightCm
                    }
                    onChange={(v) =>
                      setItemEditor(withEklienShape(editorAfterHeight(withSyncedConfiguration({
                        ...itemEditor,
                        heightCm: String(displayToCm(parseLooseNumber(v), dimensionUnit)),
                      }))))
                    }
                    inputMode="numeric"
                  />
                  <LabeledQuantityInput
                    label="כמות"
                    value={itemEditor.qty}
                    onChange={(v) => setItemEditor({ ...itemEditor, qty: v })}
                  />
                  <LabeledInput
                    label="מיקום"
                    placeholder="סלון, חדר שינה…"
                    value={itemEditor.location || ""}
                    onChange={(v) => setItemEditor({ ...itemEditor, location: v })}
                  />
                </div>
              </ItemStep>
              <ItemStep n={2} title="מוצר">
                <ProductWizard
                  profiles={state.profiles}
                  manufacturers={state.manufacturers}
                  profileId={activeProfileId ?? eklienCatalogProfileId(itemEditor)}
                  configuration={itemEditor.configuration}
                  onPick={(id, shape) => pickProfile(id, shape?.type, shape)}
                  onManufacturerChange={clearForManufacturer}
                  eklienDefaults={state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS}
                  searchView={
                <ProfilePicker
                  profiles={state.profiles}
                  manufacturers={state.manufacturers}
                  value={activeProfileId ?? eklienCatalogProfileId(itemEditor)}
                  recentIds={quoteProfileIds}
                  onChange={(id) => pickProfile(id)}
                  onChooseWithShape={(id, type) => pickProfile(id, type)}
                  currentShape={itemEditor.configuration?.openingType}
                  onAdd={
                    onAddProfileQuick
                      ? () => {
                          setShowAddProfileModal(true);
                          setProfileModalEditId(null);
                          setAddProfileDraft({ name: "", unitPrice: "" });
                        }
                      : undefined
                  }
                  onEdit={
                    onUpdateProfileQuick
                      ? (pid) => {
                          const p = state.profiles.find((x) => x.id === pid);
                          if (!p) return;
                          setProfileModalEditId(pid);
                          setAddProfileDraft({ name: p.name, unitPrice: String(p.unitPrice), manufacturerId: p.manufacturerId });
                          setShowAddProfileModal(true);
                        }
                      : undefined
                  }
                />
                  }
                />
              </ItemStep>
              <ItemStep n={3} title="צורת החלון" aside={<span className="hidden sm:inline">מופיע ב״מוצרים בהצעה״ וב-PDF</span>}>
                <ItemShapePicker
                  configuration={itemEditor.configuration ? drawnConfiguration(withSyncedConfiguration(itemEditor)) : undefined}
                  suggestion={shapeSuggestion}
                  auto={shapeAuto}
                  hasProfile={Boolean(activeProfile)}
                  onChooseType={chooseEditorOpeningType}
                  onChange={(cfg) => {
                    setShapeAuto(false);
                    setItemEditor(withEklienShape(afterGlassEdit(itemEditor.configuration, { ...itemEditor, configuration: cfg })));
                  }}
                  onOpenDetailed={() => setCalcDrawingOpen(true)}
                />
              </ItemStep>
              <ItemStep n={4} title="מחיר">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <LabeledInput
                  label="מחיר למ״ר"
                  value={itemEditor.unitPrice}
                  onChange={(v) => setItemEditor({ ...itemEditor, unitPrice: v })}
                  inputMode="numeric"
                />
              <LabeledInput
                label="מחיר ליח׳ ידני (אופציונלי)"
                placeholder="השאר ריק לחישוב מנוסחה"
                value={itemEditor.manualUnitPrice ?? ""}
                onChange={(v) => setItemEditor({ ...itemEditor, manualUnitPrice: v })}
                inputMode="numeric"
              />
              </div>
              {(itemEditor.eklien || activeProfile?.manufacturerId === EKLEIN_ID) && (
              <EklienPricingPanel
                showSeries={!eklienCatalogProfileId(itemEditor)}
                line={itemEditor}
                onChange={(next) => {
                  if (next.eklien && activeProfileId) setActiveProfileId(undefined);
                  setItemEditor(next);
                }}
                defaults={state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS}
                onOpenSettings={openProfilesSettings}
              />
              )}
              <LabeledInput
                label="פרטים"
                value={itemEditor.details || ""}
                onChange={(v) => setItemEditor({ ...itemEditor, details: v })}
              />
              </ItemStep>
              <ItemStep n={5} title="תוספות" aside="מחוץ לשרטוט · מחיר ליחידה">
              <div>
                {(makerHasBlinds(activeProfile?.manufacturerId) || lineBlinds(itemEditor.addons)) && (
                  <BlindsPicker line={itemEditor} rates={state.shutterMotors.blinds} onChange={setItemEditor} newId={uuid} />
                )}
                {itemEditor.eklien || activeProfile?.manufacturerId === EKLEIN_ID ? (
                  <p className="text-xs text-slate-500 mb-2" data-testid="eklien-addons-note">
                    המנגנונים, הרשתות, הצילונים והמנועים של EKLIEN נבחרים בחלון EKLIEN למעלה. תוספות קליל ואלומיל אינן חלות על מוצר זה.
                  </p>
                ) : (
                <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2" data-testid="item-addons">
                  {state.addons.map((a) => {
                    const stored =
                      itemEditor.addons.find((ia) => ia.id === a.id) ||
                      itemEditor.addons.find((ia) => ia.name === a.name);
                    const motor = sizedMotor(a.name, editorWidthCm, editorHeightCm, state.shutterMotors);
                    const itemAddon =
                      stored ?? { ...a, checked: false, ...(motor ? { ...(motor.sale != null ? { price: String(motor.sale) } : {}), sizedNote: motor.label } : {}) };
                    const writeAddon = (patch: Partial<typeof a>) => {
                      const current =
                        itemEditor.addons.find((ia) => ia.id === a.id) ||
                        itemEditor.addons.find((ia) => ia.name === a.name);
                      const nextAddon = { ...(current ?? a), ...patch, id: a.id, name: a.name };
                      const next = [
                        ...itemEditor.addons.filter((ia) => ia.id !== a.id && ia.name !== a.name),
                        nextAddon,
                      ];
                      setItemEditor({ ...itemEditor, addons: next });
                    };
                    return (
                      <div key={a.id} className={`grid gap-0.5 rounded-lg border px-2 py-1.5 ${itemAddon.checked ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white"}`}>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              className="w-5 h-5 cursor-pointer"
                              checked={itemAddon.checked}
                              onChange={(e) =>
                                writeAddon({
                                  checked: e.target.checked,
                                  price: itemAddon.price,
                                  ...(itemAddon.sizedNote ? { sizedNote: itemAddon.sizedNote } : {}),
                                  // Ticked or unticked by hand: the automatic rule leaves it as chosen.
                                  autoRule: undefined,
                                  manualOff: !e.target.checked && isDreikipAddon(a.name) ? true : undefined,
                                })
                              }
                            />
                            <span className="text-sm">{a.name}</span>
                          </label>
                          <input
                            className="w-20 rounded-md bg-slate-50 border border-slate-200 px-2 py-1 text-sm"
                            type="text"
                            inputMode="numeric"
                            placeholder="₪"
                            value={itemAddon.price}
                            onChange={(e) => writeAddon({ price: e.target.value, checked: itemAddon.checked, ...(motor ? { priceManual: true } : {}) })}
                          />
                        </div>
                        {motor && (
                          <div
                            className={`text-[11px] ${motor.overLimit ? "text-amber-700 font-medium" : "text-slate-500"} flex items-center gap-1`}
                            title={`המנוע נבחר לפי משקל התריס: רוחב (מ׳) × גובה (מ׳) × ${state.shutterMotors.kgPerM2} ק״ג/מ״ר — מחירון ${state.shutterMotors.supplier} בהגדרות הזמנת מנועים`}
                          >
                            {motor.overLimit ? (
                              <>⚠ {motor.label}</>
                            ) : itemAddon.priceManual ? (
                              <>
                                מחיר ידני · מומלץ {motor.cap.maxKg} ק״ג ₪{motor.sale}
                                <button
                                  type="button"
                                  className="text-sky-700 hover:underline"
                                  onClick={() => writeAddon({ price: String(motor.sale), priceManual: false, sizedNote: motor.label, checked: itemAddon.checked })}
                                >
                                  לפי גודל
                                </button>
                              </>
                            ) : (
                              <>לפי גודל: {motor.label}</>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                </>
                )}
                <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50/60 p-3 space-y-2">
                  <div className="text-sm font-medium text-slate-800">תוספת לפריט זה</div>
                  <p className="text-xs text-slate-600">
                    לא נשמרת בהגדרות. תופיע בהצעה כשורה מתחת לפריט, באותה כמות כמו הפריט.
                  </p>
                  {itemEditor.addons
                    .filter((a) => a.custom)
                    .map((a) => (
                      <div key={a.id} className="flex items-center gap-2">
                        <span className="text-sky-700 text-sm shrink-0" aria-hidden>↳</span>
                        <input
                          className="flex-1 min-w-0 rounded-md bg-white border border-slate-300 px-2 py-1 text-sm"
                          type="text"
                          aria-label="שם התוספת"
                          value={a.name}
                          onChange={(e) => updateCustomAddonInEditor(a.id, { name: e.target.value })}
                        />
                        <input
                          className="w-24 rounded-md bg-white border border-slate-300 px-2 py-1 text-sm"
                          type="text"
                          inputMode="numeric"
                          placeholder="₪ ליח׳"
                          aria-label="מחיר ליחידה"
                          value={a.price}
                          onChange={(e) => updateCustomAddonInEditor(a.id, { price: e.target.value })}
                        />
                        <button
                          type="button"
                          className="shrink-0 px-2 py-1 rounded-md border border-red-200 text-red-600 text-xs hover:bg-red-50"
                          onClick={() => removeCustomAddonFromEditor(a.id)}
                          aria-label={`הסר תוספת ${a.name}`}
                        >
                          הסר
                        </button>
                      </div>
                    ))}
                  <div className="flex items-center gap-2">
                    <input
                      className="flex-1 min-w-0 rounded-md bg-white border border-slate-300 px-2 py-1 text-sm"
                      type="text"
                      placeholder="שם התוספת, למשל רשת נגד יתושים"
                      aria-label="שם תוספת חדשה"
                      value={customAddonDraft.name}
                      onChange={(e) => setCustomAddonDraft((d) => ({ ...d, name: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomAddonToEditor();
                        }
                      }}
                    />
                    <input
                      className="w-24 rounded-md bg-white border border-slate-300 px-2 py-1 text-sm"
                      type="text"
                      inputMode="numeric"
                      placeholder="₪ ליח׳"
                      aria-label="מחיר תוספת חדשה ליחידה"
                      value={customAddonDraft.price}
                      onChange={(e) => setCustomAddonDraft((d) => ({ ...d, price: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomAddonToEditor();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="shrink-0 px-3 py-1 rounded-md bg-sky-500 text-white text-sm hover:opacity-95 disabled:opacity-50"
                      disabled={!customAddonDraft.name.trim()}
                      onClick={addCustomAddonToEditor}
                    >
                      הוסף תוספת
                    </button>
                  </div>
                </div>
              </div>
              </ItemStep>
              <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-2 border-t border-slate-200 bg-white/95 backdrop-blur px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm text-slate-500">סה״כ לפריט</span>
                    <span className="text-xl font-bold text-emerald-700 tabular-nums whitespace-nowrap" dir="ltr">{formatMoneyDisplay(liveLineSubtotal)}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3">
                    <span>{fmtNumber.format(liveArea)} מ״ר</span>
                    <span>
                      <span dir="ltr">{formatMoneyDisplay(livePerItemPrice)}</span> ליח׳ × {fmtNumber.format(liveQty)}
                    </span>
                    {liveAddonsSumPerItem > 0 && (
                      <span>
                        כולל תוספות <span dir="ltr">{formatMoneyDisplay(liveAddonsSumPerItem)}</span> ליח׳
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg bg-white border hover:bg-slate-50"
                  onClick={closeAddItemModal}
                >
                  ביטול
                </button>
                <button
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-lg bg-sky-600 text-white font-medium hover:opacity-95"
                  onClick={() => {
                    const pendingName = customAddonDraft.name.trim();
                    const draft: LineItem = pendingName
                      ? {
                          ...itemEditor,
                          addons: [
                            ...itemEditor.addons,
                            { id: uuid(), name: pendingName, price: customAddonDraft.price.trim() || "0", checked: true, custom: true },
                          ],
                        }
                      : itemEditor;
                    if (addItemModalEditingId) {
                      onUpdateItem(addItemModalEditingId, buildLineItemFromItemEditor(draft, addItemModalEditingId));
                    } else {
                      onAddItem(draft);
                    }
                    closeAddItemModal();
                  }}
                >
                  {addItemModalEditingId ? "שמור שינויים" : "הוסף להצעה"}
                </button>
                </div>
              </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add free-form addition popup — the row joins the items table with "תוספת" as its profile */}
      {showFreeFormInput && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={closeFreeFormModal}
        >
          <div
            className="bg-white rounded-xl shadow-xl max-w-lg w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b flex items-center justify-between">
              <h2 className="text-xl font-semibold">הוספת תוספת להצעה</h2>
              <button
                type="button"
                className="text-slate-500 hover:text-slate-700 p-1"
                onClick={closeFreeFormModal}
                aria-label="סגירה"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <LabeledInput
                  label="שם התוספת"
                  value={newFreeFormDraft.name}
                  onChange={(v) => setNewFreeFormDraft({ ...newFreeFormDraft, name: v })}
                />
                <LabeledInput
                  label="מחיר ליח׳"
                  value={newFreeFormDraft.price}
                  onChange={(v) => setNewFreeFormDraft({ ...newFreeFormDraft, price: v })}
                  inputMode="numeric"
                />
                <LabeledQuantityInput
                  label="כמות"
                  value={newFreeFormDraft.qty}
                  onChange={(v) => setNewFreeFormDraft({ ...newFreeFormDraft, qty: v })}
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t">
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg bg-sky-500 text-white hover:opacity-95 disabled:opacity-50"
                  disabled={!newFreeFormDraft.name.trim() || !newFreeFormDraft.price.trim() || !newFreeFormDraft.qty.trim()}
                  onClick={() => {
                    updateCurrent("freeFormAdditions", [
                      ...state.current.freeFormAdditions,
                      {
                        id: uuid(),
                        name: newFreeFormDraft.name.trim(),
                        price: newFreeFormDraft.price.trim(),
                        qty: newFreeFormDraft.qty.trim(),
                      },
                    ]);
                    closeFreeFormModal();
                  }}
                >
                  הוסף להצעה
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg bg-white border hover:bg-slate-50"
                  onClick={closeFreeFormModal}
                >
                  ביטול
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {windowImportPreview && (
        <WindowImportPreview
          drafts={windowImportPreview.result.drafts}
          message={windowImportPreview.result.message}
          profiles={state.profiles}
          addons={state.addons}
          onCancel={() => setWindowImportPreview(null)}
          onConfirm={(lines) => {
            if (windowImportPreview.mode === "replace") updateCurrent("items", lines);
            else if (onAddConfiguredLines) onAddConfiguredLines(lines);
            else updateCurrent("items", [...state.current.items, ...lines]);
            setWindowImportNote({
              text: lines.length === 1 ? "חלון אחד נוסף להצעה." : `${lines.length} חלונות נוספו להצעה.`,
              tone: "ok",
            });
            setWindowImportPreview(null);
          }}
        />
      )}
      {windowImportReview && (
        <RfqImportDialog
          lang="he"
          forQuote
          defaultUnit={windowImportReview.unit}
          initialFile={windowImportReview.file}
          existingItems={state.current.items.flatMap((item) => (item.configuration ? [item.configuration] : []))}
          confirm={async (message) => window.confirm(message)}
          onCancel={() => setWindowImportReview(null)}
          onCommit={(items, mode) => {
            const drafts = items.map((item) => {
              const built = quoteLineFromWindow(item, state.addons, state.profiles);
              return { line: built.line, unmatchedAddons: built.unmatchedAddons };
            });
            setWindowImportReview(null);
            setWindowImportPreview({
              mode,
              result: {
                lines: drafts.map((draft) => draft.line),
                drafts,
                skipped: [],
                unit: windowImportReview.unit,
                needsReview: false,
                message: drafts.length === 1 ? "חלון אחד מוכן לתצוגה המקדימה." : `${drafts.length} חלונות מוכנים לתצוגה המקדימה.`,
              },
            });
          }}
        />
      )}
      {showAddItemModal && calcDrawingOpen && itemEditor.configuration && (
        <div className="fixed inset-0 z-[60] bg-white overflow-auto p-4" dir="rtl">
          <RfqItemEditor
            initial={withSyncedConfiguration(itemEditor).configuration!}
            isNew={false}
            lang="he"
            otherReferences={otherWindowReferences()}
            profile={undefined}
            askedKeys={[]}
            confirm={async (message) => window.confirm(message)}
            saveLabel="חזרה למחשבון"
            variant="quote"
            onCancel={() => setCalcDrawingOpen(false)}
            onSave={(configuration) => {
              setItemEditor({
                ...itemEditor,
                configuration: cloneConfiguration(configuration),
                widthCm: configuration.widthCm != null ? String(configuration.widthCm) : itemEditor.widthCm,
                heightCm: configuration.heightCm != null ? String(configuration.heightCm) : itemEditor.heightCm,
                qty: String(configuration.quantity || itemEditor.qty),
                location: configuration.location,
                customerDescription: configuration.customDescription || itemEditor.customerDescription,
                configurationNeedsReview: configuration.openingType === "custom" && Boolean(configuration.referenceImage),
              });
              setCalcDrawingOpen(false);
            }}
          />
        </div>
      )}
      {drawingEditId && state.current.items.some((item) => item.id === drawingEditId && item.configuration) && (
        <div className="fixed inset-0 z-50 bg-white overflow-auto p-4" dir="rtl">
          <RfqItemEditor
            initial={state.current.items.find((item) => item.id === drawingEditId)!.configuration!}
            isNew={false}
            lang="he"
            otherReferences={state.current.items.flatMap((item) => item.configuration && item.id !== drawingEditId ? [item.configuration.reference] : [])}
            profile={undefined}
            askedKeys={[]}
            confirm={async (message) => window.confirm(message)}
            saveLabel="שמור בהצעה"
            variant="quote"
            onCancel={() => setDrawingEditId(null)}
            onSave={(configuration) => {
              const current = state.current.items.find((item) => item.id === drawingEditId);
              if (current) {
                onUpdateItem(current.id, withSubtotal(afterGlassEdit(current.configuration, {
                  ...current,
                  configuration: cloneConfiguration(configuration),
                  widthCm: configuration.widthCm != null ? String(configuration.widthCm) : current.widthCm,
                  heightCm: configuration.heightCm != null ? String(configuration.heightCm) : current.heightCm,
                  qty: String(configuration.quantity || current.qty),
                  location: configuration.location,
                  customerDescription: configuration.customDescription || current.customerDescription,
                  profileName: current.profileName || configuration.frameFinish,
                  configurationNeedsReview: configuration.openingType === "custom" && Boolean(configuration.referenceImage),
                })));
              }
              setDrawingEditId(null);
            }}
          />
        </div>
      )}

      {/* Edit Item Modal */}
      {editingItemId && editDraft && (
        <div
          className="fixed inset-0 bg-slate-900/50 flex items-stretch sm:items-center justify-center z-50 sm:p-4"
          onClick={() => {
            setEditingItemId(null);
            setEditDraft(null);
            setEditActiveProfileId(undefined);
            closeProfileModal();
          }}
        >
          <div
            ref={(el) => el && setEditItemModalContentEl(el)}
            role="dialog"
            aria-modal="true"
            className="center-panel bg-white shadow-2xl w-full max-w-3xl h-full sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl overflow-y-auto overflow-x-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b flex items-center justify-between sticky top-0 z-10 bg-white">
              <h3 className="text-lg font-semibold">
                {showAddProfileModal
                  ? profileModalEditId
                    ? "עריכת פרופיל — עריכת פריט"
                    : "הוספת פרופיל — עריכת פריט"
                  : "עריכת פריט"}
              </h3>
              <button
                className="text-slate-500 hover:text-slate-700"
                onClick={() => {
                  if (showAddProfileModal) closeProfileModal();
                  else {
                    setEditingItemId(null);
                    setEditDraft(null);
                    setEditActiveProfileId(undefined);
                  }
                }}
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-4">
              {showAddProfileModal && (onAddProfileQuick || onUpdateProfileQuick) ? (
                <>
                  <p className="text-sm text-slate-600">
                    {profileModalEditId
                      ? "עריכת הפרופיל הנבחר — השינויים יחולו על כל השורות שמשתמשות בפרופיל זה."
                      : "הוספת פרופיל חדש — לאחר ההוספה הפרופיל ייבחר עבור פריט זה."}
                  </p>
                  <div className="space-y-3">
                    <LabeledInput
                      label="שם הפרופיל"
                      placeholder="למשל 4300 זכוכית ורשת"
                      value={addProfileDraft.name}
                      onChange={(v) => setAddProfileDraft((d) => ({ ...d, name: v }))}
                    />
                    <LabeledInput
                      label="מחיר למ״ר (ברירת מחדל)"
                      value={addProfileDraft.unitPrice}
                      onChange={(v) => setAddProfileDraft((d) => ({ ...d, unitPrice: v }))}
                      inputMode="numeric"
                    />
                    <label className="grid gap-1.5">
                      <span className="text-sm text-slate-700">חברה (מערכת אלומיניום)</span>
                      <CompanySelect
                        value={addProfileDraft.manufacturerId}
                        manufacturers={state.manufacturers}
                        onChange={(id) => setAddProfileDraft((d) => ({ ...d, manufacturerId: id }))}
                      />
                    </label>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg bg-white border hover:bg-slate-50"
                      onClick={closeProfileModal}
                    >
                      חזרה לעריכת פריט
                    </button>
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg bg-sky-500 text-white hover:opacity-95"
                      onClick={commitProfileModal}
                    >
                      {profileModalEditId ? "שמור" : "הוסף ובחר"}
                    </button>
                  </div>
                </>
              ) : (
              <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <LabeledInput
                  label={dimensionUnit === "mm" ? "רוחב (מ״מ)" : "רוחב (ס״מ)"}
                  value={
                    dimensionUnit === "mm"
                      ? String(Math.round(cmToDisplay(parseLooseNumber(editDraft.widthCm), "mm")))
                      : editDraft.widthCm
                  }
                  onChange={(v) =>
                    setEditDraft({
                      ...editDraft,
                      widthCm: String(displayToCm(parseLooseNumber(v), dimensionUnit)),
                    })
                  }
                  inputMode="numeric"
                />
                <LabeledInput
                  label={dimensionUnit === "mm" ? "גובה (מ״מ)" : "גובה (ס״מ)"}
                  value={
                    dimensionUnit === "mm"
                      ? String(Math.round(cmToDisplay(parseLooseNumber(editDraft.heightCm), "mm")))
                      : editDraft.heightCm
                  }
                  onChange={(v) =>
                    setEditDraft({
                      ...editDraft,
                      heightCm: String(displayToCm(parseLooseNumber(v), dimensionUnit)),
                    })
                  }
                  inputMode="numeric"
                />
                <LabeledQuantityInput
                  label="כמות"
                  value={editDraft.qty}
                  onChange={(v) => setEditDraft({ ...editDraft, qty: v })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="grid gap-1.5 w-full">
                  <span className="text-sm text-slate-700">פרופיל</span>
                  <Select
                    value={
                      showAddProfileModal && profileModalEditId
                        ? "__edit_profile__"
                        : showAddProfileModal
                        ? "__add_profile__"
                        : (editActiveProfileId ?? eklienCatalogProfileId(editDraft) ?? "__empty__")
                    }
                    onValueChange={(id) => {
                      if (id === "__add_profile__") {
                        setShowAddProfileModal(true);
                        setProfileModalEditId(null);
                        setAddProfileDraft({ name: "", unitPrice: "" });
                      } else if (id === "__edit_profile__") {
                        const pid = editActiveProfileId;
                        if (!pid || !onUpdateProfileQuick) return;
                        const p = state.profiles.find((x) => x.id === pid);
                        if (!p) return;
                        setProfileModalEditId(pid);
                        setAddProfileDraft({ name: p.name, unitPrice: String(p.unitPrice), manufacturerId: p.manufacturerId });
                        setShowAddProfileModal(true);
                      } else if (id === "__empty__") {
                        setEditActiveProfileId(undefined);
                      } else {
                        const priced = withEklienProfile(editDraft, state.profiles.find((p) => p.id === id));
                        if (priced) {
                          setEditDraft(priced);
                          setEditActiveProfileId(undefined);
                          return;
                        }
                        if (editDraft.eklien) setEditDraft({ ...editDraft, eklien: undefined, manualUnitPrice: "", priceBasis: "per_m2" });
                        setEditActiveProfileId(id);
                      }
                    }}
                  >
                    <SelectTrigger className="w-full rounded-md bg-white border border-slate-300 px-3 py-2 text-sm">
                      <SelectValue placeholder="— בחר/י —" />
                    </SelectTrigger>
                    <SelectContent portalContainer={editItemModalContentEl}>
                      <SelectItem value="__empty__">— בחר/י —</SelectItem>
                      <ProfileOptions profiles={state.profiles} manufacturers={state.manufacturers} />
                      {editActiveProfileId && onUpdateProfileQuick && (
                        <SelectItem value="__edit_profile__">✏️ ערוך פרופיל...</SelectItem>
                      )}
                      {onAddProfileQuick && (
                        <SelectItem value="__add_profile__">➕ הוסף פרופיל...</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </label>
                <LabeledInput
                  label="מחיר למ״ר"
                  value={editDraft.unitPrice}
                  onChange={(v) =>
                    setEditDraft({ ...editDraft, unitPrice: v })
                  }
                  inputMode="numeric"
                />
                <LabeledInput
                  label="מיקום"
                  value={editDraft.location || ""}
                  onChange={(v) =>
                    setEditDraft({ ...editDraft, location: v })
                  }
                />
              </div>
              {(editDraft.eklien || state.profiles.find((p) => p.id === editActiveProfileId)?.manufacturerId === EKLEIN_ID) && (
              <EklienPricingPanel
                line={editDraft}
                onChange={(next) => {
                  if (next.eklien && editActiveProfileId) setEditActiveProfileId(undefined);
                  setEditDraft(next);
                }}
                defaults={state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS}
                onOpenSettings={openProfilesSettings}
              />
              )}
              <LabeledInput
                label="מחיר ליח׳ ידני (אופציונלי)"
                placeholder="השאר ריק לחישוב מנוסחה"
                value={editDraft.manualUnitPrice ?? ""}
                onChange={(v) =>
                  setEditDraft({ ...editDraft, manualUnitPrice: v })
                }
                inputMode="numeric"
              />
              <LabeledInput
                label="פרטים"
                value={editDraft.details || ""}
                onChange={(v) => setEditDraft({ ...editDraft, details: v })}
              />
              <div>
                <div className="text-sm font-medium mb-2">תוספות (מחיר ליח׳) — מחוץ לשרטוט</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2" data-testid="item-addons">
                  {editDraft.addons.map((a, idx) => (
                    <div
                      key={a.id}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${a.checked ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white"}`}
                    >
                      <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={a.checked}
                          onChange={(e) => {
                            const next = [...editDraft.addons];
                            next[idx] = { ...a, checked: e.target.checked };
                            setEditDraft({ ...editDraft, addons: next });
                          }}
                        />
                        <span className="text-sm">{a.name}</span>
                      </label>
                      <input
                        className="w-20 rounded-md bg-slate-50 border border-slate-200 px-2 py-1 text-sm"
                        type="text"
                        inputMode="numeric"
                        placeholder="₪"
                        value={a.price}
                        onChange={(e) => {
                          const next = [...editDraft.addons];
                          next[idx] = { ...a, price: e.target.value };
                          setEditDraft({ ...editDraft, addons: next });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
              </>
              )}
            </div>
            {!showAddProfileModal && (
            <div className="p-4 border-t flex justify-end gap-2">
              <button
                className="px-4 py-2 rounded-lg bg-white border hover:bg-slate-50"
                onClick={() => {
                  setEditingItemId(null);
                  setEditDraft(null);
                  setEditActiveProfileId(undefined);
                }}
              >
                ביטול
              </button>
              <button
                className="px-4 py-2 rounded-lg bg-sky-500 text-white hover:opacity-95"
                onClick={handleSaveEdit}
              >
                שמור שינויים
              </button>
            </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default QuotePage;

/** ===== local small UI bits for this page ===== */
function SaveQuoteControl({
  onSave,
  isSaved,
  hasUnsavedChanges,
}: {
  onSave: () => void;
  isSaved: boolean;
  hasUnsavedChanges: boolean;
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button
        type="button"
        className="btn btn-secondary"
        onClick={onSave}
        title="שמירת המסמך ללקוח — יופיע בלשונית לקוחות"
      >
        <Save className="w-4 h-4 shrink-0" aria-hidden />
        שמירה
      </button>
      <SavedNote isSaved={isSaved} hasUnsavedChanges={hasUnsavedChanges} className="hidden @[860px]:inline" />
    </div>
  );
}

function SavedNote({ isSaved, hasUnsavedChanges, className }: { isSaved: boolean; hasUnsavedChanges: boolean; className: string }) {
  if (isSaved) return <span className={`text-xs text-emerald-700 ${className}`}>✓ נשמר</span>;
  if (hasUnsavedChanges) return <span className={`text-xs text-amber-700 ${className}`}>יש שינויים שלא נשמרו</span>;
  return null;
}

function EditableCellButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="text-right w-full min-w-0 hover:bg-slate-100 rounded px-1 py-0.5 -mx-1 min-h-[1.5rem] break-words"
      onClick={onClick}
      title={title}
    >
      {children || "\u00A0"}
    </button>
  );
}

function EditableCellInput({
  value,
  onChange,
  onCommit,
  onCancel,
  inputMode,
}: {
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  return (
    <input
      type="text"
      inputMode={inputMode}
      className="w-full min-w-[4rem] rounded border border-sky-400 px-2 py-1 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") onCancel();
      }}
      autoFocus
    />
  );
}

function LabeledInput(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  multiline?: boolean;
  rows?: number;
}) {
  const { multiline, rows = 3 } = props;
  return (
    <label className="grid gap-1.5 w-full">
      <span className="text-sm text-slate-700">{props.label}</span>
      {multiline ? (
        <textarea
          rows={rows}
          className="w-full rounded-md bg-white border border-slate-300 px-3 py-2 resize-y min-h-[80px]"
          placeholder={props.placeholder}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      ) : (
        <input
          type="text"
          inputMode={props.inputMode}
          className="w-full rounded-md bg-white border border-slate-300 px-3 py-2"
          placeholder={props.placeholder}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </label>
  );
}

function LabeledQuantityInput(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: number;
}) {
  const min = props.min ?? 1;
  const n = parseLooseNumber(props.value);
  const num = Number.isNaN(n) ? min : Math.max(min, Math.round(n));
  return (
    <label className="grid gap-1.5 w-full max-w-[6.5rem]">
      <span className="text-sm text-slate-700">{props.label}</span>
      <div className="flex items-center gap-0.5 w-full">
        <button
          type="button"
          className="flex-shrink-0 w-7 h-7 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center text-sm font-medium"
          onClick={() => props.onChange(String(Math.max(min, num - 1)))}
          aria-label="הפחת 1"
        >
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          className="flex-1 min-w-0 w-10 rounded border border-slate-300 px-1.5 py-1.5 text-center text-sm"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        <button
          type="button"
          className="flex-shrink-0 w-7 h-7 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center text-sm font-medium"
          onClick={() => props.onChange(String(num + 1))}
          aria-label="הוסף 1"
        >
          +
        </button>
      </div>
    </label>
  );
}

function LabeledSelect(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { label: string; value: string }[];
}) {
  return (
    <label className="grid gap-1.5 w-full">
      <span className="text-sm text-slate-700">{props.label}</span>
      <select
        className="w-full rounded-md bg-white border border-slate-300 px-3 py-2"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.options.map((o) => (
          <option key={o.value + o.label} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function formatMoneyDisplay(amount: number): string {
  return `${fmtNumber.format(amount)}\u00A0₪`;
}

/** One amount in the bottom totals bar. */
/** A numbered step of the item calculator. */
function ItemStep({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 grid gap-3" aria-label={title}>
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-sky-600 text-white text-xs font-bold grid place-items-center shrink-0" aria-hidden>{n}</span>
        <h3 className="font-semibold text-slate-800 flex-1 min-w-0">{title}</h3>
        {aside && <span className="text-[11px] text-slate-500">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function BarAmount({ label, amount, className = "" }: { label: string; amount: number; className?: string }) {
  return (
    <div className={`flex items-baseline gap-2 ${className}`}>
      <span className="text-slate-500">{label}</span>
      <span className="font-semibold tabular-nums whitespace-nowrap" dir="ltr">{formatMoneyDisplay(amount)}</span>
    </div>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`text-center px-3 py-2 text-slate-700 font-medium whitespace-nowrap ${className ?? ""}`}>
      {children}
    </th>
  );
}
function Td({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <td className={`text-right px-3 py-2 align-top whitespace-nowrap ${className ?? ""}`}>
      {children}
    </td>
  );
}

/** WhatsApp glyph (lucide has no brand icons). */
function WhatsappIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5 5.1-1.3A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3 .8.8-2.95-.2-.3a8.2 8.2 0 1 1 6.9 3.78Zm4.5-6.15c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.12-.16.25-.63.8-.78.96-.14.16-.29.18-.53.06a6.7 6.7 0 0 1-3.34-2.92c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.73 2.73 0 0 0-.85 2.03 4.74 4.74 0 0 0 1 2.52 10.86 10.86 0 0 0 4.16 3.67c1.55.67 2.16.73 2.93.61.47-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.14-1.17-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  );
}
