// הזמנת פריקסטים — the sub-frames fixed in the wall opening before the window or door goes in: width × height, how
// many, and with a bottom sill (4 sides) or without (3 sides — a door). The user types the sizes or copies them from
// the job's items. (Older orders could also give a shutter box on top — a T — which still draws and prints; a shutter
// box now belongs to a blind frame, see blindFrame.ts.)
// The order shows running metres (the outline of the shape) and, with a price per metre, the cost.
import type { LineItem } from "../types";
import { isOpenAreaRate, lineQuantity, parseLooseNumber } from "../quote/pricing";
import { lineRef } from "./compute";
import { blindTotals, emptyBlindSpec, normalizeBlindRows, normalizeBlindSpec, type BlindFrameRow, type BlindFrameSpec } from "./blindFrame";

export type PreframeSides = 4 | 3;

export type PreframeRow = {
  id: string;
  /** Quote line the size was copied from; unset = typed by hand. */
  lineId?: string;
  reference: string;
  location: string;
  /** Window part (the bottom of the T), in cm (outside). */
  widthCm: number;
  heightCm: number;
  /** Shutter box part (the top of the T), in cm; 0 = no shutter box (a plain rectangle). */
  shutterWidthCm: number;
  shutterHeightCm: number;
  /** Wall thickness at the opening, in cm (the pre-frame's depth); 0 = not given. */
  wallThicknessCm: number;
  qty: number;
  sides: PreframeSides;
  note: string;
};

export type PreframeOrder = {
  rows: PreframeRow[];
  supplier: string;
  /** Phone typed on the order before suppliers moved to ספקים; still used when the supplier has none there. */
  supplierPhone: string;
  /** Material / profile of the pre-frame (e.g. פח מגולוון 1.5 מ״מ). */
  material: string;
  notes: string;
  /** Purchase price per running metre (before VAT); 0 = not priced. */
  pricePerM: number;
  /** משקופי עיוור ordered with the pre-frames (see blindFrame.ts). */
  blindRows: BlindFrameRow[];
  /** Profile sizes typed once for all the blind frames of the order. */
  blindSpec: BlindFrameSpec;
  /** Price per running metre of blind frame (before VAT); 0 = not priced. */
  blindPricePerM: number;
};

export const SIDES_LABELS: Record<PreframeSides, string> = { 4: "עם סף תחתון", 3: "בלי סף תחתון — דלת" };

export function emptyPreframeOrder(): PreframeOrder {
  return { rows: [], supplier: "", supplierPhone: "", material: "", notes: "", pricePerM: 0, blindRows: [], blindSpec: emptyBlindSpec(), blindPricePerM: 0 };
}


export function newPreframeRow(patch: Partial<PreframeRow> = {}): PreframeRow {
  return { id: crypto.randomUUID(), reference: "", location: "", widthCm: 0, heightCm: 0, shutterWidthCm: 0, shutterHeightCm: 0, wallThicknessCm: 0, qty: 1, sides: 4, note: "", ...patch };
}

export const hasShutter = (r: Pick<PreframeRow, "shutterWidthCm" | "shutterHeightCm">) => r.shutterWidthCm > 0 && r.shutterHeightCm > 0;

/** Overall height of the pre-frame (shutter box + window). */
export const totalHeightCm = (r: PreframeRow) => r.heightCm + (hasShutter(r) ? r.shutterHeightCm : 0);

/**
 * Running metres of one row (all pieces): the outline of the shape. With a shutter box the horizontal edges add up
 * to twice the wider part (top + the two shoulders + bottom) and the vertical ones to twice the full height;
 * 3 sides leaves out the window's bottom edge.
 */
export function rowMeters(r: PreframeRow): number {
  const shutter = hasShutter(r);
  const wide = shutter ? Math.max(r.shutterWidthCm, r.widthCm) : r.widthCm;
  const outline = 2 * wide + 2 * totalHeightCm(r) - (r.sides === 3 ? r.widthCm : 0);
  return (outline / 100) * r.qty;
}

export type ShapePoint = { x: number; y: number };

/**
 * The pre-frame's outline in cm, y pointing down, origin at the top-left of the bounding box. The shutter box and
 * the window are centred on each other. `bottom` is the window's bottom edge (left open on a 3-sided pre-frame).
 */
export function preframeShape(r: PreframeRow): {
  width: number;
  height: number;
  outline: ShapePoint[];
  bottom: [ShapePoint, ShapePoint];
  shutter?: { x: number; width: number; height: number };
  window: { x: number; y: number; width: number; height: number };
} {
  const shutter = hasShutter(r);
  const sw = shutter ? r.shutterWidthCm : 0;
  const sh = shutter ? r.shutterHeightCm : 0;
  const width = Math.max(sw, r.widthCm);
  const height = sh + r.heightCm;
  const sx = (width - sw) / 2;
  const wx = (width - r.widthCm) / 2;
  const outline: ShapePoint[] = shutter
    ? [
        { x: sx, y: 0 },
        { x: sx + sw, y: 0 },
        { x: sx + sw, y: sh },
        { x: wx + r.widthCm, y: sh },
        { x: wx + r.widthCm, y: height },
        { x: wx, y: height },
        { x: wx, y: sh },
        { x: sx, y: sh },
      ]
    : [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height },
      ];
  return {
    width,
    height,
    outline,
    bottom: [{ x: wx + r.widthCm, y: height }, { x: wx, y: height }],
    ...(shutter ? { shutter: { x: sx, width: sw, height: sh } } : {}),
    window: { x: wx, y: sh, width: r.widthCm, height: r.heightCm },
  };
}

export function preframeTotals(order: PreframeOrder): { pieces: number; meters: number; cost: number } {
  const valid = order.rows.filter((r) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0);
  const pieces = valid.reduce((s, r) => s + r.qty, 0);
  const meters = valid.reduce((s, r) => s + rowMeters(r), 0);
  return { pieces, meters, cost: meters * (order.pricePerM || 0) };
}

/** "3 פריקסטים (29 מ׳ רץ) · 2 משקופי עיוור (14 מ׳ רץ)" — both kinds of the order; `pieces` = both together. */
export function preframeOrderSummary(order: PreframeOrder): { text: string; pieces: number } {
  const p = preframeTotals(order);
  const b = blindTotals(order.blindRows, order.blindPricePerM, order.blindSpec);
  const m = (v: number) => (Math.round(v * 10) / 10).toString();
  const parts = [p.pieces ? `${p.pieces} פריקסטים (${m(p.meters)} מ׳ רץ)` : "", b.pieces ? `${b.pieces} משקופי עיוור (${m(b.meters)} מ׳ רץ)` : ""].filter(Boolean);
  return { text: parts.join(" · "), pieces: p.pieces + b.pieces };
}

/** One row per quote line with a size (area-rate lines have none), using the line's size as a starting point; lines already copied are left out. */
export function rowsFromItems(items: LineItem[], existing: Pick<PreframeRow, "lineId">[] = []): PreframeRow[] {
  const taken = new Set(existing.map((r) => r.lineId).filter(Boolean));
  return items.flatMap((it, i) => {
    const w = parseLooseNumber(it.widthCm);
    const h = parseLooseNumber(it.heightCm);
    if (taken.has(it.id) || isOpenAreaRate(it) || w <= 0 || h <= 0) return [];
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
                shutterWidthCm: n(x.shutterWidthCm),
                shutterHeightCm: n(x.shutterHeightCm),
                wallThicknessCm: n(x.wallThicknessCm),
                qty: n(x.qty, 1),
                sides: (Number(x.sides) === 3 ? 3 : 4) as PreframeSides,
                note: s(x.note),
              },
            ]
          : []
      )
    : [];
  return {
    rows,
    supplier: s(r.supplier),
    supplierPhone: s(r.supplierPhone),
    material: s(r.material),
    notes: s(r.notes),
    pricePerM: n(r.pricePerM),
    blindRows: normalizeBlindRows(r.blindRows),
    blindSpec: normalizeBlindSpec(r.blindSpec),
    blindPricePerM: n(r.blindPricePerM),
  };
}
