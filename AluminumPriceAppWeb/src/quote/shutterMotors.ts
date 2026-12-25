/* eslint-disable @typescript-eslint/no-explicit-any -- saved settings are untyped JSON */
// Electric roller-shutter motors, sized by the shutter and priced from the אור תריס price list.
//
// Weight = width (m) × height (m) × 15 kg/m². The smallest motor whose lifting capacity carries that weight is
// chosen and its factory price is used once per motor; the customer price is that price + a markup per motor
// (set in the catalog). A shutter heavier than the largest motor (240 kg) is flagged for manual pricing.
// Prices are the אור תריס list (Dec 2026), before VAT; all values are editable.

import type { Addon } from "../types";
import { DEFAULT_BLINDS_RATES, normalizeBlindsRates, type BlindsRates } from "./blinds";
import type { ProfileSpec } from "./profileSpec";

/** What the motor needs from a price profile. */
type ProfileLike = { name: string; spec?: Pick<ProfileSpec, "shutter" | "category"> };

export type MotorCapacity = {
  /** Shutter weight the motor lifts (kg). */
  maxKg: number;
  /** Factory price per motor (₪, before VAT). */
  price: number;
  /** Supplier's model / catalog number, printed on the order (optional). */
  model: string;
};

export type ShutterMotorSettings = {
  /** Motor supplier, printed on the order. */
  supplier: string;
  /** Shutter weight per m² of window (width × height). */
  kgPerM2: number;
  capacities: MotorCapacity[];
  /** ₪ added to the factory price of every motor for the customer price. */
  markup: number;
  /** A line whose price profile has a roller shutter gets the motor add-on ticked when the profile is chosen. */
  autoAdd: boolean;
  /** Name of the add-on created when no motor add-on exists in the settings. */
  addonName: string;
  /** Order contact at the supplier. */
  supplierPhone: string;
  supplierEmail: string;
  /** false = not yet checked against the supplier's current list. */
  verified: boolean;
  /** Other motor suppliers, each with its own products and prices (a job chooses its motor supplier). */
  suppliers: MotorSupplier[];
  /** ארגזי תריס (Open Art), sized from the blind frames. */
  boxes: ShutterBoxSettings;
  /** תריסי גלילה (אור תריס), sized from the blind frames. */
  rollerShutters: RollerShutterSettings;
  /** צילון of Klil / Alumil windows, ₪ per m² for the customer. */
  blinds: BlindsRates;
};

/** A motor supplier besides the main price list above. Empty `capacities` = no price list yet (priced by hand). */
export type MotorSupplier = { id: string; name: string; capacities: MotorCapacity[]; phone: string; email: string };

/** Shutter boxes: width = blind-frame width − widthDeductCm, height = blind-frame height − heightDeductCm; priced per running metre of the width (at least minM per box). */
export type ShutterBoxSettings = { supplier: string; pricePerM: number; minM: number; widthDeductCm: number; heightDeductCm: number; phone?: string };

/** Roller shutters: width = blind-frame width − widthDeductMm, height = blind-frame (side) height + heightAddCm; priced per m². */
export type RollerShutterSettings = { supplier: string; pricePerM2: number; widthDeductMm: number; heightAddCm: number; phone?: string };

export const DEFAULT_MOTOR_SUPPLIERS: MotorSupplier[] = [
  { id: "graziani", name: "גריציאני (Graziani)", capacities: [], phone: "", email: "" },
];

export const DEFAULT_SHUTTER_BOXES: ShutterBoxSettings = { supplier: "Open Art", pricePerM: 237, minM: 1, widthDeductCm: 4.3, heightDeductCm: 7 };
export const DEFAULT_ROLLER_SHUTTERS: RollerShutterSettings = { supplier: "אור תריס", pricePerM2: 460, widthDeductMm: 17, heightAddCm: 3 };

/** WhatsApp phone of the box / shutter supplier: its own, else the phone of the motor supplier with the same name (אור תריס). */
export function boxShutterPhone(s: ShutterMotorSettings, which: "boxes" | "shutters"): string {
  const { supplier, phone } = which === "boxes" ? s.boxes : s.rollerShutters;
  if (phone?.trim()) return phone.trim();
  const key = (x: string) => x.trim().toLocaleLowerCase("he");
  return [{ name: s.supplier, phone: s.supplierPhone }, ...s.suppliers].find((x) => key(x.name) === key(supplier) && x.phone.trim())?.phone.trim() ?? "";
}

/** The motor settings a job orders with: the main list, or one of the other suppliers' (id from the job). */
export function motorsForSupplier(s: ShutterMotorSettings, supplierId: string | undefined): ShutterMotorSettings {
  const x = supplierId ? s.suppliers.find((m) => m.id === supplierId) : undefined;
  return x ? { ...s, supplier: x.name, capacities: x.capacities, supplierPhone: x.phone, supplierEmail: x.email } : s;
}

export const OPEN_ART_CAPACITIES: MotorCapacity[] = [
  { maxKg: 16, price: 517, model: "" },
  { maxKg: 20, price: 558, model: "" },
  { maxKg: 30, price: 622, model: "" },
  { maxKg: 40, price: 695, model: "" },
  { maxKg: 50, price: 760, model: "" },
  { maxKg: 60, price: 816, model: "" },
  { maxKg: 70, price: 877, model: "" },
  { maxKg: 80, price: 946, model: "" },
  { maxKg: 110, price: 1123, model: "" },
  { maxKg: 140, price: 1282, model: "" },
  { maxKg: 170, price: 1439, model: "" },
  { maxKg: 200, price: 1814, model: "" },
  { maxKg: 240, price: 1999, model: "" },
];

export const DEFAULT_SHUTTER_MOTORS: ShutterMotorSettings = {
  supplier: "אור תריס",
  kgPerM2: 15,
  capacities: OPEN_ART_CAPACITIES,
  markup: 0,
  autoAdd: true,
  addonName: "מנוע חשמלי לתריס",
  supplierPhone: "",
  supplierEmail: "",
  verified: true,
  suppliers: DEFAULT_MOTOR_SUPPLIERS,
  boxes: DEFAULT_SHUTTER_BOXES,
  rollerShutters: DEFAULT_ROLLER_SHUTTERS,
  blinds: DEFAULT_BLINDS_RATES,
};

/** An add-on that stands for a shutter motor ("מנוע חשמלי סומפי/נייס", "מנוע סיני"…). */
export function isMotorAddon(addonName: string): boolean {
  return /מנוע|motor/i.test(addonName);
}

/** Shutter weight in kg (one decimal): width (m) × height (m) × kg/m². */
export function shutterWeightKg(widthCm: number, heightCm: number, s: Pick<ShutterMotorSettings, "kgPerM2">): number {
  const kg = (Math.max(0, widthCm) / 100) * (Math.max(0, heightCm) / 100) * s.kgPerM2;
  return Math.round(kg * 10) / 10;
}

export type MotorPick = {
  /** The chosen capacity; the largest one when the shutter is heavier than every motor. */
  cap: MotorCapacity;
  weightKg: number;
  /** Heavier than the largest motor: price by hand (split the shutter or a special motor). */
  overLimit: boolean;
};

export function pickMotor(widthCm: number, heightCm: number, s: ShutterMotorSettings): MotorPick | null {
  if (!(widthCm > 0) || !(heightCm > 0) || !s.capacities.length) return null;
  const weightKg = shutterWeightKg(widthCm, heightCm, s);
  const sorted = [...s.capacities].sort((a, b) => a.maxKg - b.maxKg);
  const cap = sorted.find((c) => c.maxKg >= weightKg);
  return cap ? { cap, weightKg, overLimit: false } : { cap: sorted[sorted.length - 1], weightKg, overLimit: true };
}

export type SizedMotor = MotorPick & {
  /** Factory price; null when over the limit (manual pricing). */
  cost: number | null;
  /** Customer price = factory price + markup; null when over the limit. */
  sale: number | null;
  label: string;
};

export function motorLabel(p: MotorPick): string {
  return p.overLimit ? `תריס ~${p.weightKg} ק״ג — מעל ${p.cap.maxKg} ק״ג, לתמחור ידני` : `מנוע ${p.cap.maxKg} ק״ג · תריס ~${p.weightKg} ק״ג`;
}

/** The motor an add-on stands for on a window of this size; null when the add-on is not a motor or there is no size. */
export function sizedMotor(addonName: string, widthCm: number, heightCm: number, s: ShutterMotorSettings): SizedMotor | null {
  if (!isMotorAddon(addonName)) return null;
  const pick = pickMotor(widthCm, heightCm, s);
  if (!pick) return null;
  const cost = pick.overLimit ? null : pick.cap.price;
  return { ...pick, cost, sale: cost == null ? null : cost + (s.markup || 0), label: motorLabel(pick) };
}

/** Whether a price profile is sold with a roller shutter that can be motorised (תריס אור, ארגז תריס). */
export function profileHasRollerShutter(profile: ProfileLike | undefined): boolean {
  if (!profile) return false;
  const spec = profile.spec;
  if (spec) return spec.shutter === "roller" || spec.shutter === "unspecified" || spec.category === "shutter_box";
  return /תריס\s*(אור|גלילה|חשמלי)|ארגז/.test(profile.name);
}

/**
 * Ticks the motor add-on on a line whose profile has a roller shutter (when `autoAdd` is on and no motor is ticked):
 * the motor add-on from the settings (a non-"סיני" one first), or a line add-on named `addonName` when there is none.
 * The price follows the window size (see QuotePage); returns the same array when nothing changes.
 */
export function withAutoMotor(addons: Addon[], globalAddons: Addon[], profile: ProfileLike | undefined, widthCm: number, heightCm: number, s: ShutterMotorSettings, newId: () => string): Addon[] {
  if (!s.autoAdd || !profileHasRollerShutter(profile)) return addons;
  if (addons.some((a) => a.checked && isMotorAddon(a.name))) return addons;
  const motors = globalAddons.filter((a) => isMotorAddon(a.name));
  const preferred = motors.find((a) => !/סיני|כלכלי/.test(a.name)) ?? motors[0];
  const sized = sizedMotor(preferred?.name ?? s.addonName, widthCm, heightCm, s);
  const priced = sized?.sale != null ? { price: String(sized.sale), sizedNote: sized.label } : sized ? { sizedNote: sized.label } : {};
  if (preferred) {
    const current = addons.find((a) => a.id === preferred.id || a.name === preferred.name);
    const next: Addon = { ...(current ?? preferred), ...(current?.priceManual ? {} : priced), id: preferred.id, name: preferred.name, checked: true };
    return [...addons.filter((a) => a.id !== preferred.id && a.name !== preferred.name), next];
  }
  return [...addons, { id: newId(), name: s.addonName, price: priced.price ?? "0", checked: true, custom: true, autoMotor: true, ...(priced.sizedNote ? { sizedNote: priced.sizedNote } : {}) }];
}

const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() && isFinite(Number(v)) ? Number(v) : d);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase("he") === b.trim().toLocaleLowerCase("he");
/** The main supplier listed a second time among the others. */
const twin = (list: MotorSupplier[], main: string) => list.find((x) => sameName(x.name, main));
/** One entry per supplier: the second listing of the main one goes, unless it has a price list of its own. */
const withoutMain = (list: MotorSupplier[], main: string) => list.filter((x) => !sameName(x.name, main) || x.capacities.length > 0);

/** Reads saved settings; the earlier torque-class model (no `capacities`) is replaced by the אור תריס list. */
export function normalizeShutterMotors(raw: unknown): ShutterMotorSettings {
  const d = DEFAULT_SHUTTER_MOTORS;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(r.capacities)) return { ...structuredClone(d), blinds: normalizeBlindsRates(r.blinds) };
  const caps = (raw: unknown) =>
    (Array.isArray(raw) ? (raw as Record<string, any>[]) : [])
      .filter((c) => c && num(c.maxKg, 0) > 0)
      .map((c) => ({ maxKg: num(c.maxKg, 0), price: num(c.price, 0), model: str(c.model) }))
      .sort((a, b) => a.maxKg - b.maxKg);
  const capacities = caps(r.capacities);
  const suppliers: MotorSupplier[] = Array.isArray(r.suppliers)
    ? (r.suppliers as Record<string, any>[])
        .filter((x) => x && typeof x.id === "string")
        .map((x) => ({ id: x.id, name: str(x.name), capacities: caps(x.capacities), phone: str(x.phone), email: str(x.email) }))
    : structuredClone(DEFAULT_MOTOR_SUPPLIERS);
  const b = (r.boxes && typeof r.boxes === "object" ? r.boxes : {}) as Record<string, unknown>;
  const rs = (r.rollerShutters && typeof r.rollerShutters === "object" ? r.rollerShutters : {}) as Record<string, unknown>;
  const db = DEFAULT_SHUTTER_BOXES;
  const dr = DEFAULT_ROLLER_SHUTTERS;
  const supplier = (str(r.supplier, d.supplier) || d.supplier).replace(/^open\s*art$/i, d.supplier);
  return {
    // The motor price list is אור תריס's (it was mislabelled Open Art, who make the boxes).
    supplier,
    kgPerM2: num(r.kgPerM2, d.kgPerM2) || d.kgPerM2,
    capacities: capacities.length ? capacities : structuredClone(d.capacities),
    markup: num(r.markup, 0),
    autoAdd: r.autoAdd !== false,
    addonName: str(r.addonName, d.addonName) || d.addonName,
    supplierPhone: str(r.supplierPhone) || twin(suppliers, supplier)?.phone || "",
    supplierEmail: str(r.supplierEmail) || twin(suppliers, supplier)?.email || "",
    verified: r.verified !== false,
    suppliers: withoutMain(suppliers, supplier),
    boxes: {
      supplier: str(b.supplier, db.supplier) || db.supplier,
      pricePerM: num(b.pricePerM, db.pricePerM),
      minM: num(b.minM, db.minM),
      widthDeductCm: num(b.widthDeductCm, db.widthDeductCm),
      heightDeductCm: num(b.heightDeductCm, db.heightDeductCm),
      ...(str(b.phone) ? { phone: str(b.phone) } : {}),
    },
    blinds: normalizeBlindsRates(r.blinds),
    rollerShutters: {
      supplier: str(rs.supplier, dr.supplier) || dr.supplier,
      pricePerM2: num(rs.pricePerM2, dr.pricePerM2),
      widthDeductMm: num(rs.widthDeductMm, dr.widthDeductMm),
      heightAddCm: num(rs.heightAddCm, dr.heightAddCm),
      ...(str(rs.phone) ? { phone: str(rs.phone) } : {}),
    },
  };
}
