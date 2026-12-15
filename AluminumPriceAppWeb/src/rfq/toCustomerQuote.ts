import type { Addon, FreeFormAddition, LineItem } from "../types";
import { roundMoney } from "../quote/pricing";
import { lineItemFromWindow, withSubtotal } from "../quote/windowLine";
import { isEklienSupplierName } from "../quote/eklienLogo";
import type { SupplierLineCost, SupplierRequest } from "./types";

export type ConvertToQuoteOptions = {
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  /** Markup on supplier cost (not profit margin). 30 means sell = cost × 1.30 */
  markupPercent: number;
  /** Customer-facing amounts in ₪ (already final selling prices) */
  shippingIls: number;
  deliveryIls: number;
  laborIls: number;
  notes?: string;
};

export type ConvertToQuotePreview = {
  pricedCount: number;
  skippedRefs: string[];
  supplierItemsCostIls: number;
  itemsSellSubtotalIls: number;
  extrasIls: number;
  subtotalBeforeVatIls: number;
};

function costPerUnitIls(item: NonNullable<SupplierRequest["items"][number]["supplierPrice"]>, qty: number): number {
  const fromParts = item.unitPriceIls + item.screenPriceIls;
  if (fromParts > 0) return fromParts;
  const q = qty > 0 ? qty : 1;
  return item.lineTotalIls / q;
}

/** The supplier's original price of one window, kept on the customer quote line. */
function supplierLineCost(
  req: SupplierRequest,
  item: SupplierRequest["items"][number],
  price: NonNullable<SupplierRequest["items"][number]["supplierPrice"]>,
  unitCostIls: number,
  markupPercent: number
): SupplierLineCost {
  const q = req.supplierQuotation;
  const rate = q?.exchangeRateToIls && q.exchangeRateToIls > 0 ? q.exchangeRateToIls : undefined;
  const shipping = shippingShare(req, unitCostIls);
  return {
    supplierName: req.supplier.name,
    requestId: req.id,
    requestNumber: req.number,
    quotationNumber: q?.quotationNumber || undefined,
    reference: item.reference,
    currency: price.currency || q?.currency || "USD",
    unitPriceOriginal: price.unitPriceOriginal,
    screenPriceOriginal: price.screenPriceOriginal,
    lineTotalOriginal: price.lineTotalOriginal,
    exchangeRateToIls: rate,
    unitCostIls: roundMoney(unitCostIls),
    markupPercent: Math.max(0, markupPercent),
    widthCm: item.widthCm ?? 0,
    heightCm: item.heightCm ?? 0,
    quantity: item.quantity > 0 ? item.quantity : 1,
    profileSeries: price.profileSeries || undefined,
    remarks: price.remarks || undefined,
    convertedAt: Date.now(),
    source: "supplier_quote",
    ...(price.quoted ? { quoted: price.quoted } : {}),
    ...(q?.sourceFileName ? { sourceFileName: q.sourceFileName } : {}),
    ...(q?.importedAt ? { importedAt: q.importedAt } : {}),
    ...(shipping > 0 ? { shippingShareIls: shipping } : {}),
  };
}

/** One unit's share of the supplier's packaging + inland transport (₪), split by product cost. */
function shippingShare(req: SupplierRequest, unitCostIls: number): number {
  const q = req.supplierQuotation;
  const extra = (q?.packagingIls ?? 0) + (q?.inlandTransportIls ?? 0);
  if (!(extra > 0) || !(unitCostIls > 0)) return 0;
  const total = req.items.reduce((s, it) => {
    if (!it.supplierPrice) return s;
    const qty = it.quantity > 0 ? it.quantity : 1;
    return s + costPerUnitIls(it.supplierPrice, qty) * qty;
  }, 0);
  return total > 0 ? roundMoney((extra * unitCostIls) / total) : 0;
}

const refKey = (ref: string | undefined) => (ref ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
const num = (v: string | number | undefined) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
  return isFinite(n) ? n : 0;
};

/**
 * Supplier prices for quote lines converted before prices were kept: each line without one is matched to a priced
 * window of a supplier request by its reference (and size when both are known). For every quote the request that
 * matches most of its lines is used. Lines that already carry a supplier price get their missing details
 * (the quotation file row, packaging share) from their own request. Returns the same array when nothing changed.
 */
export function backfillSupplierCosts<Q extends { items: LineItem[] }>(quotes: Q[], requests: SupplierRequest[]): Q[] {
  const priced = requests.filter((r) => r.items.some((it) => it.supplierPrice));
  if (!priced.length) return quotes;
  let changed = false;
  const out = quotes.map((quote) => {
    const next = backfillLines(quote.items, priced);
    if (next === quote.items) return quote;
    changed = true;
    return { ...quote, items: next };
  });
  return changed ? out : quotes;
}

function matchItem(line: LineItem, req: SupplierRequest) {
  const ref = refKey(line.configuration?.reference);
  if (!ref) return undefined;
  const w = num(line.widthCm);
  const h = num(line.heightCm);
  return req.items.find((it) => {
    if (!it.supplierPrice || refKey(it.reference) !== ref) return false;
    const close = (a: number, b: number | null | undefined) => !(a > 0) || !(b && b > 0) || Math.abs(a - b) <= 1;
    return close(w, it.widthCm) && close(h, it.heightCm);
  });
}

export function backfillLines(items: LineItem[], requests: SupplierRequest[]): LineItem[] {
  if (!items.length) return items;
  let best: SupplierRequest | undefined;
  let bestCount = 0;
  for (const req of requests) {
    const count = items.filter((l) => !l.supplierCost && matchItem(l, req)).length;
    if (count > bestCount || (count === bestCount && count > 0 && best && (req.updatedAt ?? 0) > (best.updatedAt ?? 0))) {
      best = req;
      bestCount = count;
    }
  }
  let changed = false;
  const next = items.map((line) => {
    if (line.supplierCost) {
      // Already priced: add what older conversions did not keep.
      const s = line.supplierCost;
      if (s.quoted || s.source === "price_list") return line;
      const req = requests.find((r) => r.id === s.requestId);
      const it = req?.items.find((x) => refKey(x.reference) === refKey(s.reference) && x.supplierPrice);
      if (!req || !it?.supplierPrice) return line;
      const extra = supplierLineCost(req, it, it.supplierPrice, s.unitCostIls, s.markupPercent);
      if (!extra.quoted && !extra.shippingShareIls && !extra.sourceFileName) return line;
      changed = true;
      return { ...line, supplierCost: { ...s, quoted: extra.quoted, shippingShareIls: extra.shippingShareIls, sourceFileName: extra.sourceFileName, importedAt: extra.importedAt } };
    }
    if (!best || line.eklien) return line;
    const it = matchItem(line, best);
    if (!it?.supplierPrice) return line;
    const qty = it.quantity > 0 ? it.quantity : 1;
    const cost = costPerUnitIls(it.supplierPrice, qty);
    const sell = num(line.manualUnitPrice);
    const markup = cost > 0 && sell > 0 ? Math.round((sell / cost - 1) * 1000) / 10 : 0;
    changed = true;
    return { ...line, supplierCost: { ...supplierLineCost(best, it, it.supplierPrice, cost, markup), convertedAt: 0, backfilled: true } };
  });
  return changed ? next : items;
}

function sellUnitIls(cost: number, markupPercent: number): number {
  return roundMoney(cost * (1 + Math.max(0, markupPercent) / 100));
}

function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function freeForm(name: string, amountIls: number): FreeFormAddition | null {
  if (!(amountIls > 0)) return null;
  return { id: newId(), name, price: String(roundMoney(amountIls)), qty: "1" };
}

/** Suggested shipping (₪) from supplier packaging + inland transport, with markup. */
export function suggestedShippingIls(req: Pick<SupplierRequest, "supplierQuotation">, markupPercent: number): number {
  const pack = req.supplierQuotation?.packagingIls ?? 0;
  const transport = req.supplierQuotation?.inlandTransportIls ?? 0;
  const cost = pack + transport;
  if (!(cost > 0)) return 0;
  return sellUnitIls(cost, markupPercent);
}

export function previewConvertToQuote(req: SupplierRequest, opts: Pick<ConvertToQuoteOptions, "markupPercent" | "shippingIls" | "deliveryIls" | "laborIls">): ConvertToQuotePreview {
  const skippedRefs: string[] = [];
  let supplierItemsCostIls = 0;
  let itemsSellSubtotalIls = 0;
  let pricedCount = 0;
  for (const item of req.items) {
    if (!item.supplierPrice) {
      skippedRefs.push(item.reference);
      continue;
    }
    pricedCount += 1;
    const qty = item.quantity > 0 ? item.quantity : 1;
    const cost = costPerUnitIls(item.supplierPrice, qty);
    supplierItemsCostIls = roundMoney(supplierItemsCostIls + cost * qty);
    itemsSellSubtotalIls = roundMoney(itemsSellSubtotalIls + sellUnitIls(cost, opts.markupPercent) * qty);
  }
  const extrasIls = roundMoney(Math.max(0, opts.shippingIls) + Math.max(0, opts.deliveryIls) + Math.max(0, opts.laborIls));
  return {
    pricedCount,
    skippedRefs,
    supplierItemsCostIls,
    itemsSellSubtotalIls,
    extrasIls,
    subtotalBeforeVatIls: roundMoney(itemsSellSubtotalIls + extrasIls),
  };
}

/**
 * Build customer quote lines from a priced supplier request.
 * Window lines use per-unit selling prices (supplier ₪ cost × markup). Extras become free-form additions.
 */
export function buildCustomerQuoteFromRfq(
  req: SupplierRequest,
  opts: ConvertToQuoteOptions,
  addons: Addon[] = []
): { items: LineItem[]; freeFormAdditions: FreeFormAddition[]; skippedRefs: string[]; preview: ConvertToQuotePreview } {
  const preview = previewConvertToQuote(req, opts);
  const items: LineItem[] = [];
  for (const item of req.items) {
    if (!item.supplierPrice) continue;
    const qty = item.quantity > 0 ? item.quantity : 1;
    const cost = costPerUnitIls(item.supplierPrice, qty);
    const unitSell = sellUnitIls(cost, opts.markupPercent);
    // Drop supplier costs from the window model copied into the customer quote; they are kept apart in
    // line.supplierCost (internal, never on the customer document). Keep פרטים empty — RFQ notes / profile / manufacturer belong on the line name, not in details.
    const { supplierPrice, ...windowWithoutCost } = item;
    const eklien = isEklienSupplierName(req.supplier.name) || req.supplierProfileId === "sup-ekleindoor";
    const series = supplierPrice.profileSeries || item.frameFinish || item.reference;
    const profileName = eklien ? `EKLIEN · ${series}` : series;
    const line = lineItemFromWindow(
      { ...windowWithoutCost, notes: "" },
      addons,
      {
        profileName,
        unitPrice: "0",
        priceBasis: "per_unit",
        details: "",
      }
    );
    items.push(
      withSubtotal({
        ...line,
        qty: String(qty),
        manualUnitPrice: String(unitSell),
        priceBasis: "per_unit",
        customerDescription: item.customDescription || undefined,
        supplierCost: supplierLineCost(req, item, supplierPrice, cost, opts.markupPercent),
      })
    );
  }

  const freeFormAdditions = [
    freeForm("משלוח", opts.shippingIls),
    freeForm("הובלה", opts.deliveryIls),
    freeForm("עלות עבודה", opts.laborIls),
  ].filter((x): x is FreeFormAddition => !!x);

  return { items, freeFormAdditions, skippedRefs: preview.skippedRefs, preview };
}
