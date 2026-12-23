// ארגזים (Open Art) and תריסים (אור תריס) — two orders sized from the job's blind frames (משקופי עיוור), so the sizes
// are typed once (on the blind frames) and every row keeps the window number (W-13) of its blind frame.
//
// Box:     width = blind-frame width − 4.3 cm, height = blind-frame height − 7 cm; ₪237 per running metre of the
//          box width, at least 1 m per box.
// Shutter: width = blind-frame width − 17 mm, height = blind-frame (side) height + 3 cm; ₪460 per m².
// All the numbers are in the motor & shutter settings (ShutterMotorSettings.boxes / .rollerShutters).
import type { LineItem } from "../types";
import { isOpenAreaRate, lineQuantity, parseLooseNumber } from "../quote/pricing";
import type { RollerShutterSettings, ShutterBoxSettings } from "../quote/shutterMotors";
import { newBlindFrameRow, type BlindFrameRow } from "./blindFrame";
import { lineRef } from "./compute";

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export type BoxOrderRow = {
  id: string;
  no: number;
  /** Window number from the blind frame ("W-13"). */
  reference: string;
  location: string;
  frameWidthCm: number;
  frameHeightCm: number;
  widthCm: number;
  heightCm: number;
  qty: number;
  /** Charged metres per box (the width, at least the minimum). */
  meters: number;
  unitPrice: number;
  total: number;
};

export type ShutterOrderRow = Omit<BoxOrderRow, "meters"> & { areaM2: number };

/** Blind frames that carry a roller shutter (the ones ordered with a shutter box). */
export function shutterFrames(rows: BlindFrameRow[]): BlindFrameRow[] {
  return rows.filter((r) => r.box && r.widthCm > 0 && r.heightCm > 0 && r.qty > 0);
}

export function boxOrderRows(rows: BlindFrameRow[], s: ShutterBoxSettings): BoxOrderRow[] {
  return shutterFrames(rows).map((r, i) => {
    const widthCm = r1(Math.max(0, r.widthCm - s.widthDeductCm));
    const heightCm = r1(Math.max(0, r.heightCm - s.heightDeductCm));
    const meters = r2(Math.max(widthCm / 100, s.minM));
    const unitPrice = Math.round(meters * s.pricePerM * 100) / 100;
    return { id: r.id, no: i + 1, reference: r.reference, location: r.location, frameWidthCm: r.widthCm, frameHeightCm: r.heightCm, widthCm, heightCm, qty: r.qty, meters, unitPrice, total: r2(unitPrice * r.qty) };
  });
}

export function shutterOrderRows(rows: BlindFrameRow[], s: RollerShutterSettings): ShutterOrderRow[] {
  return shutterFrames(rows).map((r, i) => {
    const widthCm = r1(Math.max(0, r.widthCm - s.widthDeductMm / 10));
    const heightCm = r1(r.heightCm + s.heightAddCm);
    const areaM2 = r2((widthCm / 100) * (heightCm / 100));
    const unitPrice = Math.round(areaM2 * s.pricePerM2 * 100) / 100;
    return { id: r.id, no: i + 1, reference: r.reference, location: r.location, frameWidthCm: r.widthCm, frameHeightCm: r.heightCm, widthCm, heightCm, qty: r.qty, areaM2, unitPrice, total: r2(unitPrice * r.qty) };
  });
}

export const orderTotal = (rows: { total: number }[]) => r2(rows.reduce((s, r) => s + r.total, 0));

/** Whether a quote line has a roller shutter (its blind frame then gets a shutter box). */
function lineHasShutter(item: LineItem): boolean {
  if (item.configuration?.shading?.some((x) => x.type === "roller_shutter")) return true;
  return /תריס|ארגז/.test(`${item.profileName ?? ""} ${item.details ?? ""}`) || (item.addons ?? []).some((a) => a.checked && /מנוע/.test(a.name));
}

/**
 * Blind frames copied from the job's windows: the window number, location, size and quantity (a window with a
 * roller shutter gets the shutter box). Windows already copied (same line) are left out.
 */
export function blindRowsFromItems(items: LineItem[], existing: BlindFrameRow[]): BlindFrameRow[] {
  const taken = new Set(existing.map((r) => r.lineId).filter(Boolean));
  return items.flatMap((it, i) => {
    const w = parseLooseNumber(it.widthCm);
    const h = parseLooseNumber(it.heightCm);
    if (taken.has(it.id) || isOpenAreaRate(it) || w <= 0 || h <= 0) return [];
    return [newBlindFrameRow({ lineId: it.id, reference: lineRef(it, i), location: it.location ?? "", widthCm: w, heightCm: h, qty: Math.max(1, lineQuantity(it)), box: lineHasShutter(it) })];
  });
}
