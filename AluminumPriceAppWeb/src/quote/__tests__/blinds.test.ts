import { describe, expect, it } from "vitest";
import type { LineItem } from "../../types";
import { lineBlinds, makerHasBlinds, normalizeBlindsRates, withBlinds, DEFAULT_BLINDS_RATES } from "../blinds";
import { lineTotal } from "../pricing";
import { isMotorAddon, normalizeShutterMotors } from "../shutterMotors";
import { withSubtotal } from "../windowLine";

const line = (patch: Partial<LineItem> = {}): LineItem => ({ id: "l", widthCm: "200", heightCm: "150", qty: "2", unitPrice: "2000", addons: [], subtotal: 0, ...patch });
let n = 0;
const id = () => `a${++n}`;

describe("צילון for Klil and Alumil windows", () => {
  it("adds the blind's price per m² of the window to every unit", () => {
    const manual = withBlinds(line(), "manual", DEFAULT_BLINDS_RATES, id);
    expect(lineBlinds(manual.addons)).toMatchObject({ name: "צילון ידני", price: "4500" });
    expect(lineTotal(manual)).toBe((3 * 2000 + 3 * 1500) * 2);
    const electric = withBlinds(manual, "electric", DEFAULT_BLINDS_RATES, id);
    expect(electric.addons).toHaveLength(1);
    expect(electric.addons[0].price).toBe("5400");
    expect(withBlinds(electric, undefined, DEFAULT_BLINDS_RATES, id).addons).toEqual([]);
  });

  it("follows the window size, except a price typed by hand", () => {
    const l = withBlinds(line(), "manual", DEFAULT_BLINDS_RATES, id);
    expect(withSubtotal({ ...l, widthCm: "100" })).toMatchObject({ subtotal: (1.5 * 2000 + 1.5 * 1500) * 2, addons: [{ price: "2250" }] });
    const typed = { ...l, widthCm: "100", addons: [{ ...l.addons[0], price: "999", priceManual: true }] };
    expect(withSubtotal(typed).addons[0].price).toBe("999");
  });

  it("is offered for Klil and Alumil only, and is never taken for a shutter motor", () => {
    expect(["mfr-klil", "mfr-alumil", "mfr-eklein", undefined].map(makerHasBlinds)).toEqual([true, true, false, false]);
    expect(isMotorAddon("צילון חשמלי")).toBe(false);
  });

  it("keeps edited prices and fills missing ones", () => {
    expect(normalizeBlindsRates({ manual: 1600 })).toEqual({ manual: 1600, electric: 1800 });
    expect(normalizeShutterMotors(undefined).blinds).toEqual({ manual: 1500, electric: 1800 });
  });
});
