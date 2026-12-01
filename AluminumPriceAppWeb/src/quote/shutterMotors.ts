/* eslint-disable @typescript-eslint/no-explicit-any -- saved settings are untyped JSON */
// Roller-shutter motors sized by the window: the shutter's weight (width × (height + roll) × slat weight) picks
// the smallest motor class that lifts it with a safety margin, and the motor add-on on the quotation line is
// priced from that class — Somfy / Nice (European) or economy (Chinese) motors.
//
// Sources (Dec 2026): motor class by weight — Israeli Somfy dealers list 10 Nm up to 20 kg, 20 Nm up to 40 kg,
// 30 Nm up to 60 kg, 40 Nm up to 80 kg (17 rpm, Ø45–50 tube); Rademacher's selection aid uses 4 kg/m² for an
// aluminium slat. Prices — trade list of economy motors ₪294.5 / ₪323 / ₪361 (10 / 20 / 30 Nm); Somfy retail
// about ₪600–700 (≤20 kg) and ₪750–850 (≤40 kg), ₪1,200–2,000 for heavy motors (alumi.co.il, trisimhashmalim.co.il).
// The sale prices are anchored to the business' own add-on prices (Somfy/Nice ₪800, Chinese ₪400 for a typical
// 20 Nm window). All values are editable in the catalog.

export type MotorBrand = "premium" | "economy";

export type MotorClass = {
  nm: number;
  /** Shutter weight the motor lifts (kg). */
  maxKg: number;
  tubeMm: number;
  /** Matching models, for the order. */
  somfy: string;
  nice: string;
  /** ₪ before VAT: purchase cost and the add-on price on the quotation. */
  premium: { cost: number; sale: number };
  economy: { cost: number; sale: number };
};

export type SlatType = { id: string; name: string; kgPerM2: number };

export type ShutterMotorSettings = {
  /** Selected slat (weight per m²). */
  slatId: string;
  slats: SlatType[];
  /** Shutter height added to the window for the roll and the box (cm). */
  rollAllowanceCm: number;
  /** Weight × this must not exceed the motor's maxKg. */
  safetyFactor: number;
  classes: MotorClass[];
  /** false = market estimates, not yet checked with the motor supplier. */
  verified: boolean;
};

export const DEFAULT_SHUTTER_MOTORS: ShutterMotorSettings = {
  slatId: "light39",
  slats: [
    { id: "light39", name: "תריס אור — שלב אלומיניום מוקצף 39 מ״מ", kgPerM2: 3.5 },
    { id: "foam55", name: "שלב אלומיניום מוקצף 55 מ״מ", kgPerM2: 4.5 },
    { id: "extruded", name: "שלב אלומיניום משוך / ביטחון", kgPerM2: 9 },
  ],
  rollAllowanceCm: 25,
  safetyFactor: 1.15,
  classes: [
    { nm: 10, maxKg: 20, tubeMm: 50, somfy: "LT50 10/17", nice: "Era M 10/17", premium: { cost: 450, sale: 700 }, economy: { cost: 295, sale: 350 } },
    { nm: 20, maxKg: 40, tubeMm: 50, somfy: "LT50 20/17", nice: "Era M 20/17", premium: { cost: 520, sale: 800 }, economy: { cost: 323, sale: 400 } },
    { nm: 30, maxKg: 60, tubeMm: 50, somfy: "LT50 30/17", nice: "Era M 30/17", premium: { cost: 600, sale: 900 }, economy: { cost: 361, sale: 450 } },
    { nm: 40, maxKg: 80, tubeMm: 50, somfy: "LT50 40/17", nice: "Era M 40/17", premium: { cost: 700, sale: 1050 }, economy: { cost: 420, sale: 520 } },
    { nm: 50, maxKg: 100, tubeMm: 60, somfy: "LT50 50/12", nice: "Era M 50/12", premium: { cost: 850, sale: 1250 }, economy: { cost: 480, sale: 600 } },
    { nm: 80, maxKg: 160, tubeMm: 70, somfy: "LT60 80/17", nice: "Era L 80/17", premium: { cost: 1100, sale: 1600 }, economy: { cost: 600, sale: 750 } },
  ],
  verified: false,
};

/** Which motor family an add-on is ("מנוע חשמלי סומפי/נייס" → premium, "מנוע סיני" → economy); null = not a motor. */
export function motorBrandOf(addonName: string): MotorBrand | null {
  if (!/מנוע|motor/i.test(addonName)) return null;
  if (/סיני|סין|china|chinese|זול|כלכלי/i.test(addonName)) return "economy";
  return "premium";
}

export function shutterWeightKg(widthCm: number, heightCm: number, s: ShutterMotorSettings): number {
  const slat = s.slats.find((x) => x.id === s.slatId) ?? s.slats[0];
  const area = (Math.max(0, widthCm) / 100) * ((Math.max(0, heightCm) + s.rollAllowanceCm) / 100);
  return Math.round(area * (slat?.kgPerM2 ?? 4) * 10) / 10;
}

export type MotorPick = {
  cls: MotorClass;
  weightKg: number;
  /** Heavier than the largest class: split the shutter or use an industrial motor. */
  overLimit: boolean;
};

export function pickMotor(widthCm: number, heightCm: number, s: ShutterMotorSettings): MotorPick | null {
  if (!(widthCm > 0) || !(heightCm > 0) || !s.classes.length) return null;
  const weightKg = shutterWeightKg(widthCm, heightCm, s);
  const need = weightKg * s.safetyFactor;
  const sorted = [...s.classes].sort((a, b) => a.maxKg - b.maxKg);
  const cls = sorted.find((c) => c.maxKg >= need) ?? sorted[sorted.length - 1];
  return { cls, weightKg, overLimit: cls.maxKg < need };
}

export type SizedMotor = MotorPick & { brand: MotorBrand; sale: number; cost: number; label: string };

/** The motor an add-on stands for on a window of this size; null when the add-on is not a motor or no size. */
export function sizedMotor(addonName: string, widthCm: number, heightCm: number, s: ShutterMotorSettings): SizedMotor | null {
  const brand = motorBrandOf(addonName);
  if (!brand) return null;
  const pick = pickMotor(widthCm, heightCm, s);
  if (!pick) return null;
  const p = pick.cls[brand];
  const model = brand === "premium" ? `${pick.cls.somfy} / ${pick.cls.nice}` : `${pick.cls.nm}Nm Ø${pick.cls.tubeMm}`;
  return {
    ...pick,
    brand,
    sale: p.sale,
    cost: p.cost,
    label: `${pick.cls.nm}Nm · ${model} · תריס ~${pick.weightKg} ק״ג${pick.overLimit ? " · מעל טווח המנועים — לפצל" : ""}`,
  };
}

const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() && isFinite(Number(v)) ? Number(v) : d);

export function normalizeShutterMotors(raw: unknown): ShutterMotorSettings {
  const d = DEFAULT_SHUTTER_MOTORS;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const classes = Array.isArray(r.classes)
    ? (r.classes as Record<string, any>[])
        .filter((c) => c && num(c.nm, 0) > 0)
        .map((c) => ({
          nm: num(c.nm, 0),
          maxKg: num(c.maxKg, 0),
          tubeMm: num(c.tubeMm, 50),
          somfy: typeof c.somfy === "string" ? c.somfy : "",
          nice: typeof c.nice === "string" ? c.nice : "",
          premium: { cost: num(c.premium?.cost, 0), sale: num(c.premium?.sale, 0) },
          economy: { cost: num(c.economy?.cost, 0), sale: num(c.economy?.sale, 0) },
        }))
    : [];
  const slats = Array.isArray(r.slats)
    ? (r.slats as Record<string, any>[]).filter((x) => x && typeof x.id === "string").map((x) => ({ id: x.id, name: String(x.name ?? ""), kgPerM2: num(x.kgPerM2, 4) }))
    : [];
  return {
    slatId: typeof r.slatId === "string" ? r.slatId : d.slatId,
    slats: slats.length ? slats : structuredClone(d.slats),
    rollAllowanceCm: num(r.rollAllowanceCm, d.rollAllowanceCm),
    safetyFactor: num(r.safetyFactor, d.safetyFactor) || d.safetyFactor,
    classes: classes.length ? classes : structuredClone(d.classes),
    verified: r.verified === true,
  };
}
