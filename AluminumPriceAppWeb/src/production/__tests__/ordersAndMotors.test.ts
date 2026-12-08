import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog, newProject } from "../catalog";
import { computeProject } from "../compute";
import { scanCatalog, isNonAluminum } from "../catalogScan";
import { profileOrderRows, rowKg, supplierGroup } from "../profileOrder";
import { buildHardwareOrderPdf, buildProfileOrderPdf, profileOrderCsv } from "../pdf/productionPdfs";
import { linkCatalog } from "../catalog";
import { DEFAULT_SHUTTER_MOTORS, isMotorAddon, normalizeShutterMotors, pickMotor, profileHasRollerShutter, shutterWeightKg, sizedMotor, withAutoMotor } from "../../quote/shutterMotors";
import { analyzeProfileName, linkProduction } from "../../quote/profileSpec";
import type { LineItem } from "../../types";

const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
globalThis.fetch = (async () => new Response(font)) as typeof fetch;

const line = (over: Partial<LineItem>): LineItem =>
  ({ id: "l1", widthCm: "176", heightCm: "173", qty: "1", unitPrice: "1800", addons: [], subtotal: 0, profileName: "7300 חלון הזזה", seriesRefs: ["7300"], ...over }) as LineItem;

describe("shutter motors sized by the window (Open Art)", () => {
  const s = DEFAULT_SHUTTER_MOTORS;
  it("weighs the shutter as W × H × 15 kg/m² and picks the smallest motor that carries it", () => {
    // 2.0 m × 1.8 m × 15 = 54 kg → the 60 kg motor at ₪816.
    expect(shutterWeightKg(200, 180, s)).toBe(54);
    const p = pickMotor(200, 180, s)!;
    expect(p.cap).toMatchObject({ maxKg: 60, price: 816 });
    expect(p.overLimit).toBe(false);
    // 1 m × 1 m × 15 = 15 kg → 16 kg; 2 × 1.4 × 15 = 42 kg → 50 kg; 2 × (4/3) × 15 = 40 kg → exactly the 40 kg motor.
    expect(pickMotor(100, 100, s)!.cap.maxKg).toBe(16);
    expect(pickMotor(200, 140, s)!.cap.maxKg).toBe(50);
    expect(pickMotor(200, 133.33, s)!.cap.maxKg).toBe(40);
    expect(pickMotor(400, 400, s)!.cap.maxKg).toBe(240);
  });
  it("flags a shutter over 240 kg for manual pricing", () => {
    const m = sizedMotor("מנוע חשמלי", 450, 400, s)!;
    expect(m.weightKg).toBe(270);
    expect(m.overLimit).toBe(true);
    expect(m.cost).toBeNull();
    expect(m.sale).toBeNull();
    expect(m.label).toContain("לתמחור ידני");
  });
  it("adds the markup per motor to the customer price", () => {
    const withMarkup = { ...s, markup: 100 };
    const m = sizedMotor("מנוע חשמלי סומפי/נייס", 200, 180, withMarkup)!;
    expect(m.cost).toBe(816);
    expect(m.sale).toBe(916);
    expect(isMotorAddon("מנוע סיני")).toBe(true);
    expect(isMotorAddon("מנגנון דריי קיפ")).toBe(false);
    expect(sizedMotor("מנגנון דריי קיפ", 200, 180, s)).toBeNull();
  });
  it("ticks the motor add-on automatically on a roller-shutter profile", () => {
    const global = [
      { id: "a1", name: "מנוע חשמלי סמפי/נייס", price: "800", checked: false },
      { id: "a2", name: "מנוע סיני", price: "300", checked: false },
    ];
    const shutter = { name: "7300 חלון הזזה — זכוכית, רשת ותריס אור", spec: analyzeProfileName("7300 זכוכית ורשת ותריס אור") };
    const plain = { name: "7300 חלון הזזה", spec: analyzeProfileName("7300 חלון הזזה זכוכית") };
    expect(profileHasRollerShutter(shutter)).toBe(true);
    expect(profileHasRollerShutter(plain)).toBe(false);
    const out = withAutoMotor([], global, shutter, 200, 180, { ...s, markup: 100 }, () => "new");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "a1", checked: true, price: "916" });
    // Already has a motor ticked, setting off, or no shutter: unchanged.
    expect(withAutoMotor(out, global, shutter, 200, 180, s, () => "new")).toBe(out);
    expect(withAutoMotor([], global, shutter, 200, 180, { ...s, autoAdd: false }, () => "new")).toEqual([]);
    expect(withAutoMotor([], global, plain, 200, 180, s, () => "new")).toEqual([]);
    // No motor add-on in the settings: a line add-on is created.
    const created = withAutoMotor([], [], shutter, 200, 180, s, () => "new");
    expect(created[0]).toMatchObject({ id: "new", name: s.addonName, price: "816", checked: true, custom: true, autoMotor: true });
  });
  it("replaces the old torque-class settings with the Open Art list", () => {
    const old = { slatId: "light39", classes: [{ nm: 10, maxKg: 20 }], safetyFactor: 1.15 };
    expect(normalizeShutterMotors(old)).toEqual(DEFAULT_SHUTTER_MOTORS);
    const saved = normalizeShutterMotors({ ...DEFAULT_SHUTTER_MOTORS, markup: 120, autoAdd: false });
    expect(saved.markup).toBe(120);
    expect(saved.autoAdd).toBe(false);
  });
});

describe("aluminium in whole bars and the profile order", () => {
  const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
  const catalog = effectiveCatalog(settings);
  const quote = { items: [line({ id: "a" }), line({ id: "b", widthCm: "120", heightCm: "100", qty: "2" })], freeFormAdditions: [], taxPercentText: "18", discountPercentText: "", discountMode: "percent" as const, discountFinalText: "" };
  const result = computeProject(quote, newProject("q", settings), settings, catalog);

  it("charges each line its share of the whole bars, waste included", () => {
    const sumLines = result.lines.reduce((s, l) => s + l.aluminumCost, 0);
    expect(sumLines).toBeCloseTo(result.costs.aluminum, 4);
    for (const l of result.lines) {
      expect(l.aluminumBoughtKg).toBeGreaterThan(l.aluminumNetKg);
      expect(l.aluminumCost).toBeGreaterThan(l.aluminumNetCost);
    }
    const bars = result.groups.reduce((s, g) => s + g.plan.bars.length, 0);
    expect(result.lines.reduce((s, l) => s + l.aluminumBars, 0)).toBeCloseTo(bars, 6);
    const g = result.groups[0];
    expect(g.barKg).toBeCloseTo((g.stockMm * g.weightGm) / 1e6, 6);
  });

  it("orders whole bars per makat, split by supplier, with corrections", () => {
    const project = newProject("q", settings);
    const rows = profileOrderRows(result, project);
    expect(rows.every((r) => r.supplier === "קליל" && r.bars >= 1)).toBe(true);
    const first = rows[0];
    const edited = profileOrderRows(result, { ...project, profileEdits: { [first.key]: { bars: first.bars + 2 } } });
    expect(edited[0]).toMatchObject({ bars: first.bars + 2, edited: true, plannedBars: first.bars });
    expect(rowKg(edited[0])).toBeCloseTo((first.bars + 2) * first.barKg, 6);
    expect(supplierGroup("Alumil", "s350")).toBe("אלומיל");
    expect(profileOrderCsv(rows)).toContain(first.makat);
  });

  it("builds the profile and accessory order PDFs", async () => {
    const rows = profileOrderRows(result, newProject("q", settings));
    const ctx = { customerName: "בדיקה", quoteLabel: "הצעה 0001", dateMs: Date.now(), supplierName: "קליל", color: "לבן" };
    for (const withPrices of [false, true]) {
      expect((await PDFDocument.load(await buildProfileOrderPdf(rows, ctx, { withPrices }))).getPageCount()).toBeGreaterThan(0);
      expect((await PDFDocument.load(await buildHardwareOrderPdf(result.hardware, ctx, { withPrices, photos: false }))).getPageCount()).toBeGreaterThan(0);
    }
  });

  it("adds the motor chosen on the quotation to the accessory order", () => {
    const withMotor = { ...quote, items: [line({ id: "m", widthCm: "400", heightCm: "240", addons: [{ id: "x", name: "מנוע חשמלי סומפי/נייס", price: "800", checked: true }] })] };
    const r = computeProject(withMotor, newProject("q", settings), settings, catalog, undefined, DEFAULT_SHUTTER_MOTORS);
    const motor = r.hardware.find((h) => h.fromQuote);
    // 4.0 × 2.4 × 15 = 144 kg → 170 kg motor, ₪1,439 from Open Art.
    expect(motor).toMatchObject({ makat: "170 ק״ג", qty: 1, unitPrice: 1439, supplier: "Open Art", section: "מנועים לתריסים" });
    expect(motor!.note).toContain("144");
  });
});

describe("templates ↔ catalog consistency", () => {
  it("corrects the 5922 weight and treats plastic parts as non-aluminium", () => {
    const c = effectiveCatalog(DEFAULT_COSTING_SETTINGS);
    expect([...c.profiles.values()].find((p) => p.makat === "5922" && p.series === "9000")!.weightGm).toBe(209);
    expect(isNonAluminum({ name: "שולב פלסטיק", weightGm: 0 })).toBe(true);
    expect(isNonAluminum({ name: "כנף", weightGm: 0 })).toBe(false);
  });

  it("links a smoke-release top-hung window to the series that has top-hung templates", () => {
    const spec = analyzeProfileName("4400-4500 קיפ לשחרור עשן");
    const link = linkProduction(spec, linkCatalog(DEFAULT_COSTING_SETTINGS));
    expect(link.series).toBe("4500");
    expect(link.templateIds.length).toBeGreaterThan(0);
    for (const id of link.templateIds) expect(KLIL_CATALOG.templates.find((t) => t.id === id)!.name).toMatch(/קיפ/);
  });

  it("reports doubtful weights and profiles without templates", () => {
    const settings = DEFAULT_COSTING_SETTINGS;
    const profiles = [{ id: "p", name: "7500", unitPrice: 1, manufacturerId: "mfr-klil", spec: { ...analyzeProfileName("7500 חלון הזזה"), production: { templateIds: [] } } }];
    const issues = scanCatalog(settings, effectiveCatalog(settings), profiles, []);
    expect(issues.some((i) => i.level === "fixed" && i.text.includes("5922"))).toBe(true);
    expect(issues.some((i) => i.area === "data" && i.text.startsWith("4196"))).toBe(true);
    expect(issues.some((i) => i.area === "link" && i.text.includes("7500"))).toBe(true);
  });
});
