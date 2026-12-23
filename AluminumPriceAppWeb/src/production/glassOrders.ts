// הזמנת זכוכית — orders to the glass factory. An order is created from an approved job (saved quotation):
// its glass rows (cut sizes, build-ups, quantities) are copied from the production calculation, so later
// changes to the quotation do not silently change an order that was already sent. Pure functions, no UI.
import type { AppState, Quote } from "../types";
import { customerName, quoteDisplayNumber } from "../quote/status";
import { effectiveCatalog, newProject } from "./catalog";
import { jobItems, type JobSource } from "./jobItems";
import { computeProject, quoteLike, type GlassRow } from "./compute";
import { buildCode, buildShort, buildText, buildThicknessMm, findGlassConfig, priceOfBuild } from "./glassRules";
import type { CostingSettings, GlassOrder, GlassOrderLine, GlassOrderStatus, GlassType, ProductionState } from "./types";

export const GLASS_ORDER_STATUS_LABELS: Record<GlassOrderStatus, string> = {
  draft: "טיוטה",
  sent: "נשלחה למפעל",
  confirmed: "אושרה ע״י המפעל",
  supplied: "סופקה",
  cancelled: "בוטלה",
};

export const GLASS_ORDER_STATUS_STYLES: Record<GlassOrderStatus, string> = {
  draft: "bg-slate-100 text-slate-700 border-slate-300",
  sent: "bg-sky-50 text-sky-800 border-sky-200",
  confirmed: "bg-indigo-50 text-indigo-800 border-indigo-200",
  supplied: "bg-emerald-50 text-emerald-800 border-emerald-200",
  cancelled: "bg-rose-50 text-rose-700 border-rose-200",
};

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function orderNumberText(o: Pick<GlassOrder, "number">): string {
  return `ז-${String(o.number).padStart(4, "0")}`;
}

/** The job's glass rows as the production page computes them now. */
export function jobGlassRows(state: Pick<AppState, "production" | "profiles">, quote: Quote): GlassRow[] {
  const settings = state.production.settings;
  const project = state.production.projects[quote.id] ?? newProject(quote.id, settings);
  return computeProject(quoteLike(quote), project, settings, effectiveCatalog(settings), state.profiles).glassRows;
}

export function linesFromRows(rows: GlassRow[], defaultTypeId: string): GlassOrderLine[] {
  return rows.map((r) => ({
    id: newId(),
    rowKey: r.key,
    reference: r.reference,
    location: r.location,
    series: r.series,
    openingLabel: r.openingLabel,
    widthMm: r.widthMm ?? 0,
    heightMm: r.heightMm ?? 0,
    qty: r.qty,
    build: r.build ?? { outer: { thickness: "4", typeId: r.glassTypeId || defaultTypeId } },
    notes: r.notes,
    ...(r.needsReview || !r.widthMm || !r.heightMm ? { needsReview: true } : {}),
  }));
}

/** New draft order for a job, numbered and added to the production state. */
export function createGlassOrder(
  state: Pick<AppState, "production" | "profiles" | "customers" | "quotes">,
  quoteId?: string,
  id: string = newId()
): { production: ProductionState; order: GlassOrder } {
  const prod = state.production;
  const quote = quoteId ? state.quotes.find((q) => q.id === quoteId) : undefined;
  const now = Date.now();
  const project = quote ? prod.projects[quote.id] : undefined;
  // The supplier named on the job, else the factory of the last order.
  const supplierName = project?.glassSupplier || prod.glassOrders[prod.glassOrders.length - 1]?.supplierName || prod.glassSuppliers[0]?.name || "";
  const supplier = prod.glassSuppliers.find((s) => s.name === supplierName);
  const order: GlassOrder = {
    id,
    number: prod.nextGlassOrderNumber,
    ...(quote ? { quoteId: quote.id } : {}),
    customerName: quote ? customerName(state.customers, quote.customerId) : "",
    site: "",
    ...(supplier ? { supplierId: supplier.id } : {}),
    supplierName,
    status: "draft",
    createdAt: now,
    updatedAt: now,
    supplierRef: "",
    delivery: "delivery",
    notes: project?.notes ?? "",
    lines: quote ? linesFromRows(jobGlassRows(state, quote), prod.settings.defaultGlassTypeId) : [],
  };
  return {
    production: { ...prod, glassOrders: [...prod.glassOrders, order], nextGlassOrderNumber: prod.nextGlassOrderNumber + 1 },
    order,
  };
}

export function lineAreaM2(l: Pick<GlassOrderLine, "widthMm" | "heightMm" | "qty">): number {
  return l.widthMm > 0 && l.heightMm > 0 ? (l.widthMm * l.heightMm * l.qty) / 1e6 : 0;
}

/**
 * Price per m² of an order line: the price agreed on the line, else the series' actual factory price for
 * its build-up, else the glass price list (panes + assembly + extras).
 */
export function linePrice(l: GlassOrderLine, settings: CostingSettings): { price: number; agreed: boolean; parts: string[] } {
  if (l.pricePerM2 && l.pricePerM2 > 0) return { price: l.pricePerM2, agreed: true, parts: ["מחיר מוסכם בשורה"] };
  const p = priceOfBuild(l.build, settings.glassPrices, settings.glassTypes, findGlassConfig(settings.glassConfigs, l.series));
  return { price: p.price, agreed: false, parts: p.parts };
}

export type OrderTotals = { units: number; area: number; cost: number; review: number };

export function orderTotals(o: GlassOrder, settings: CostingSettings): OrderTotals {
  let units = 0;
  let area = 0;
  let cost = 0;
  let review = 0;
  for (const l of o.lines) {
    const a = lineAreaM2(l);
    units += l.qty;
    area += a;
    cost += a * linePrice(l, settings).price;
    if (l.needsReview || !a) review++;
  }
  return { units, area, cost, review };
}

/** Units and area per build-up, so the factory sees each glass kind once. */
export type BuildTotal = { code: string; short: string; text: string; thickness: number; units: number; area: number };

export function orderByBuild(o: GlassOrder, types: Map<string, GlassType>): BuildTotal[] {
  const map = new Map<string, BuildTotal>();
  for (const l of o.lines) {
    const text = buildText(l.build, types);
    const hit = map.get(text) ?? { code: buildCode(l.build), short: buildShort(l.build, types), text, thickness: buildThicknessMm(l.build), units: 0, area: 0 };
    hit.units += l.qty;
    hit.area += lineAreaM2(l);
    map.set(text, hit);
  }
  return [...map.values()];
}

/** Short text for WhatsApp / e-mail; the full detail is in the attached PDF. */
export function orderMessage(o: GlassOrder, settings: CostingSettings, businessName: string): string {
  const types = new Map(settings.glassTypes.map((t) => [t.id, t]));
  const t = orderTotals(o, settings);
  const fmt = (n: number) => n.toLocaleString("he-IL", { maximumFractionDigits: 2 });
  const lines = [
    `שלום${o.supplierName ? ` ${o.supplierName}` : ""},`,
    `מצורפת הזמנת זכוכית ${orderNumberText(o)} מ${businessName}${o.customerName ? ` — פרויקט ${o.customerName}` : ""}.`,
    `${t.units} יחידות · ${fmt(t.area)} מ״ר.`,
    ...orderByBuild(o, types).map((b) => `• ${b.short} (${fmt(b.thickness)} מ״מ): ${b.units} יח׳, ${fmt(b.area)} מ״ר`),
    o.requiredBy ? `נדרש לאספקה עד ${new Date(o.requiredBy).toLocaleDateString("he-IL")}${o.delivery === "pickup" ? " (איסוף עצמי)" : o.site ? ` — אספקה ל${o.site}` : ""}.` : "",
    "פירוט המידות בקובץ ה-PDF המצורף. נא לאשר מחיר ומועד אספקה. תודה.",
  ];
  return lines.filter(Boolean).join("\n");
}

/** Label of the job an order belongs to ("הצעה 0012 · כהן"). */
export function orderJobLabel(o: GlassOrder, quotes: Quote[]): string {
  const q = o.quoteId ? quotes.find((x) => x.id === o.quoteId) : undefined;
  return q ? `הצעה ${quoteDisplayNumber(q)}${o.customerName ? ` · ${o.customerName}` : ""}` : o.customerName || "הזמנה ללא עבודה";
}

/** Orders made before every window had a name hold "פריט 6": shown and printed with the window's name (W-06). */
export function namedOrder(o: GlassOrder, items: Quote["items"], project: JobSource | undefined): GlassOrder {
  if (!o.lines.some((l) => l.rowKey && /^פריט \d+$/.test(l.reference))) return o;
  const names = new Map(jobItems(items, project).map((it) => [it.id, it.jobName]));
  return { ...o, lines: o.lines.map((l) => (l.rowKey && /^פריט \d+$/.test(l.reference) ? { ...l, reference: names.get(l.rowKey.split(":")[0]) ?? l.reference } : l)) };
}
