import type { AppCurrentState, FreeFormAddition, LineItem, Manufacturer, Profile } from "../types";
import type { PdfFreeFormAddition, PdfLineItem, PdfManufacturer, PdfQuotePayload } from "../pdfExporter";
import type { RfqItem } from "../rfq/types";
import { agreedPricing } from "./agreedPrice";
import { drawnConfiguration } from "./eklienShape";
import { lineManufacturer } from "./manufacturers";
import { GLASS_EXAMPLES } from "./glassExamples";
import { analyzeProfileName } from "./profileSpec";
import type { EklienDefaults } from "./eklienPricing";
import { eklienCustomerCatalog, eklienCustomerGuide, normalizeEklienCatalogSettings } from "./eklienOptions";

/** Fields a customer document is allowed to contain. Supplier cost, markup and exchange rate are not among them. */
const LINE_KEYS = [
  "id",
  "widthCm",
  "heightCm",
  "qty",
  "location",
  "details",
  "unitPrice",
  "manualUnitPrice",
  "priceBasis",
  "customerDescription",
  "profileName",
  "subtotal",
  "seriesRefs",
] as const;

function customerConfiguration(configuration: RfqItem | undefined): RfqItem | undefined {
  if (!configuration) return undefined;
  const copy = { ...configuration };
  return copy;
}

export function toCustomerPdfItem(item: LineItem): PdfLineItem {
  const safe: PdfLineItem = {
    id: item.id,
    widthCm: item.widthCm,
    heightCm: item.heightCm,
    qty: item.qty,
    location: item.location,
    details: item.details,
    unitPrice: item.unitPrice,
    manualUnitPrice: item.manualUnitPrice,
    priceBasis: item.priceBasis,
    customerDescription: item.customerDescription,
    profileName: item.profileName,
    subtotal: item.subtotal,
    seriesRefs: item.seriesRefs ? [...item.seriesRefs] : undefined,
    addons: (item.addons ?? []).map((addon) => ({
      name: addon.name,
      price: addon.price,
      checked: addon.checked,
      ...(addon.custom ? { custom: true } : {}),
    })),
    configuration: customerConfiguration(drawnConfiguration(item)),
  };
  for (const key of Object.keys(item) as (keyof LineItem)[]) {
    if (key === "addons" || key === "configuration" || key === "configurationNeedsReview") continue;
    if (!(LINE_KEYS as readonly string[]).includes(key)) {
      delete (safe as unknown as Record<string, unknown>)[key as string];
    }
  }
  return safe;
}

export function toCustomerAddition(add: FreeFormAddition): PdfFreeFormAddition {
  return { id: add.id, name: add.name, price: add.price, qty: add.qty };
}

function toPdfManufacturer(m: Manufacturer | undefined): PdfManufacturer | undefined {
  return m ? { id: m.id, name: m.name, logoUrl: m.logoUrl } : undefined;
}

/** Lines with glass the customer chooses: windows and doors that are not EKLIEN (pergolas, railings and services have none). */
export function hasGlazedLines(items: LineItem[], profiles: Profile[]): boolean {
  return items.some((item) => {
    if (item.eklien) return false;
    if (item.configuration && item.configuration.openingType !== "custom") return true;
    const category = profiles.find((p) => p.id === item.profileId)?.spec?.category ?? (item.profileName ? analyzeProfileName(item.profileName).category : undefined);
    return category === "window" || category === "door";
  });
}

export function toCustomerPdfPayload(
  current: AppCurrentState,
  extra: {
    pdfSaveFolder?: string;
    dimensionUnit?: "cm" | "mm";
    pdfDateMs?: number;
    quoteUnchanged?: boolean;
    profiles?: Profile[];
    manufacturers?: Manufacturer[];
    /** Glass types from the production price list; only names and customer descriptions are copied. */
    glassTypes?: { id?: string; name: string; nameEn?: string; description?: string; supplierOnly?: boolean }[];
    /** EKLIEN settings: the customer catalog is built from them (selling prices only, never supplier costs). */
    eklienDefaults?: EklienDefaults;
  }
): PdfQuotePayload {
  const profiles = extra.profiles ?? [];
  const manufacturers = extra.manufacturers ?? [];
  // An agreed price reaches the customer only as the item prices and the total: no discount row, no difference.
  const agreed = agreedPricing({ ...current, lines: current.items, freeForm: current.freeFormAdditions });
  const items = agreed?.lines ?? current.items;
  return {
    title: current.title,
    documentType: current.documentType,
    documentNumber: current.documentNumber,
    quoteNumber: current.quoteNumber,
    customerName: current.customerName,
    customerPhone: current.customerPhone,
    customerEmail: current.customerEmail,
    notes: current.notes,
    taxPercentText: current.taxPercentText,
    discountPercentText: agreed ? "" : current.discountPercentText,
    discountMode: agreed ? "percent" : current.discountMode,
    discountFinalText: agreed ? "" : current.discountFinalText,
    ...(agreed ? { finalTotalText: String(agreed.money.grand) } : {}),
    validityText: current.validityText,
    paymentTerms: current.paymentTerms,
    installationTerms: current.installationTerms,
    items: items.map((item) => ({
      ...toCustomerPdfItem(item),
      manufacturer: toPdfManufacturer(lineManufacturer(item, profiles, manufacturers)),
    })),
    freeFormAdditions: current.freeFormAdditions.map(toCustomerAddition),
    pdfSaveFolder: extra.pdfSaveFolder,
    dimensionUnit: extra.dimensionUnit,
    showTotals: current.showTotals,
    includeProductDetails: current.includeProductDetails,
    seriesAppendix: current.seriesAppendix,
    pdfDateMs: extra.pdfDateMs,
    quoteUnchanged: extra.quoteUnchanged,
    // Purchase prices never leave the production module: only the wording is copied.
    // Only when the quote has glazed Klil/Alumil windows or doors (EKLIEN glass is in its own upgrades page).
    glassOptions:
      current.glassOptionsSection !== false && extra.glassTypes && hasGlazedLines(current.items, profiles)
        ? extra.glassTypes
            .filter((g) => g.description?.trim() && !g.supplierOnly)
            .map((g) => {
              const ex = g.id ? GLASS_EXAMPLES[g.id] : undefined;
              return {
                id: g.id,
                name: g.name,
                nameEn: g.nameEn && g.nameEn !== g.name ? g.nameEn : undefined,
                description: g.description!.trim(),
                ...(ex ? { examples: ex.examples, rating: { light: ex.light, sun: ex.sun, insulation: ex.insulation } } : {}),
              };
            })
        : undefined,
    originalHardwareNote: current.originalHardwareNote !== false,
    eklienCatalog: customerEklienCatalog(current, extra.eklienDefaults),
  };
}

/** The EKLIEN catalog pages as the quotation's settings ask for them; undefined when the quote has no EKLIEN window. */
export function customerEklienCatalog(current: Pick<AppCurrentState, "items" | "eklienCatalog">, defaults: EklienDefaults | undefined) {
  if (!defaults || !current.items.some((i) => i.eklien)) return undefined;
  const settings = normalizeEklienCatalogSettings(current.eklienCatalog);
  if (!settings.catalog && !settings.upgrades) return undefined;
  const { entries, upgrades } = eklienCustomerCatalog(current.items, defaults, settings);
  return { guide: settings.catalog ? eklienCustomerGuide(current.items) : [], entries: settings.catalog ? entries : [], upgrades: settings.upgrades ? upgrades : [] };
}
