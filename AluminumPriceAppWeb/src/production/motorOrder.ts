// הזמנת מנועים — one row per quotation line with a ticked motor add-on: the shutter size, its weight
// (W × H × kg/m²), the motor capacity chosen from the supplier's list (Open Art) and its factory price. The
// workshop adds per row the cable side, the control and notes, or overrides the capacity / quantity.
import type { LineItem } from "../types";
import { lineQuantity } from "../quote/pricing";
import { isMotorAddon, pickMotor, shutterWeightKg, type ShutterMotorSettings } from "../quote/shutterMotors";
import { lineDimensionsMm, lineRef } from "./compute";
import { jobItems } from "./jobItems";
import type { ExtraSizeRow, ProjectRecord } from "./types";

export type MotorSide = "" | "right" | "left";
export type MotorControl = "" | "switch" | "remote" | "smart";

export const MOTOR_SIDE_LABELS: Record<MotorSide, string> = { "": "—", right: "ימין", left: "שמאל" };
export const MOTOR_CONTROL_LABELS: Record<MotorControl, string> = { "": "—", switch: "מפסק", remote: "שלט רחוק", smart: "חכם / WiFi" };

/** Per-row corrections on the motor order (ProjectRecord.motorEdits, by row key). */
export type MotorEdit = { side?: MotorSide; control?: MotorControl; note?: string; qty?: number; maxKg?: number; removed?: boolean };

export type MotorOrderRow = {
  key: string;
  /** 1-based number on the order. */
  no: number;
  lineId: string;
  reference: string;
  location: string;
  widthCm: number;
  heightCm: number;
  qty: number;
  weightKg: number;
  /** Capacity ordered (kg) — the sized one, or the one chosen by hand. */
  maxKg: number;
  model: string;
  /** Heavier than the largest motor and no capacity chosen by hand: price by hand. */
  overLimit: boolean;
  /** The capacity was chosen by hand. */
  manualCapacity: boolean;
  /** Factory price per motor; null when over the limit. */
  price: number | null;
  side: MotorSide;
  control: MotorControl;
  note: string;
  addonName: string;
  /** Added by hand (ProjectRecord.extraMotors id). */
  extraId?: string;
};

export function motorRowKey(lineId: string, addonId: string): string {
  return `${lineId}|${addonId}`;
}

/** Motor rows of a quotation (all, including removed ones when `withRemoved`). */
export function motorOrderRows(
  items: LineItem[],
  motors: ShutterMotorSettings,
  edits: Record<string, MotorEdit> = {},
  withRemoved = false,
  extra: ExtraSizeRow[] = []
): (MotorOrderRow & { removed: boolean })[] {
  const out: (MotorOrderRow & { removed: boolean })[] = [];
  const caps = [...motors.capacities].sort((a, b) => a.maxKg - b.maxKg);
  const push = (key: string, at: { lineId: string; reference: string; location: string; widthCm: number; heightCm: number; qty: number; addonName: string; extraId?: string }) => {
    const e = edits[key] ?? {};
    if (e.removed && !withRemoved) return;
    const { widthCm, heightCm } = at;
    const pick = pickMotor(widthCm, heightCm, motors);
    const chosen = e.maxKg != null ? caps.find((c) => c.maxKg === e.maxKg) : undefined;
    const cap = chosen ?? pick?.cap ?? caps[0];
    const overLimit = !chosen && Boolean(pick?.overLimit);
    out.push({
      ...at,
      key,
      no: 0,
      qty: e.qty ?? at.qty,
      weightKg: pick?.weightKg ?? (widthCm > 0 && heightCm > 0 ? shutterWeightKg(widthCm, heightCm, motors) : 0),
      maxKg: cap?.maxKg ?? 0,
      model: cap?.model ?? "",
      overLimit,
      manualCapacity: Boolean(chosen),
      price: overLimit || !cap ? null : cap.price,
      side: e.side ?? "",
      control: e.control ?? "",
      note: e.note ?? "",
      removed: Boolean(e.removed),
    });
  };
  items.forEach((item, index) => {
    const units = Math.max(0, lineQuantity(item));
    if (units <= 0) return;
    const { widthMm, heightMm } = lineDimensionsMm(item);
    for (const a of item.addons ?? []) {
      if (!a.checked || !isMotorAddon(a.name)) continue;
      push(motorRowKey(item.id, a.id), { lineId: item.id, reference: lineRef(item, index), location: item.location?.trim() ?? "", widthCm: widthMm / 10, heightCm: heightMm / 10, qty: units, addonName: a.name.trim() });
    }
  });
  for (const x of extra) push(`extra|${x.id}`, { lineId: "", reference: x.reference, location: x.location, widthCm: x.widthCm, heightCm: x.heightCm, qty: x.qty, addonName: "", extraId: x.id });
  let no = 0;
  for (const r of out) if (!r.removed) r.no = ++no;
  return out;
}

/** The motor rows of a job: the quotation's windows with a motor, then the ones added by hand. */
export const jobMotorRows = (items: LineItem[], motors: ShutterMotorSettings, project: Pick<ProjectRecord, "motorEdits" | "extraMotors" | "measurements" | "extraWindows">, withRemoved = false) =>
  motorOrderRows(jobItems(items, project), motors, project.motorEdits, withRemoved, project.extraMotors);

/** Motors per capacity, for the order summary. */
export function motorsByCapacity(rows: MotorOrderRow[]): { maxKg: number; model: string; qty: number; price: number | null }[] {
  const map = new Map<string, { maxKg: number; model: string; qty: number; price: number | null }>();
  for (const r of rows) {
    const k = r.overLimit ? "over" : String(r.maxKg);
    const e = map.get(k) ?? { maxKg: r.overLimit ? Infinity : r.maxKg, model: r.overLimit ? "" : r.model, qty: 0, price: r.price };
    e.qty += r.qty;
    map.set(k, e);
  }
  return [...map.values()].sort((a, b) => a.maxKg - b.maxKg);
}

export function motorOrderTotal(rows: MotorOrderRow[]): number {
  return rows.reduce((s, r) => s + (r.price ?? 0) * r.qty, 0);
}
