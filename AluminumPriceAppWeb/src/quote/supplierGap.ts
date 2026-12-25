// EKLIEN windows the supplier quoted above the price list: how much is missing in the calculator's price, and what
// the customer's request asked for that the price list has no line for. Completing a window writes the difference as
// an addition with a note, so the selling price stands on the supplier's real price and says why (internal only).
import type { LineItem } from "../types";
import { applyEklienToLine, computeEklienQuote, eklienSellIls, type EklienLineConfig } from "./eklienPricing";
import { lineQuantity, parseLooseNumber } from "./pricing";
import { supplierQuoteOutdated, supplierUnitOriginal } from "./supplierCost";
import { withSubtotal } from "./windowLine";

export const SUPPLIER_GAP_NOTE = "השלמה להצעת הספק";

export type SupplierGap = {
  lineId: string;
  reference: string;
  /**
   * missing: the supplier's price is above the calculated one.
   * done: the difference was added.
   * changed: the window is not what the supplier quoted any more; a new price is needed.
   */
  status: "missing" | "done" | "changed";
  /** What was asked for and has no price of its own on the list. */
  missing: string[];
  /** Supplier USD per unit still to add (missing), or added (done). */
  usd: number;
  /** Selling difference of the whole line, ₪ before VAT. */
  sellIls: number;
};

/** Asked for in the window's request, and not priced by the calculator. */
function unpricedRequests(line: LineItem, cfg: EklienLineConfig): string[] {
  const spec = line.configuration?.glassSpec;
  const coatings = spec?.coatings ?? [];
  const out: string[] = [];
  if (cfg.uv || coatings.includes("uv")) out.push("הגנת UV");
  if (coatings.includes("low_e") && !cfg.glassOptions.includes("lowE")) out.push("ציפוי Low-E");
  if (spec?.cavities?.some((c) => c.fill === "argon") && !cfg.glassOptions.includes("argon")) out.push("גז ארגון");
  if (cfg.blinds) out.push(`זכוכית מותאמת לצילון${cfg.blindsGlass ? ` ${cfg.blindsGlass}` : ""}`);
  if (!(cfg.blindsMotors ?? 0) && line.configuration?.shading?.some((s) => s.type !== "roller_shutter" && s.operation === "motorized")) out.push("מנועים לצילון");
  return out;
}

export function supplierGap(line: LineItem): SupplierGap | null {
  const cfg = line.eklien;
  const s = line.supplierCost;
  // A line with a catalog profile is priced by that profile, not by the EKLIEN calculator.
  if (!cfg || !s || line.profileId || (s.currency || "USD").toUpperCase() !== "USD") return null;
  const base = { lineId: line.id, reference: line.configuration?.reference || s.reference || line.profileName || "" };
  const w = parseLooseNumber(line.widthCm);
  const h = parseLooseNumber(line.heightCm);
  if (supplierQuoteOutdated(line)) return { ...base, status: "changed", missing: [], usd: 0, sellIls: 0 };
  // Another size is another price: nothing to compare.
  if (Math.abs(w - s.widthCm) > 0.5 || Math.abs(h - s.heightCm) > 0.5) return null;
  const list = computeEklienQuote({ ...cfg, extraUsd: 0 }, w, h);
  if (!list || list.unpriced) return null;
  const gap = Math.round((supplierUnitOriginal(s) - list.unitUsd) * 100) / 100;
  const done = Boolean(cfg.extraNote?.startsWith(SUPPLIER_GAP_NOTE)) && cfg.extraUsd > 0;
  const usd = done ? cfg.extraUsd : gap;
  // An addition typed by hand is the estimator's own answer to the difference.
  if (!done && (cfg.extraUsd > 0 || gap < 1)) return null;
  return { ...base, status: done ? "done" : "missing", missing: unpricedRequests(line, cfg), usd, sellIls: eklienSellIls(usd, cfg) * Math.max(1, lineQuantity(line)) };
}

export function supplierGaps(items: LineItem[]): SupplierGap[] {
  return items.map(supplierGap).filter((g): g is SupplierGap => Boolean(g));
}

/** The lines with every missing difference added (rate and markup of each line kept). */
export function completeSupplierGaps(items: LineItem[]): LineItem[] {
  return items.map((line) => {
    const g = supplierGap(line);
    if (!g || g.status !== "missing" || !line.eklien) return line;
    const extraNote = g.missing.length ? `${SUPPLIER_GAP_NOTE}: ${g.missing.join(", ")}` : `${SUPPLIER_GAP_NOTE}: הפרש שהספק לא פירט`;
    return withSubtotal(applyEklienToLine(line, { ...line.eklien, extraUsd: g.usd, extraNote }, parseLooseNumber));
  });
}

/** The differences the estimator has not been told about yet: each is shown once, and again only if its amount changes. */
export function newSupplierGaps(items: LineItem[]): SupplierGap[] {
  const seen = new Map(items.map((l) => [l.id, l.supplierCost?.gapSeenUsd]));
  return supplierGaps(items).filter((g) => g.status === "missing" && seen.get(g.lineId) !== g.usd);
}

/** The estimator closed the notice: these differences are not shown again. */
export function markSupplierGapsSeen(items: LineItem[]): LineItem[] {
  const gaps = new Map(newSupplierGaps(items).map((g) => [g.lineId, g.usd]));
  return items.map((l) => (l.supplierCost && gaps.has(l.id) ? { ...l, supplierCost: { ...l.supplierCost, gapSeenUsd: gaps.get(l.id) } } : l));
}

/** Back to the price-list price. */
export function removeSupplierGaps(items: LineItem[]): LineItem[] {
  return items.map((line) => {
    if (!line.eklien?.extraNote?.startsWith(SUPPLIER_GAP_NOTE)) return line;
    const { extraNote: _note, ...cfg } = line.eklien;
    void _note;
    return withSubtotal(applyEklienToLine(line, { ...cfg, extraUsd: 0 }, parseLooseNumber));
  });
}
