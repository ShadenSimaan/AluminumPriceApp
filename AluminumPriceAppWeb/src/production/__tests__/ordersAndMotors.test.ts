import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog, newProject } from "../catalog";
import { computeProject } from "../compute";
import { scanCatalog, isNonAluminum } from "../catalogScan";
import { profileOrderRows, rowKg, supplierGroup } from "../profileOrder";
import { buildHardwareOrderPdf, buildProfileOrderPdf, profileOrderCsv } from "../pdf/productionPdfs";
import { linkCatalog } from "../catalog";
import { DEFAULT_SHUTTER_MOTORS, motorBrandOf, pickMotor, shutterWeightKg, sizedMotor } from "../../quote/shutterMotors";
import { analyzeProfileName, linkProduction } from "../../quote/profileSpec";
import type { LineItem } from "../../types";

const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
globalThis.fetch = (async () => new Response(font)) as typeof fetch;

const line = (over: Partial<LineItem>): LineItem =>
  ({ id: "l1", widthCm: "176", heightCm: "173", qty: "1", unitPrice: "1800", addons: [], subtotal: 0, profileName: "7300 חלון הזזה", seriesRefs: ["7300"], ...over }) as LineItem;

describe("shutter motors sized by the window", () => {
  it("picks the motor class from the shutter weight", () => {
    const s = DEFAULT_SHUTTER_MOTORS;
    // 2.0 × (1.5 + 0.25) × 3.5 kg/m² = 12.25 kg → ×1.15 = 14.1 kg → 10 Nm.
    expect(shutterWeightKg(200, 150, s)).toBeCloseTo(12.3, 1);
    expect(pickMotor(200, 150, s)!.cls.nm).toBe(10);
    // 4.0 × 2.65 × 3.5 = 37.1 kg → ×1.15 = 42.7 → 30 Nm.
    expect(pickMotor(400, 240, s)!.cls.nm).toBe(30);
    expect(pickMotor(1000, 450, s)!.overLimit).toBe(true);
  });
  it("prices Somfy/Nice and Chinese motor add-ons by size", () => {
    const s = DEFAULT_SHUTTER_MOTORS;
    expect(motorBrandOf("מנוע חשמלי סומפי/נייס")).toBe("premium");
    expect(motorBrandOf("מנוע סיני")).toBe("economy");
    expect(motorBrandOf("מנגנון דריי קיפ")).toBeNull();
    const small = sizedMotor("מנוע חשמלי סומפי/נייס", 120, 120, s)!;
    const big = sizedMotor("מנוע חשמלי סומפי/נייס", 400, 240, s)!;
    expect(big.sale).toBeGreaterThan(small.sale);
    expect(sizedMotor("מנוע סיני", 400, 240, s)!.sale).toBeLessThan(big.sale);
    expect(big.label).toContain("LT50 30/17");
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
    expect(motor).toMatchObject({ makat: "30Nm", qty: 1, unitPrice: 600, section: "מנועים לתריסים" });
    expect(motor!.name).toContain("LT50 30/17");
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
