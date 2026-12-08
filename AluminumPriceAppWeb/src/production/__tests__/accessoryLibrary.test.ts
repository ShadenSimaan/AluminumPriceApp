import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog, normalizeCostingSettings } from "../catalog";
import { accessoryCategory, accessoryRules, deleteCustomAccessory, ruleTemplates, saveAccessoryEdit } from "../accessoryLibrary";
import type { AccessoryDef, HardwareRule } from "../types";

const fresh = () => structuredClone(DEFAULT_COSTING_SETTINGS);
const rule = (p: Partial<HardwareRule>): HardwareRule => ({ id: "r1", series: "4500", opening: "casement", makat: "", name: "", supplier: "", basis: "sash", qty: 2, verified: true, ...p });

describe("accessory library", () => {
  it("groups items by the earliest keyword in the name", () => {
    expect(accessoryCategory({ name: "גלגל כפול לכנף" })).toBe("גלגלים ומובילים");
    expect(accessoryCategory({ name: "ידית לחלון ציר" })).toBe("ידיות");
    expect(accessoryCategory({ name: "אטם צורתי" })).toBe("אטמים, גומיות ומברשות");
    expect(accessoryCategory({ name: "משהו", category: "שלי" })).toBe("שלי");
  });

  it("finds the windows and doors a rule adds the item to", () => {
    const t = KLIL_CATALOG.templates.find((x) => x.series === "4300")!;
    expect(ruleTemplates({ series: "4300", opening: "any" }, KLIL_CATALOG.templates)).toContain(t);
    expect(ruleTemplates({ series: "1700", opening: "any" }, KLIL_CATALOG.templates)).not.toContain(t);
  });

  it("adds a custom item with its price and rules, and deletes them together", () => {
    const a: AccessoryDef = { id: "ca-1", series: "4500", makat: "X9", name: "ציר בדיקה", supplier: "גרציאני", unit: "יח׳", image: "data:image/png;base64,AA" };
    const s = saveAccessoryEdit(fresh(), a, undefined, 12.5, [rule({ id: "r-new" })]);
    expect(s.accessoryPrices["ca-1"]).toBe(12.5);
    const linked = accessoryRules(s.hardwareRules).get("ca-1")!;
    expect(linked).toHaveLength(1);
    expect(linked[0]).toMatchObject({ makat: "X9", name: "ציר בדיקה", supplier: "גרציאני", accessoryId: "ca-1" });
    const loaded = normalizeCostingSettings(JSON.parse(JSON.stringify(s)));
    expect(loaded.customAccessories[0].image).toBe("data:image/png;base64,AA");
    const gone = deleteCustomAccessory(loaded, "ca-1");
    expect(gone.customAccessories).toHaveLength(0);
    expect(gone.accessoryPrices["ca-1"]).toBeUndefined();
    expect(gone.hardwareRules.some((r) => r.accessoryId === "ca-1")).toBe(false);
  });

  it("keeps only changed fields of a catalog item, and its existing rules in place", () => {
    const s0 = fresh();
    const base = effectiveCatalog(s0).accessories.find((a) => s0.hardwareRules.some((r) => r.accessoryId === a.id))!;
    const before = s0.hardwareRules.filter((r) => r.accessoryId === base.id);
    const s = saveAccessoryEdit(s0, { ...base, name: "שם חדש", notes: "הערה", hidden: true }, base, 3, before.map((r) => ({ ...r, qty: 7 })));
    expect(s.accessoryOverrides[base.id]).toEqual({ name: "שם חדש", notes: "הערה", hidden: true });
    expect(s.hardwareRules).toHaveLength(s0.hardwareRules.length);
    expect(s.hardwareRules.filter((r) => r.accessoryId === base.id).every((r) => r.qty === 7)).toBe(true);
    const loaded = normalizeCostingSettings(JSON.parse(JSON.stringify(s)));
    expect(effectiveCatalog(loaded).accessoryById.get(base.id)).toMatchObject({ name: "שם חדש", hidden: true, makat: base.makat });
    expect(saveAccessoryEdit(s, base, base, 3, before).accessoryOverrides[base.id]).toBeUndefined();
  });
});
