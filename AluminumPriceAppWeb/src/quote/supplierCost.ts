// Supplier prices kept on customer quote lines converted from a supplier request (LineItem.supplierCost).
// Internal only: shown in the quote editor, production costs and the production price list, never to the customer.
import type { Customer, LineItem, Quote } from "../types";
import type { SupplierLineCost } from "../rfq/types";
import { lineQuantity, lineTotal, parseLooseNumber } from "./pricing";
import { eklienSeriesInText } from "./eklienCatalog";
import { isEklienSupplierName } from "./eklienLogo";
import { computeEklienQuote, defaultPanels, DEFAULT_EKLIEN_DEFAULTS, defaultEklienConfig } from "./eklienPricing";
import type { RfqOpeningType } from "../rfq/types";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** "$412.50" / "412.50 EUR". */
export function money(amount: number, currency: string): string {
  const v = r2(amount).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const c = (currency || "").toUpperCase();
  return c === "USD" ? `$${v}` : c === "ILS" || c === "₪" ? `₪${v}` : `${v} ${c}`.trim();
}

/** One unit in the supplier's currency: window + screen. */
export function supplierUnitOriginal(s: SupplierLineCost): number {
  const parts = s.unitPriceOriginal + s.screenPriceOriginal;
  return parts > 0 ? parts : s.quantity > 0 ? s.lineTotalOriginal / s.quantity : s.lineTotalOriginal;
}

/** Supplier price per m² (window only, supplier's currency), for comparing with a price list. */
export function supplierPerM2(s: SupplierLineCost): number | null {
  const area = (s.widthCm * s.heightCm) / 10000;
  const unit = s.unitPriceOriginal > 0 ? s.unitPriceOriginal : supplierUnitOriginal(s) - s.screenPriceOriginal;
  return area > 0 && unit > 0 ? r2(unit / area) : null;
}

/** The line was changed to another EKLIEN series after the supplier quoted it. */
export function supplierQuoteOutdated(line: Pick<LineItem, "supplierCost" | "eklien">): boolean {
  if (!line.supplierCost || !line.eklien) return false;
  const quoted = eklienSeriesInText(line.supplierCost.profileSeries) ?? eklienSeriesInText(line.supplierCost.remarks);
  return Boolean(quoted) && quoted!.id !== line.eklien.seriesId;
}

/**
 * The purchase price of a ready-made line: the supplier's quotation kept on the line, or for a line priced in the
 * EKLIEN calculator, the price-list cost before the markup.
 */
export function lineSupplierCost(line: LineItem): SupplierLineCost | undefined {
  // Priced for another series: the supplier has not quoted what the line is now, so the price list is the cost.
  if (line.supplierCost && !supplierQuoteOutdated(line)) return line.supplierCost;
  const cfg = line.eklien;
  if (!cfg) return undefined;
  const widthCm = parseLooseNumber(line.widthCm);
  const heightCm = parseLooseNumber(line.heightCm);
  const q = computeEklienQuote(cfg, widthCm, heightCm);
  // A series without a confirmed price is still a bought product: its cost is unknown, never a cut window.
  if (!q || (!(q.unitUsd > 0) && !q.unpriced)) return undefined;
  const qty = Math.max(1, lineQuantity(line));
  return {
    supplierName: "EKLIEN",
    requestId: "",
    reference: line.configuration?.reference ?? "",
    currency: "USD",
    unitPriceOriginal: r2(q.unitUsd),
    screenPriceOriginal: 0,
    lineTotalOriginal: r2(q.unitUsd * qty),
    exchangeRateToIls: cfg.usdToIls,
    unitCostIls: r2(q.unitCostIls),
    markupPercent: cfg.markupPercent,
    widthCm,
    heightCm,
    quantity: qty,
    profileSeries: q.series.name,
    remarks: q.unpriced ? "מחיר הספק לא אושר" : "לפי מחירון EKLIEN",
    convertedAt: 0,
    source: "price_list",
  };
}

export type SupplierLineView = {
  line: LineItem;
  supplier: SupplierLineCost;
  units: number;
  /** Selling price of the line before VAT and discount (₪). */
  sellIls: number;
  costIls: number;
  profitIls: number;
  /** Profit as a share of the selling price. */
  margin: number | null;
  /** The size on the quote differs from the size the supplier priced. */
  sizeChanged: boolean;
};

export function supplierLineView(line: LineItem): SupplierLineView | null {
  const supplier = lineSupplierCost(line);
  if (!supplier) return null;
  const units = Math.max(0, lineQuantity(line));
  const sellIls = r2(lineTotal(line));
  const costIls = r2(supplier.unitCostIls * units);
  const profitIls = r2(sellIls - costIls);
  const changed = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) > 0.5;
  return {
    line,
    supplier,
    units,
    sellIls,
    costIls,
    profitIls,
    margin: sellIls > 0 ? profitIls / sellIls : null,
    sizeChanged: changed(parseLooseNumber(line.widthCm), supplier.widthCm) || changed(parseLooseNumber(line.heightCm), supplier.heightCm),
  };
}

export function supplierLineViews(items: LineItem[]): SupplierLineView[] {
  return items.map(supplierLineView).filter((v): v is SupplierLineView => Boolean(v));
}

/** EKLIEN price-list series the supplier named for this window (SLM2-118, AWR75…), if any. */
export function supplierEklienSeries(s: SupplierLineCost) {
  return eklienSeriesInText(s.profileSeries) ?? eklienSeriesInText(s.remarks);
}

export function isEklienSupplier(s: SupplierLineCost): boolean {
  return isEklienSupplierName(s.supplierName) || Boolean(supplierEklienSeries(s));
}

export type SupplierPriceRow = SupplierLineView & { quote: Quote; customerName: string };

/** Every saved quote line that carries a supplier price, newest quote first. */
export function supplierPriceRows(quotes: Quote[], customers: Customer[]): SupplierPriceRow[] {
  const names = new Map(customers.map((c) => [c.id, c.name]));
  return [...quotes]
    .sort((a, b) => b.date - a.date)
    .flatMap((quote) =>
      supplierLineViews(quote.items).map((v) => ({ ...v, quote, customerName: names.get(quote.customerId) ?? "" }))
    );
}

/**
 * What the EKLIEN price list charges for this window at the size the supplier priced (USD, standard glass, no screen),
 * to check the supplier's price. Null when the supplier named no price-list series.
 */
export function priceListUnitUsd(s: SupplierLineCost, openingType?: RfqOpeningType, panelCount?: number): number | null {
  const series = supplierEklienSeries(s);
  if (!series || !(s.widthCm > 0) || !(s.heightCm > 0)) return null;
  const cfg = { ...defaultEklienConfig(openingType, DEFAULT_EKLIEN_DEFAULTS), seriesId: series.id };
  // Sliding: the window's own panel count (from its drawing), else the series' tracks.
  if (series.kind !== "casement") cfg.panels = panelCount && panelCount > 0 ? panelCount : defaultPanels(series);
  return computeEklienQuote(cfg, s.widthCm, s.heightCm)?.unitUsd ?? null;
}
