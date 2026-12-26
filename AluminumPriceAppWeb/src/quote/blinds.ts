// צילון for Klil and Alumil windows: a manual or an electric blind, priced per m² of the window (width × height) before
// VAT, like the profiles. It is an add-on of the line whose price follows the size. (EKLIEN blinds have their own
// price list, in the EKLIEN picker.)
import type { Addon, LineItem } from "../types";
import { parseLooseNumber, roundMoney } from "./pricing";

export type BlindsKind = "manual" | "electric";
/** ₪ per m² of the window, before VAT. */
export type BlindsRates = Record<BlindsKind, number>;

export const DEFAULT_BLINDS_RATES: BlindsRates = { manual: 1500, electric: 1800 };
// No "מנוע" in the name: add-ons named so are priced and ordered as shutter motors.
export const BLINDS_NAMES: Record<BlindsKind, string> = { manual: "צילון ידני", electric: "צילון חשמלי" };

const MAKERS = new Set(["mfr-klil", "mfr-alumil"]);
export const makerHasBlinds = (manufacturerId: string | undefined): boolean => !!manufacturerId && MAKERS.has(manufacturerId);

export function normalizeBlindsRates(raw: unknown): BlindsRates {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<BlindsKind, unknown>>;
  const rate = (k: BlindsKind) => (typeof r[k] === "number" && isFinite(r[k]) && r[k] >= 0 ? r[k] : DEFAULT_BLINDS_RATES[k]);
  return { manual: rate("manual"), electric: rate("electric") };
}

export const blindsPrice = (rate: number, widthCm: string | undefined, heightCm: string | undefined): number =>
  roundMoney((Math.max(0, parseLooseNumber(widthCm)) * Math.max(0, parseLooseNumber(heightCm)) * rate) / 10000);

export const lineBlinds = (addons: Addon[] | undefined): Addon | undefined => (addons ?? []).find((a) => a.blinds && a.checked);

/** The line with this blind (one at most), or with none. */
export function withBlinds<T extends Pick<LineItem, "addons" | "widthCm" | "heightCm">>(line: T, kind: BlindsKind | undefined, rates: BlindsRates, newId: () => string): T {
  const addons = line.addons.filter((a) => !a.blinds);
  if (!kind) return { ...line, addons };
  const ratePerM2 = rates[kind];
  return {
    ...line,
    addons: [...addons, { id: newId(), name: BLINDS_NAMES[kind], price: String(blindsPrice(ratePerM2, line.widthCm, line.heightCm)), checked: true, blinds: kind, ratePerM2 }],
  };
}

/** Prices per m² (the blind, a glass upgrade) for the line's present size (a price typed by hand stays). Same line when nothing changes. */
export function withBlindsPriced<T extends Partial<Pick<LineItem, "addons" | "widthCm" | "heightCm">>>(line: T): T {
  let changed = false;
  const addons = (line.addons ?? []).map((a) => {
    if (a.ratePerM2 == null || a.priceManual) return a;
    const price = String(blindsPrice(a.ratePerM2, line.widthCm, line.heightCm));
    if (price === a.price) return a;
    changed = true;
    return { ...a, price };
  });
  return changed ? { ...line, addons } : line;
}
