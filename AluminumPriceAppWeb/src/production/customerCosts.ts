// The expenses of a ready-made (imported) job as the customer may see them: each window at its price after our
// markup, shown simply as "מחיר הספק", with the supplier's packing, the import costs and the installation.
// The supplier's real price, the markup and the profit never appear here.
import type { ProjectCosting } from "./compute";
import { coveredBy } from "./orderCosts";
import type { ProjectRecord } from "./types";

export type CustomerCostLine = {
  lineId: string;
  reference: string;
  location: string;
  series: string;
  /** "W×H" in cm, or "". */
  size: string;
  units: number;
  unitPrice: number;
  total: number;
};

export type CustomerCostView = {
  lines: CustomerCostLine[];
  windows: number;
  /** Supplier packing and transport, with the same markup as the windows. */
  packing: number;
  /** Import costs of the shipping, as entered. */
  extras: { name: string; amount: number }[];
  installation: number;
  total: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The markup of the quote's prices over the supplier's real cost (%), for starting the customer percentage. */
export function actualMarkupPercent(costing: ProjectCosting): number | null {
  const bought = costing.lines.filter((l) => l.supplier && l.purchaseCost > 0);
  const cost = bought.reduce((s, l) => s + l.purchaseCost, 0);
  const sell = bought.reduce((s, l) => s + l.revenue, 0);
  return cost > 0 && sell > 0 ? Math.round((sell / cost - 1) * 1000) / 10 : null;
}

export function customerCostView(costing: ProjectCosting, project: Pick<ProjectRecord, "extraCosts" | "customerMarkup">): CustomerCostView {
  const m = project.customerMarkup?.enabled ? 1 + Math.max(0, project.customerMarkup.percent) / 100 : null;
  /** A window's price as the customer sees it: real cost + the chosen percentage, or the quote's price. */
  const shown = (l: ProjectCosting["lines"][number]) => (m && l.supplier && l.purchaseCost > 0 ? l.purchaseCost * m : l.revenue);
  const lines: CustomerCostLine[] = costing.lines.filter((l) => !l.extraWindow || (m && l.supplier)).map((l) => {
    const units = Math.max(1, l.units);
    const s = l.supplier;
    const w = s?.widthCm || l.widthMm / 10;
    const h = s?.heightCm || l.heightMm / 10;
    return {
      lineId: l.lineId,
      reference: l.reference,
      location: l.location,
      series: s?.profileSeries || l.series || "",
      size: w > 0 && h > 0 ? `${r2(w)}×${r2(h)}` : "",
      units: l.units,
      unitPrice: r2(shown(l) / units),
      total: r2(shown(l)),
    };
  });
  const packing = r2(
    costing.lines.reduce((sum, l) => {
      if (!(l.purchaseShippingCost > 0)) return sum;
      const factor = m ?? (l.purchaseCost > 0 && l.revenue > 0 ? l.revenue / l.purchaseCost : 1);
      return sum + l.purchaseShippingCost * factor;
    }, 0)
  );
  const extras = [...project.extraCosts.filter((e) => e.amount > 0 && !coveredBy(e, costing.costs)), ...costing.quoteExpenses].map((e) => ({ name: e.name, amount: r2(e.amount) }));
  const windows = r2(lines.reduce((s, l) => s + l.total, 0));
  const installation = r2(costing.costs.labor);
  const total = r2(windows + packing + extras.reduce((s, e) => s + e.amount, 0) + installation);
  return { lines, windows, packing, extras, installation, total };
}
