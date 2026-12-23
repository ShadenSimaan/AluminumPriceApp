import { describe, expect, it } from "vitest";
import type { LineItem } from "../../types";
import { ruleLimits } from "../accessoryLibrary";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog, newProject, normalizeCostingSettings } from "../catalog";
import { CATALOG_RULES } from "../catalogRules";
import { CATALOG_TEMPLATES } from "../catalogTemplates";
import { computeProject } from "../compute";
import { evaluateFormula } from "../formula";
import { GRAZIANI_RULES } from "../graziani";
import { LIST_PRICES, LIST_PRICE_SOURCES } from "../priceLists";

const settings = () => structuredClone(DEFAULT_COSTING_SETTINGS);
const line = (profileName: string, w: number, h: number, extra: Partial<LineItem> = {}): LineItem =>
  ({ id: "a", profileName, widthCm: String(w), heightCm: String(h), qty: "1", unitPrice: "1000", addons: [], subtotal: 1000, ...extra }) as LineItem;
function run(item: LineItem, templateId?: string, s = settings()) {
  const project = newProject("q", s);
  if (templateId) project.lines.a = { templateId };
  return computeProject({ items: [item], taxPercentText: "18" }, project, s, effectiveCatalog(s));
}
const qty = (c: ReturnType<typeof run>, makat: string) => c.hardware.find((h) => h.makat === makat)?.qty ?? 0;

describe("hardware rules from the manufacturers' catalogues", () => {
  it("covers the series the Graziani catalog does not, with listed items and unique ids", () => {
    const covered = new Set(CATALOG_RULES.map((r) => `${r.series}|${r.opening}`));
    for (const k of ["5600|tilt_turn", "5600|casement", "5600|door", "5600|top_hung", "2600|door", "2600|sliding", "7600|sliding", "7600|door", "1600|sliding", "7500|sliding", "4400|door", "M9660|tilt_turn", "M9660|door", "S350|sliding"])
      expect(covered.has(k), k).toBe(true);
    const graziani = new Set(GRAZIANI_RULES.map((r) => `${r.series}|${r.opening}`));
    expect([...covered].filter((k) => graziani.has(k))).toEqual([]);
    expect(new Set(CATALOG_RULES.map((r) => r.id)).size).toBe(CATALOG_RULES.length);
    const ids = new Set(KLIL_CATALOG.accessories.map((a) => a.id));
    for (const r of CATALOG_RULES) if (r.accessoryId) expect(ids.has(r.accessoryId), r.id).toBe(true);
    // Only parts the price lists do not carry have no price.
    const unpriced = new Set(CATALOG_RULES.filter((r) => !r.accessoryId || LIST_PRICES[r.accessoryId] == null).map((r) => r.makat));
    expect([...unpriced].sort()).toEqual(["1249", "1629", "7339"]);
  });

  it("5600 tilt-turn: scissors by sash width, extra corner above 1200 mm, whole clamps", () => {
    const narrow = run(line("5600", 55, 110), "t111");
    expect([qty(narrow, "2023"), qty(narrow, "2024"), qty(narrow, "5326")]).toEqual([1, 0, 0]);
    const wide = run(line("5600", 90, 130), "t111");
    expect([qty(wide, "2023"), qty(wide, "2024"), qty(wide, "5326")]).toEqual([0, 1, 1]);
    // 4.4 m of frame, a clamp every 300 mm → 15 whole pieces.
    expect(wide.hardware.find((h) => h.makat === "5339")).toMatchObject({ qty: 15, basis: "item" });
    expect(wide.needs.some((n) => n.kind === "hardwareRules")).toBe(false);
  });

  it("the tilt-turn add-on switches the hardware and is not bought a second time", () => {
    const addon = { id: "x", name: "מנגנון דרי קיף", price: "100", checked: true };
    const plain = run(line("5600", 90, 130), "kc-5600-c1");
    expect([qty(plain, "5302"), qty(plain, "5322")]).toEqual([1, 0]);
    const tilt = run(line("5600", 90, 130, { addons: [addon] as unknown as LineItem["addons"] }), "kc-5600-c1");
    expect([qty(tilt, "5302"), qty(tilt, "5322")]).toEqual([0, 1]);
    expect(tilt.hardware.some((h) => h.fromQuote)).toBe(false);
  });

  it("door locks follow the division and second leaves add their parts", () => {
    const full = run(line("5600", 90, 220), "kc-5600-b22");
    expect([qty(full, "5378"), qty(full, "5372")]).toEqual([1, 0]);
    const two = run(line("M9660", 180, 220), "at-m9660-p124");
    expect([qty(two, "3601100009"), qty(two, "3001968213")]).toEqual([6, 1]);
  });

  it("joins saved settings once, only for series without rules, and repairs the lost glass ranges", () => {
    const own = { id: "mine", series: "5600", opening: "door", makat: "X", name: "שלי", supplier: "", basis: "item", qty: 1, verified: true };
    const saved = GRAZIANI_RULES.map(({ glassMm: _g, ...r }) => r);
    const s = normalizeCostingSettings({ hardwareRulesVersion: 2, hardwareRules: [...saved, own] });
    expect(s.hardwareRules.filter((r) => r.series === "5600" && r.opening === "door").map((r) => r.id)).toEqual(["mine"]);
    expect(s.hardwareRules.some((r) => r.id === "k5600-tilt_turn-5322")).toBe(true);
    expect(s.hardwareRules.find((r) => r.id === "g1700-rub14")?.glassMm).toEqual([12, 16]);
    const again = normalizeCostingSettings(JSON.parse(JSON.stringify({ ...s, hardwareRules: s.hardwareRules.filter((r) => r.id !== "k5600-tilt_turn-5322") })));
    expect(again.hardwareRules.some((r) => r.id === "k5600-tilt_turn-5322")).toBe(false);
    // Size limits survive saving.
    expect(again.hardwareRules.find((r) => r.id === "k5600-tilt_turn-2023")?.when).toEqual({ sashW: [0, 554] });
    expect(ruleLimits({ when: { sashW: [0, 554] } })).toBe("רוחב כנף עד 554 מ״מ");
  });

  it("wheels sold in sets of four are priced per wheel", () => {
    expect(LIST_PRICES["gz-27-1635"]).toBeCloseTo(35.41);
    expect(LIST_PRICE_SOURCES["gz-27-1635"]).toContain("סט 4");
  });
});

describe("cutting templates from the manufacturers' catalogues", () => {
  const catalog = effectiveCatalog(settings());

  it("every part exists and every length is positive for a normal opening", () => {
    const vars = { L: 2400, H: 2200, H1: 600, H2: 1600 };
    for (const t of CATALOG_TEMPLATES) {
      expect(catalog.templateById.get(t.id), t.id).toBeTruthy();
      expect(t.notes).toContain("עמ׳");
      for (const p of t.parts) {
        expect(catalog.profiles.get(p.profileId), `${t.id} ${p.profileId}`).toBeTruthy();
        expect(evaluateFormula(p.eq, vars), `${t.id} ${p.label}`).toBeGreaterThan(0);
      }
      for (const g of t.glass) expect(evaluateFormula(g.eqW, vars)! * evaluateFormula(g.eqH, vars)!).toBeGreaterThan(0);
    }
  });

  it("1600 with a screen (catalogue p. 5) and M9660 tilt-turn (p. 83) give the printed sizes, rounded down", () => {
    const w = run(line("1600", 180, 130), "kc-1600-b5").lines[0];
    expect(w.glass[0]).toMatchObject({ widthMm: 854, heightMm: 1211, qty: 2 });
    const m = run(line("M9660", 90, 130), "at-m9660-p83").lines[0];
    expect(m.glass[0]).toMatchObject({ widthMm: 730, heightMm: 1130, qty: 1 });
  });

  it("a door drawn without divisions gets the undivided template, so H1–H3 are not asked", () => {
    const c = run(line("5600 דלת ציר", 90, 220));
    expect(c.needs.some((n) => n.kind === "lineVar")).toBe(false);
  });

  it("lock rods of the tilt-turn windows by sash size", () => {
    const rods = (w: number, h: number) => run(line("5600", w, h), "t111").lines[0].issues.filter((i) => i.level === "error").length;
    expect([rods(45, 60), rods(55, 110), rods(90, 130), rods(130, 220)]).toEqual([0, 0, 0, 0]);
  });
});
