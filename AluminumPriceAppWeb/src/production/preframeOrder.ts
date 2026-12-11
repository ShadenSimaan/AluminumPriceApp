// הזמנת פריקסטים — the sub-frames fixed in the wall opening before the window or door goes in. The user types each
// pre-frame's width × height (or copies the sizes from the job's items and adjusts them), how many, and whether it
// has 4 sides or 3 (no bottom — doors / thresholds). The order shows running metres and, with a price per metre, the cost.
import type { LineItem } from "../types";
import { isOpenAreaRate, lineQuantity, parseLooseNumber } from "../quote/pricing";
import { lineRef } from "./compute";

export type PreframeSides = 4 | 3;

export type PreframeRow = {
  id: string;
  /** Quote line the size was copied from; unset = typed by hand. */
  lineId?: string;
  reference: string;
  location: string;
  /** Pre-frame size in cm (outside). */
  widthCm: number;
  heightCm: number;
  qty: number;
  sides: PreframeSides;
  note: string;
};

export type PreframeOrder = {
  rows: PreframeRow[];
  supplier: string;
  /** Material / profile of the pre-frame (e.g. פח מגולוון 1.5 מ״מ). */
  material: string;
  notes: string;
  /** Purchase price per running metre (before VAT); 0 = not priced. */
  pricePerM: number;
};

export const SIDES_LABELS: Record<PreframeSides, string> = { 4: "4 צדדים", 3: "3 צדדים (ללא תחתון)" };

export function emptyPreframeOrder(): PreframeOrder {
  return { rows: [], supplier: "", material: "", notes: "", pricePerM: 0 };
}

export function newPreframeRow(patch: Partial<PreframeRow> = {}): PreframeRow {
  return { id: crypto.randomUUID(), reference: "", location: "", widthCm: 0, heightCm: 0, qty: 1, sides: 4, note: "", ...patch };
}

/** Running metres of one row (all pieces). */
export function rowMeters(r: PreframeRow): number {
  const widths = r.sides === 3 ? 1 : 2;
  return ((widths * r.widthCm + 2 * r.heightCm) / 100) * r.qty;
}

export function preframeTotals(order: PreframeOrder): { pieces: number; meters: number; cost: number } {
  const valid = order.rows.filter((r) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0);
  const pieces = valid.reduce((s, r) => s + r.qty, 0);
  const meters = valid.reduce((s, r) => s + rowMeters(r), 0);
  return { pieces, meters, cost: meters * (order.pricePerM || 0) };
}

/** One row per quote line with a size (area-rate lines have none), using the line's size as a starting point. */
export function rowsFromItems(items: LineItem[]): PreframeRow[] {
  return items.flatMap((it, i) => {
    const w = parseLooseNumber(it.widthCm);
    const h = parseLooseNumber(it.heightCm);
    if (isOpenAreaRate(it) || w <= 0 || h <= 0) return [];
    return [newPreframeRow({ lineId: it.id, reference: lineRef(it, i), location: it.location ?? "", widthCm: w, heightCm: h, qty: Math.max(1, lineQuantity(it)) })];
  });
}

export function normalizePreframeOrder(raw: unknown): PreframeOrder {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown, d = 0) => (isFinite(Number(v)) && v !== "" && v != null ? Number(v) : d);
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const rows = Array.isArray(r.rows)
    ? r.rows.flatMap((x: any) =>
        x && typeof x.id === "string"
          ? [
              {
                id: x.id,
                ...(typeof x.lineId === "string" ? { lineId: x.lineId } : {}),
                reference: s(x.reference),
                location: s(x.location),
                widthCm: n(x.widthCm),
                heightCm: n(x.heightCm),
                qty: n(x.qty, 1),
                sides: (Number(x.sides) === 3 ? 3 : 4) as PreframeSides,
                note: s(x.note),
              },
            ]
          : []
      )
    : [];
  return { rows, supplier: s(r.supplier), material: s(r.material), notes: s(r.notes), pricePerM: n(r.pricePerM) };
}
