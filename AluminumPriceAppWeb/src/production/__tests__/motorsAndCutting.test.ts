import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog, newProject } from "../catalog";
import { computeProject } from "../compute";
import { motorOrderRows, motorOrderTotal, motorsByCapacity } from "../motorOrder";
import { buildCuttingPdf, buildMotorOrderPdf, motorOrderCsv } from "../pdf/productionPdfs";
import { DEFAULT_SHUTTER_MOTORS } from "../../quote/shutterMotors";
import type { LineItem } from "../../types";

const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
// Serve the app's public folder: the drawings by URL, the Hebrew font for everything else.
globalThis.fetch = (async (url: string) => (String(url).startsWith("/profiles/") ? new Response(readFileSync(`public${url}`)) : new Response(font))) as typeof fetch;

const motor = { id: "m1", name: "מנוע חשמלי סמפי/נייס", price: "816", checked: true };
const line = (id: string, w: string, h: string, qty = "1", addons = [motor]): LineItem =>
  ({ id, widthCm: w, heightCm: h, qty, profileName: "7300 זכוכית ורשת ותריס אור", unitPrice: "1800", addons, subtotal: 0, location: "סלון" }) as LineItem;

const ctx = { customerName: "ישראל ישראלי", quoteLabel: "הצעה מס׳ 0012", dateMs: Date.UTC(2026, 11, 2), supplierName: "Open Art" };
const images = (bytes: Uint8Array) => (Buffer.from(bytes).toString("latin1").match(/\/Subtype \/Image/g) ?? []).length;

describe("motor order (Open Art)", () => {
  const items = [line("a", "200", "180", "2"), line("b", "450", "400"), line("c", "120", "100", "1", []), line("d", "100", "100")];

  it("lists one row per motor with the weight, the capacity and the factory price", () => {
    const rows = motorOrderRows(items, DEFAULT_SHUTTER_MOTORS);
    expect(rows.map((r) => r.reference)).toEqual(["פריט 1", "פריט 2", "פריט 4"]);
    expect(rows[0]).toMatchObject({ no: 1, qty: 2, weightKg: 54, maxKg: 60, price: 816, overLimit: false });
    // 4.5 × 4.0 × 15 = 270 kg: over the 240 kg motor → no price, flagged.
    expect(rows[1]).toMatchObject({ weightKg: 270, overLimit: true, price: null });
    expect(rows[2]).toMatchObject({ no: 3, weightKg: 15, maxKg: 16, price: 517 });
    expect(motorOrderTotal(rows)).toBe(816 * 2 + 517);
    expect(motorsByCapacity(rows).map((s) => [s.maxKg, s.qty])).toEqual([
      [16, 1],
      [60, 2],
      [Infinity, 1],
    ]);
  });

  it("applies the workshop's corrections (capacity, side, control, removed)", () => {
    const edits = {
      "b|m1": { maxKg: 240, side: "left" as const, control: "remote" as const },
      "d|m1": { removed: true },
    };
    const rows = motorOrderRows(items, DEFAULT_SHUTTER_MOTORS, edits);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ maxKg: 240, manualCapacity: true, overLimit: false, price: 1999, side: "left", control: "remote" });
    expect(motorOrderRows(items, DEFAULT_SHUTTER_MOTORS, edits, true)).toHaveLength(3);
  });

  it("builds the factory PDF and the Excel file", async () => {
    const rows = motorOrderRows(items, DEFAULT_SHUTTER_MOTORS);
    for (const withPrices of [false, true]) {
      const bytes = await buildMotorOrderPdf(rows, { ...ctx, notes: "אספקה עד סוף החודש" }, { withPrices, kgPerM2: 15, supplierPhone: "03-0000000" });
      expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
    }
    const csv = motorOrderCsv(rows, true);
    expect(csv.split("\r\n")).toHaveLength(4);
    expect(csv).toContain("לתיאום");
  }, 30_000);
});

describe("cutting list PDF", () => {
  it("draws each makat with its drawing, the bars and the lengths", async () => {
    const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
    const project = newProject("q", settings);
    project.lines.a = { templateId: "t45" };
    project.lines.c = { templateId: "t110" };
    const items = [line("a", "176", "173", "2", []), line("c", "300", "230", "1", [])];
    const costing = computeProject({ items, taxPercentText: "18" }, project, settings, effectiveCatalog(settings));
    expect(costing.groups.length).toBeGreaterThan(5);
    const bytes = await buildCuttingPdf(costing, ctx, settings.cutting);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(1);
    expect(images(bytes)).toBeGreaterThan(0);
    // Tick-boxes: one "done" per makat and one per bar to cut.
    const boxes = doc.getForm().getFields().filter((f) => f.constructor.name === "PDFCheckBox");
    const bars = costing.groups.reduce((n, g) => n + g.plan.bars.length, 0);
    expect(boxes).toHaveLength(costing.groups.length + bars);
    expect(boxes.every((b) => !(b as unknown as { isChecked(): boolean }).isChecked())).toBe(true);
    expect(images(await buildCuttingPdf(costing, ctx, settings.cutting, { photos: false }))).toBe(0);
    if (process.env.CUTTING_PDF_SAMPLE) {
      mkdirSync("tmp-pdf-preview", { recursive: true });
      writeFileSync("tmp-pdf-preview/cutting-sample.pdf", bytes);
      writeFileSync("tmp-pdf-preview/motors-sample.pdf", await buildMotorOrderPdf(motorOrderRows([line("a", "200", "180", "2"), line("b", "450", "400")], DEFAULT_SHUTTER_MOTORS), ctx, { withPrices: true, kgPerM2: 15 }));
    }
  }, 60_000);
});
