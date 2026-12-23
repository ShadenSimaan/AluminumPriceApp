import { describe, expect, it, beforeEach } from "vitest";
import { eklienDetails, applyEklienSettings, computeEklienQuote, defaultEklienConfig, DEFAULT_EKLIEN_DEFAULTS, type EklienLineConfig } from "../eklienPricing";
import { eklienCustomerCatalog, eklienOptions, eklienOptionsForSeries, eklienSelectedOptionIds, eklienSupplierSpec } from "../eklienOptions";
import { boxOrderRows, shutterOrderRows, blindRowsFromItems } from "../../production/boxShutterOrder";
import { DEFAULT_ROLLER_SHUTTERS, DEFAULT_SHUTTER_BOXES, boxShutterPhone, motorsForSupplier, normalizeShutterMotors } from "../shutterMotors";
import { newBlindFrameRow } from "../../production/blindFrame";
import type { LineItem } from "../../types";

const d = DEFAULT_EKLIEN_DEFAULTS;
const cfg = (patch: Partial<EklienLineConfig>): EklienLineConfig => ({ ...defaultEklienConfig("sliding_door", d), ...patch });

describe("EKLIEN options catalog", () => {
  beforeEach(() => applyEklienSettings(undefined));

  it("lists every option with a price, unit, series and source; only compatible ones per series", () => {
    const all = eklienOptions();
    expect(all.find((o) => o.id === "series:SLM2-118")?.usd).toBe(200);
    expect(all.find((o) => o.id === "ls:gu-2")).toMatchObject({ usd: 535, unit: "set", series: ["SLM2-118", "SLM3-182"] });
    expect(all.find((o) => o.id === "mech:hopo-AWR75")).toMatchObject({ usd: 95, unit: "sash", status: "required" });
    expect(all.find((o) => o.id === "mech:tilt-turn-AWR75")).toMatchObject({ usd: 0 });
    expect(all.find((o) => o.id === "mech:tilt-turn-AWR88")?.review).toBeTruthy();
    expect(all.find((o) => o.id === "mech:cmech-window-AWR75")?.review).toMatch(/הצעת מחיר/);
    expect(all.find((o) => o.id === "glass:ig-6-20-6")?.review).toMatch(/הסכם נפרד/);
    expect(all.find((o) => o.id === "screen:awr-door-roller")?.usd).toBe(147);
  });

  it("offers a sliding insect screen on the SLM doors, priced per screen and flagged until confirmed", () => {
    for (const id of ["SLM2-118", "SLM3-182"]) {
      expect(eklienOptionsForSeries(id).find((o) => o.id === `screen:${id}`)).toMatchObject({ nameHe: "רשת נגררת נגד חרקים", usd: 25, unit: "unit", status: "optional" });
    }
    const base = cfg({ seriesId: "SLM3-182", panels: 6 });
    const none = computeEklienQuote(base, 636, 245)!;
    const two = computeEklienQuote({ ...base, screens: 2 }, 636, 245)!;
    expect(Math.round((two.unitUsd - none.unitUsd) * 100) / 100).toBe(50);
    expect(none.confirm).toEqual([]);
    expect(two.confirm.some((c) => /רשת לדלתות SLM/.test(c))).toBe(true);
    expect(eklienSelectedOptionIds({ ...base, screens: 2 })).toContain("screen:SLM3-182");
    expect(eklienDetails({ ...base, screens: 2 })).toContain("2 × רשת נגררת נגד חרקים");
    expect(eklienSupplierSpec({ ...base, screens: 2 })).toContain("2 × sliding insect screen");
    applyEklienSettings({ prices: { confirmed: ["screen:sliding-door"], series: { "SLM3-182": { screenWindow: 60 } } } });
    const own = computeEklienQuote({ ...base, screens: 2 }, 636, 245)!;
    expect(Math.round((own.unitUsd - none.unitUsd) * 100) / 100).toBe(120);
    expect(own.confirm).toEqual([]);
  });

  it("flags quotation-only prices and the glass upgrade calculation for internal review", () => {
    const q = computeEklienQuote({ ...defaultEklienConfig("casement_window" as never, d), seriesId: "AWR75", operableSashes: 1, cmech: true, glassId: "triple" }, 120, 140)!;
    expect(q.confirm.some((c) => /CMECH|הצעת מחיר/.test(c))).toBe(true);
    expect(q.confirm.some((c) => /הפרש/.test(c))).toBe(true);
    applyEklienSettings({ prices: { confirmed: ["glass:upgrade", "extra:cmechWindow"] } });
    const q2 = computeEklienQuote({ ...defaultEklienConfig("casement_window" as never, d), seriesId: "AWR75", operableSashes: 1, cmech: true, glassId: "triple" }, 120, 140)!;
    expect(q2.confirm).toEqual([]);
  });

  it("charges a handle / accessory typed in the settings once, by its unit", () => {
    applyEklienSettings({
      customOptions: [{ id: "custom:h1", category: "handle", nameHe: "ידית שחורה", model: "HX-1", descriptionHe: "", benefitHe: "", usd: 12, unit: "sash", series: ["AWR75"], status: "optional", confirmed: true }],
    });
    const base = { ...defaultEklienConfig("casement_window" as never, d), seriesId: "AWR75", operableSashes: 2 };
    const without = computeEklienQuote(base, 120, 140)!;
    const withHandle = computeEklienQuote({ ...base, handleId: "custom:h1" }, 120, 140)!;
    expect(Math.round((withHandle.unitUsd - without.unitUsd) * 100) / 100).toBe(24);
    expect(eklienSupplierSpec({ ...base, handleId: "custom:h1" })).toMatch(/Handle: HX-1/);
  });

  it("builds the customer catalog once per item with its windows, and upgrades without unconfirmed prices", () => {
    const items = [
      { eklien: cfg({ liftSlide: true, liftSlideSet: "gu-2", glassOptions: ["lowE"] }), configuration: { reference: "W-13" } },
      { eklien: cfg({ glassOptions: ["lowE"] }), configuration: { reference: "W-14" } },
    ] as unknown as LineItem[];
    const { entries, upgrades } = eklienCustomerCatalog(items, d);
    const lowE = entries.find((e) => e.id === "gopt:lowE");
    expect(lowE?.windows).toEqual(["W-13", "W-14"]);
    expect(entries.filter((e) => e.id === "series:SLM2-118")).toHaveLength(1);
    expect(entries.find((e) => e.id === "ls:gu-2")?.windows).toEqual(["W-13"]);
    // no supplier cost in the customer entries
    expect(JSON.stringify(entries)).not.toMatch(/\$|usd/i);
    // upgrades: priced for the customer, never a price under review
    expect(upgrades.every((u) => u.price)).toBe(true);
    expect(upgrades.find((u) => u.id === "mech:cmech-sliding")).toBeUndefined();
    expect(upgrades.find((u) => u.id === "gopt:argon")?.price).toBe(`₪${Math.round(2 * 3.65 * 1.4)} למ״ר`);
  });

  it("selected ids follow the configuration (mechanism, screens, motors)", () => {
    const ids = eklienSelectedOptionIds({ ...defaultEklienConfig("hinged_door_single", d), seriesId: "AWR88", product: "door", operableSashes: 1, screens: 1, blinds: true, blindsMotors: 1 });
    expect(ids).toEqual(expect.arrayContaining(["series:AWR88", "mech:cmech-door-AWR88", "screen:awr-door-roller", "blinds:integrated", "motor:blinds"]));
  });
});

describe("boxes and shutters from the blind frames", () => {
  const frames = [newBlindFrameRow({ reference: "W-13", widthCm: 180, heightCm: 150, box: true, qty: 2 }), newBlindFrameRow({ reference: "W-14", widthCm: 80, heightCm: 100, box: true }), newBlindFrameRow({ reference: "W-15", widthCm: 90, heightCm: 100 })];

  it("box: width − 4.3 cm, height − 7 cm, ₪237 per metre, minimum 1 m", () => {
    const rows = boxOrderRows(frames, DEFAULT_SHUTTER_BOXES);
    expect(rows.map((r) => r.reference)).toEqual(["W-13", "W-14"]);
    expect(rows[0]).toMatchObject({ widthCm: 175.7, heightCm: 143, meters: 1.76, qty: 2 });
    expect(rows[0].total).toBeCloseTo(1.76 * 237 * 2, 2);
    expect(rows[1]).toMatchObject({ widthCm: 75.7, meters: 1, unitPrice: 237 });
  });

  it("shutter: width − 17 mm, height + 3 cm, ₪460 per m²", () => {
    const rows = shutterOrderRows(frames, DEFAULT_ROLLER_SHUTTERS);
    expect(rows[0]).toMatchObject({ reference: "W-13", widthCm: 178.3, heightCm: 153, areaM2: 2.73 });
    expect(rows[0].unitPrice).toBeCloseTo(2.73 * 460, 2);
  });

  it("blind frames copied from the windows keep the window number, once", () => {
    const items = [{ id: "a", widthCm: "120", heightCm: "140", qty: "1", unitPrice: "0", addons: [], subtotal: 0, profileName: "חלון עם תריס", configuration: { reference: "W-13" } }] as unknown as LineItem[];
    const rows = blindRowsFromItems(items, []);
    expect(rows[0]).toMatchObject({ lineId: "a", reference: "W-13", widthCm: 120, heightCm: 140, box: true });
    expect(blindRowsFromItems(items, rows)).toEqual([]);
  });

  it("a job's motor supplier brings its own price list", () => {
    const s = normalizeShutterMotors({ capacities: [{ maxKg: 20, price: 500 }], suppliers: [{ id: "g", name: "Graziani", capacities: [{ maxKg: 30, price: 410, model: "G30" }] }] });
    expect(motorsForSupplier(s, "g")).toMatchObject({ supplier: "Graziani", capacities: [{ maxKg: 30, price: 410, model: "G30" }] });
    expect(motorsForSupplier(s, undefined).capacities[0].price).toBe(500);
    expect(s.boxes.pricePerM).toBe(237);
  });

  it("box / shutter orders go to the supplier's own phone, else to the motor supplier of the same name", () => {
    const base = normalizeShutterMotors({ capacities: [{ maxKg: 20, price: 500 }], supplier: "אור תריס", supplierPhone: "050-0000001" });
    expect(boxShutterPhone(base, "shutters")).toBe("050-0000001");
    expect(boxShutterPhone(base, "boxes")).toBe(""); // Open Art is not the motor supplier
    expect(base.rollerShutters).not.toHaveProperty("phone"); // saved settings stay as they were until a phone is typed
    const own = normalizeShutterMotors({ ...base, rollerShutters: { ...base.rollerShutters, phone: "050-0000002" }, boxes: { ...base.boxes, phone: "050-0000003" } });
    expect(boxShutterPhone(own, "shutters")).toBe("050-0000002");
    expect(boxShutterPhone(own, "boxes")).toBe("050-0000003");
  });
});
