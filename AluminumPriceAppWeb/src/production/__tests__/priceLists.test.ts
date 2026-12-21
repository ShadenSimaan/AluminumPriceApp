import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog } from "../catalog";
import { LIST_PRICES, LIST_PRICE_SOURCES, PRICE_LIST_ACCESSORIES, accessoryPrice, usesListPrice } from "../priceLists";

const byId = (id: string) => effectiveCatalog(DEFAULT_COSTING_SETTINGS).accessoryById.get(id);

describe("supplier price lists", () => {
  it("adds the Klil and Alumil items to the accessory library with their photos", () => {
    const klil = PRICE_LIST_ACCESSORIES.filter((a) => a.supplier === "קליל");
    const alumil = PRICE_LIST_ACCESSORIES.filter((a) => a.supplier === "Alumil");
    expect(klil.length).toBeGreaterThan(1000);
    expect(alumil.length).toBeGreaterThan(400);
    expect(byId("pl-a-S650-3113160406")?.name).toContain("S650");
    for (const a of PRICE_LIST_ACCESSORIES) if (a.image) expect(existsSync(join(__dirname, "../../../public", a.image)), a.image).toBe(true);
  });

  it("prices the matching item already in the catalog by its Klil makat (colour variants in the notes)", () => {
    // a1 = Alumin-Packer 7300 "סגר שקוע לנעילה רב נקודתית", Klil makat 1080 → list codes 108000 / 108030 / 108036.
    expect(LIST_PRICES.a1).toBeCloseTo(266.71);
    const lock = PRICE_LIST_ACCESSORIES.find((a) => a.id === "pl-k-7500-1080");
    expect(lock?.notes).toContain("108036 שחור");
  });

  it("uses the list price only while the user has no price of their own", () => {
    const id = "pl-a-S650-3113160406";
    expect(accessoryPrice(DEFAULT_COSTING_SETTINGS, id)).toBe(36.5);
    expect(usesListPrice(DEFAULT_COSTING_SETTINGS, id)).toBe(true);
    const own = { ...DEFAULT_COSTING_SETTINGS, accessoryPrices: { [id]: 30 } };
    expect(accessoryPrice(own, id)).toBe(30);
    expect(usesListPrice(own, id)).toBe(false);
  });

  it("prices Graziani items sold under a Klil code, but not a different item with the same number", () => {
    // Graziani 220200 "אטם זיגוג פנים 2 מ״מ" = Klil 220201 (250 in a roll).
    expect(LIST_PRICES["gz-10-220200"]).toBeCloseTo(1.91);
    expect(LIST_PRICE_SOURCES["gz-10-220200"]).toContain("220201");
    // Graziani 1602 is a tilt handle; Klil 1602 is a wheel set: no price.
    const handle = effectiveCatalog(DEFAULT_COSTING_SETTINGS).accessories.find((a) => a.supplier === "גרציאני" && a.makat === "1602");
    if (handle) expect(LIST_PRICES[handle.id]).toBeUndefined();
  });

  it("leaves out dies, templates, paints and milling machines", () => {
    const names = PRICE_LIST_ACCESSORIES.map((a) => a.name).join("\n");
    expect(names).not.toMatch(/מבלט|ארוסול|כרסום/);
  });
});
