import { readFileSync } from "fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog, newProject, normalizeCostingSettings } from "../catalog";
import { computeProject } from "../compute";
import { buildGlassOrderPdf, buildHardwareOrderPdf } from "../pdf/productionPdfs";
import {
  DEFAULT_GLASS_PRICES,
  buildCode,
  buildFromGlazing,
  buildText,
  buildThicknessMm,
  defaultBuild,
  findGlassConfig,
  glassConfigCode,
  glassFromDeduction,
  glazingIssue,
  priceOfBuild,
} from "../glassRules";
import { GRAZIANI_ITEMS, GRAZIANI_RULES, grazianiItem } from "../graziani";
import type { LineItem } from "../../types";

const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
const originalFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("NotoSansHebrew")) return new Response(font, { status: 200 });
    for (const dir of ["brand", "graziani"]) {
      if (url.includes(`/${dir}/`)) {
        try {
          return new Response(readFileSync(`public/${dir}/${url.split(`/${dir}/`)[1]}`), { status: 200 });
        } catch {
          return new Response(null, { status: 404 });
        }
      }
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

const types = new Map(DEFAULT_COSTING_SETTINGS.glassTypes.map((g) => [g.id, g]));
const line = (id: string, profileName: string, w: string, h: string, qty = "1"): LineItem => ({
  id,
  widthCm: w,
  heightCm: h,
  qty,
  profileName,
  unitPrice: "1800",
  addons: [],
  subtotal: 0,
  location: "סלון",
});

describe("glass rules", () => {
  it("uses the series deduction from Alumin-Packer", () => {
    const g = glassFromDeduction("7300", "sliding", 2)!;
    expect([g.eqW, g.eqH, g.qty, g.exact]).toEqual(["L/2-91", "H-172", 2, true]);
    expect(glassFromDeduction("4500", "door", 1)!.eqW).toBe("L-232");
    expect(glassFromDeduction("4500", "fixed", 0)!.eqW).toBe("L-66");
    expect(glassFromDeduction("7600", "door", 2)!.eqH).toBe("H-146");
    // 7500 has no glass formula of its own: the estimate is never marked exact (rows go to "לאימות").
    const e = glassFromDeduction("7500", "sliding", 2)!;
    expect([e.eqW, e.exact, e.rule.estimated]).toEqual(["L/2-91", false, true]);
    expect(glassFromDeduction("2600", "sliding", 2)).toBeNull();
  });

  it("prices a build-up from the glass price list and the series price", () => {
    const types = DEFAULT_COSTING_SETTINGS.glassTypes;
    const list = DEFAULT_GLASS_PRICES;
    // Calibrated to the business' clear glass price: insulated 4-6-4 = ₪140.
    expect(priceOfBuild({ outer: { thickness: "4", typeId: "clear" }, gapMm: 6, inner: { thickness: "4", typeId: "clear" } }, list, types).price).toBe(140);
    // Low-E outside adds its difference over clear (300 − 140).
    expect(priceOfBuild({ outer: { thickness: "4", typeId: "low_e" }, gapMm: 6, inner: { thickness: "4", typeId: "clear" } }, list, types).price).toBe(300);
    // The factory's actual price for the series build-up wins, tempering still added.
    const cfg = { series: "7300", outerMm: 6, gapMm: 8, innerMm: 6, pricePerM2: 210 };
    const p = priceOfBuild({ outer: { thickness: "6", typeId: "clear", tempered: true }, gapMm: 8, inner: { thickness: "6", typeId: "clear" } }, list, types, cfg);
    expect([p.price, p.fromSeries]).toEqual([210 + list.temperedPerM2, true]);
  });

  it("reads the glass a price profile names and finds every series build-up", () => {
    expect(buildFromGlazing("בטחון 4+4", "clear")).toEqual({ outer: { thickness: "4+4", typeId: "clear" } });
    expect(buildCode(buildFromGlazing("בידודית 5+6+5", "clear")!)).toBe("5-6-5");
    for (const s of ["1600", "1700", "2600", "4300", "4400", "4500", "5500", "5600", "7300", "7500", "7600", "9000", "9200", "s350", "S560", "M9660"]) {
      expect(findGlassConfig(DEFAULT_COSTING_SETTINGS.glassConfigs, s), s).toBeTruthy();
    }
    expect(glassConfigCode(findGlassConfig(DEFAULT_COSTING_SETTINGS.glassConfigs, "מעקה")!)).toBe("6+6");
  });

  it("adds the researched series to saved settings once, keeping the user's own values", () => {
    const saved = normalizeCostingSettings({ glassConfigs: [{ series: "7300", outerMm: 5, gapMm: 9, innerMm: 5 }] });
    expect(saved.glassConfigs.find((g) => g.series === "7300")!.outerMm).toBe(5);
    expect(saved.glassConfigs.some((g) => g.series === "2600")).toBe(true);
    const deleted = normalizeCostingSettings({ ...saved, glassConfigs: saved.glassConfigs.filter((g) => g.series !== "2600") });
    expect(deleted.glassConfigs.some((g) => g.series === "2600")).toBe(false);
  });

  it("describes a build-up for the supplier and checks the series glazing range", () => {
    const b = { outer: { thickness: "6", typeId: "anti_sun", tempered: true }, gapMm: 12, inner: { thickness: "4+4", typeId: "clear" }, spacer: "black" as const };
    expect(buildCode(b)).toBe("6T-12-4+4");
    expect(buildThicknessMm(b)).toBe(26.8);
    const text = buildText(b, types);
    expect(text).toContain("אנטי סאן");
    expect(text).toContain("מחוסמת");
    expect(text).toContain("רבודה");
    expect(text).toContain("ספייסר שחור");
    expect(glazingIssue("7300", b)).toContain("מחוץ לטווח");
    expect(glazingIssue("4500", b)).toBeNull();
    expect(defaultBuild({ series: "7300", outerMm: 6, gapMm: 8, innerMm: 6 }, "clear")).toMatchObject({ gapMm: 8, inner: { thickness: "6" } });
  });

  it("gives a template without a glass formula real glass sizes from the series rule", () => {
    const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
    const project = newProject("q", settings);
    project.lines.a = { templateId: "t49" }; // 7300 4-leaf door: no glass formula in Alumin-Packer
    project.lines.b = { templateId: "t45" };
    const c = computeProject({ items: [line("a", "7300", "300", "220"), line("b", "7300", "176", "173")], taxPercentText: "18" }, project, settings, effectiveCatalog(settings));
    const b = c.glassRows.filter((g) => g.lineId === "b");
    expect(b[0]).toMatchObject({ widthMm: 1760 / 2 - 91, heightMm: 1730 - 172, qty: 2 });
    expect(b[0].buildText).toContain("בידודית");
    const a = c.glassRows.filter((g) => g.lineId === "a");
    expect(a.length).toBe(1);
    expect(a[0].widthMm).not.toBeNull();
  });
});

describe("Graziani accessories", () => {
  it("has catalog items with photos and Klil-compatible numbers", () => {
    expect(GRAZIANI_ITEMS.length).toBeGreaterThan(600);
    const corner = grazianiItem("7300", "7305")!;
    expect(corner.name).toContain("פינה");
    expect(corner.image).toMatch(/^\/graziani\/.+\.jpg$/);
    expect(GRAZIANI_RULES.length).toBeGreaterThan(120);
    expect(new Set(GRAZIANI_RULES.map((r) => r.id)).size).toBe(GRAZIANI_RULES.length);
  });

  it("replaces the first untouched defaults with the Graziani set and keeps the user's own rules", () => {
    const own = { id: "mine", series: "7300", opening: "sliding", makat: "X", name: "שלי", supplier: "", basis: "item", qty: 1, verified: true };
    const s = normalizeCostingSettings({ hardwareRules: [{ id: "r7300-corner", series: "7300", opening: "sliding", makat: "7305", name: "פינה", supplier: "קליל", basis: "sash", qty: 4, verified: false }, own] });
    expect(s.hardwareRules.some((r) => r.id === "r7300-corner")).toBe(false);
    expect(s.hardwareRules.some((r) => r.id === "mine")).toBe(true);
    expect(s.hardwareRules.some((r) => r.id === "g7300-corner")).toBe(true);
    // Saved again later: the list stays as the user left it.
    const again = normalizeCostingSettings({ ...s, hardwareRules: s.hardwareRules.filter((r) => r.id !== "g7300-wheel") });
    expect(again.hardwareRules.some((r) => r.id === "g7300-wheel")).toBe(false);
  });

  it("counts accessories per window: sashes, glass perimeter, glass thickness and which windows use them", () => {
    const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
    const project = newProject("q", settings);
    project.lines.a = { templateId: "t45" };
    project.lines.b = { templateId: "t45" };
    const items = [{ ...line("a", "7300", "176", "173", "2"), configuration: undefined }, line("b", "7300", "150", "120")];
    const c = computeProject({ items, taxPercentText: "18" }, project, settings, effectiveCatalog(settings));
    const corner = c.hardware.find((h) => h.makat === "7305")!;
    expect(corner.qty).toBe(4 * 2 * 3); // 4 per sash × 2 sashes × 3 windows
    expect(corner.image).toMatch(/graziani/);
    expect(corner.uses?.map((u) => u.reference)).toHaveLength(2);
    const gasket = c.hardware.find((h) => h.basis === "glass_perimeter_m");
    expect(gasket && gasket.qty > 10).toBe(true);
  });

  it("builds the supplier PDFs with photos", async () => {
    const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
    const project = newProject("q", settings);
    project.lines.a = { templateId: "t45" };
    const c = computeProject({ items: [line("a", "7300", "176", "173", "2")], taxPercentText: "18" }, project, settings, effectiveCatalog(settings));
    const ctx = { customerName: "לקוח", quoteLabel: "הצעה 1", dateMs: Date.UTC(2026, 10, 27), supplierName: "גרציאני" };
    const hw = await PDFDocument.load(await buildHardwareOrderPdf(c.hardware, ctx, { withPrices: false }));
    expect(hw.getPageCount()).toBeGreaterThan(0);
    const glass = await PDFDocument.load(await buildGlassOrderPdf(c.glassRows, ctx));
    expect(glass.getPageCount()).toBeGreaterThan(0);
  }, 30000);
});
