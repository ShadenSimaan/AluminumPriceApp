// What the job's own pages say is bought, in the shape the cost engine adds up: glass orders, shutter boxes, roller
// shutters, pre-frames and blind frames, and the expenses the quotation charges for (delivery, labour). computeProject
// uses these so ייצור ועלויות always shows the same amounts as the pages the orders are made on.
import type { FreeFormAddition, LineItem } from "../types";
import type { ShutterMotorSettings } from "../quote/shutterMotors";
import { lineQuantity, lineSubAddons, parseLooseNumber } from "../quote/pricing";
import { blindFrameMeters, isBlindRowComplete } from "./blindFrame";
import { jobBoxRows, jobShutterRows } from "./boxShutterOrder";
import { lineAreaM2, linePrice } from "./glassOrders";
import { rowMeters } from "./preframeOrder";
import type { CostingSettings, ExtraCost, GlassOrder, GlassOrderStatus, ProjectRecord } from "./types";

/** One ordered row: its price, how many pieces, and the window it is for (unset = not linked to a window). */
export type OrderedRow = { lineId?: string; qty: number; amount: number };

export const boxCostRows = (project: ProjectRecord, motors: ShutterMotorSettings): OrderedRow[] =>
  jobBoxRows(project, motors.boxes).map((r) => ({ lineId: r.lineId, qty: r.qty, amount: r.total }));

/** `extra` rows were added by hand: more shutters than the windows have, not the windows' own. */
export const shutterCostRows = (project: ProjectRecord, motors: ShutterMotorSettings): (OrderedRow & { extra: boolean })[] =>
  jobShutterRows(project, motors.rollerShutters).map((r) => ({ lineId: r.lineId, qty: r.qty, amount: r.total, extra: Boolean(r.extra) }));

/** Pre-frames and blind frames by running metre; `unpriced` = pieces on the page whose price per metre is missing. */
export function frameCostRows(project: ProjectRecord): { rows: OrderedRow[]; unpriced: number } {
  const o = project.preframes;
  const pre = o.rows.filter((r) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0);
  const blind = o.blindRows.filter(isBlindRowComplete);
  const pieces = (list: { qty: number }[]) => list.reduce((s, r) => s + r.qty, 0);
  return {
    rows: [
      ...pre.map((r) => ({ lineId: r.lineId, qty: r.qty, amount: rowMeters(r) * (o.pricePerM || 0) })),
      ...blind.map((r) => ({ lineId: r.lineId, qty: r.qty, amount: blindFrameMeters(r, o.blindSpec) * (o.blindPricePerM || 0) })),
    ],
    unpriced: (o.pricePerM > 0 ? 0 : pieces(pre)) + (o.blindPricePerM > 0 ? 0 : pieces(blind)),
  };
}

const STATUS_RANK: Record<GlassOrderStatus, number> = { supplied: 3, confirmed: 2, sent: 1, draft: 0, cancelled: -1 };

export type GlassRowCost = { area: number; amount: number };

/**
 * What the job's glass orders say, by calculated glass row (`needed` = its m²). An order that was sent is what is
 * paid; a row on several of them is counted once, the order that went furthest (then the newest) first. A draft is
 * not a cost yet and can hold old sizes: only a price agreed on its lines is taken (`agreed`, ₪ per m²).
 * `other` = lines typed on a sent order, which belong to no calculated row.
 */
export function glassOrderCosts(orders: GlassOrder[], settings: CostingSettings, needed: Map<string, number>): { rows: Map<string, GlassRowCost>; agreed: Map<string, number>; other: number } {
  const rows = new Map<string, GlassRowCost>();
  const agreed = new Map<string, number>();
  let other = 0;
  const live = orders.filter((o) => o.status !== "cancelled").sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status] || b.updatedAt - a.updatedAt);
  for (const o of live) {
    if (o.status === "draft") {
      for (const l of o.lines) if (l.rowKey && l.pricePerM2 && l.pricePerM2 > 0 && !agreed.has(l.rowKey)) agreed.set(l.rowKey, l.pricePerM2);
      continue;
    }
    // Two lines of the same order can split one row (two prices): both count.
    const before = new Map([...rows].map(([k, v]) => [k, v.area]));
    for (const l of o.lines) {
      const area = lineAreaM2(l);
      const amount = area * linePrice(l, settings).price;
      if (!(amount > 0)) continue;
      const need = l.rowKey ? needed.get(l.rowKey) : undefined;
      if (!l.rowKey || need == null) {
        other += amount;
        continue;
      }
      const have = before.get(l.rowKey) ?? 0;
      if (have > 0 && have >= need * COVERED) continue;
      const share = have > 0 ? Math.min(1, (need - have) / area) : 1;
      const hit = rows.get(l.rowKey) ?? { area: 0, amount: 0 };
      rows.set(l.rowKey, { area: hit.area + area * share, amount: hit.amount + amount * share });
    }
  }
  return { rows, agreed, other };
}

/** Sizes on the order can differ a little from the calculation (rounding, a corrected millimetre). */
const COVERED = 0.95;

/** Part of a glass row (0–1) that is on no sent order yet. */
export function openGlassShare(row: { areaM2: number }, ordered: GlassRowCost | undefined): number {
  if (!ordered) return 1;
  if (!(row.areaM2 > 0) || ordered.area >= row.areaM2 * COVERED) return 0;
  return 1 - ordered.area / row.areaM2;
}

const DELIVERY = /משלוח|הובלה|מנוף|מכס|עמיל|אחסנה|שינוע|delivery|shipping|transport/i;
const LABOUR = /עבודה|התקנה|פירוק|labou?r|install/i;

export type QuoteExpense = { name: string; amount: number };

/**
 * Delivery and labour the customer pays for on the quotation are expenses of the job too, unless the job lists its
 * own expenses. Labour is left out when the windows already carry a labour cost.
 */
export function quoteExpenses(items: LineItem[], freeForm: FreeFormAddition[] | undefined, project: Pick<ProjectRecord, "extraCosts">, hasLabour: boolean): QuoteExpense[] {
  if (project.extraCosts.some((c) => c.amount > 0)) return [];
  const all = [
    ...(freeForm ?? []).map((f) => ({ name: f.name.trim(), amount: parseLooseNumber(f.price) * Math.max(0, parseLooseNumber(f.qty)) })),
    ...items.flatMap((it) => lineSubAddons(it).map((a) => ({ name: a.name.trim(), amount: parseLooseNumber(a.price) * lineQuantity(it) }))),
  ].filter((x) => x.amount > 0 && (DELIVERY.test(x.name) || (!hasLabour && LABOUR.test(x.name))));
  const byName = new Map<string, number>();
  for (const x of all) byName.set(x.name, (byName.get(x.name) ?? 0) + x.amount);
  return [...byName].map(([name, amount]) => ({ name, amount }));
}

export type CoveredBy = "boxes" | "frames";

/**
 * An expense typed by hand for something the job's pages now price themselves ("ארגזי אופן ארט" next to the box
 * order): it is not counted a second time, unless the user says it is on top.
 */
export function coveredBy(c: ExtraCost, costs: { boxes: number; frames: number }): CoveredBy | null {
  if (c.countAnyway || !(c.amount > 0)) return null;
  if (costs.boxes > 0 && /ארגז/.test(c.name)) return "boxes";
  if (costs.frames > 0 && /פריקסט|פרה\s*קאסט|משקופי?\s*עיוור/.test(c.name)) return "frames";
  return null;
}
