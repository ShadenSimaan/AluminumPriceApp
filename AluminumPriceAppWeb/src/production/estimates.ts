// Estimated prices for the cost calculation when a price or measurement is missing.
// A missing value is never counted as ₪0: the engine uses an estimate, and every estimate is listed
// with what was missing, the value used, its basis and how uncertain it is.
// Your own prices from the production price list (מחירון ייצור) always win over these defaults.
import type { GlassType, OpeningKind } from "./types";

export type CostCategory = "aluminum" | "glass" | "hardware" | "shutters" | "screens" | "labor";

export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  aluminum: "אלומיניום",
  glass: "זכוכית",
  hardware: "פרזול",
  shutters: "תריסים",
  screens: "רשתות",
  labor: "ייצור והתקנה",
};

export type Confidence = "medium" | "low";

export const CONFIDENCE_LABELS: Record<Confidence, string> = { medium: "בינונית", low: "נמוכה" };

export type CostEstimate = {
  category: CostCategory;
  /** Line it belongs to; undefined for project-level rows (consolidated hardware). */
  lineId?: string;
  reference?: string;
  /** Estimated amount in ₪ before VAT. */
  amount: number;
  /** What is missing / uncertain. */
  what: string;
  /** The value used and where it comes from. */
  basis: string;
  confidence: Confidence;
};

/**
 * Typical Israeli workshop purchase prices (₪ before VAT, 2026). Used only when the price list has no value;
 * when other series / glass types in the price list do have prices, their average is used instead.
 */
export const ESTIMATE_RATES = {
  /** Painted aluminium profiles, ₪/kg. */
  kgPrice: 48,
  /** Typical window profile weight, g/m. */
  profileWeightGm: 900,
  /** Aluminium per m² of opening for a window without a cutting template (frame + sashes), kg/m². */
  aluminumKgPerM2: 9,
  /** Share of the opening that is glass. */
  glassShareOfOpening: 0.8,
  glassPerM2: { insulated: 260, laminated: 200, tempered: 170, plain: 110 },
  /** Hardware per sash by opening type, ₪. */
  hardwarePerSash: { sliding: 120, casement: 320, tilt_turn: 450, top_hung: 250, door: 650, fixed: 0 } as Record<OpeningKind, number>,
  /** One hardware item with no price, ₪/unit; gaskets and brushes, ₪/m. */
  hardwareItem: 40,
  hardwarePerMetre: 12,
  shutter: { m2: 480, width_m: 650, height_m: 650, unit: 1600 } as Record<string, number>,
  screen: { m2: 160, unit: 280 } as Record<string, number>,
  /** Manufacturing + installation. */
  laborPerM2: 280,
  laborMinPerUnit: 350,
};

const fmt = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });
export const ils0 = (n: number) => `₪${fmt.format(n)}`;

/** kg price for a series: the average of the series that do have a price, else the default. */
export function estimatedKgPrice(kgPriceBySeries: Record<string, number | null | undefined>): { price: number; basis: string } {
  const known = Object.values(kgPriceBySeries).filter((v): v is number => typeof v === "number" && v > 0);
  if (known.length) {
    const avg = known.reduce((a, b) => a + b, 0) / known.length;
    return { price: avg, basis: `ממוצע מחירי הק״ג של ${known.length} סדרות אחרות במחירון (${ils0(avg)}/ק״ג)` };
  }
  return { price: ESTIMATE_RATES.kgPrice, basis: `מחיר שוק משוער לאלומיניום צבוע ${ils0(ESTIMATE_RATES.kgPrice)}/ק״ג` };
}

function glassClass(name: string): keyof typeof ESTIMATE_RATES.glassPerM2 {
  if (/בידודית|דו.?שכבתי|תרמי|\d+\s*\+\s*\d+\s*\+\s*\d+|IGU|double/i.test(name)) return "insulated";
  if (/שכבתית|רבודה|טריפלקס|\d+\s*\+\s*\d+|laminated/i.test(name)) return "laminated";
  if (/מחוסמת|tempered/i.test(name)) return "tempered";
  return "plain";
}

const GLASS_CLASS_LABEL = { insulated: "זכוכית בידודית", laminated: "זכוכית שכבתית", tempered: "זכוכית מחוסמת", plain: "זכוכית רגילה" };

/** ₪/m² for a glass type without a price: priced types of the same kind, else the typical market price. */
export function estimatedGlassPrice(type: Pick<GlassType, "name">, all: GlassType[]): { price: number; basis: string } {
  const cls = glassClass(type.name);
  const same = all.filter((g) => g.pricePerM2 > 0 && glassClass(g.name) === cls);
  if (same.length) {
    const avg = same.reduce((s, g) => s + g.pricePerM2, 0) / same.length;
    return { price: avg, basis: `לפי מחיר ${same.map((g) => g.name).join(", ")} במחירון (${ils0(avg)}/מ״ר)` };
  }
  const price = ESTIMATE_RATES.glassPerM2[cls];
  return { price, basis: `מחיר שוק משוער ל${GLASS_CLASS_LABEL[cls]} ${ils0(price)}/מ״ר` };
}
