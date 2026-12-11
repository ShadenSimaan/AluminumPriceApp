import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { alumiPackerImageUrl, makatImageUrl } from "../profileImages";
import { buildProfileOrderPdf } from "../pdf/productionPdfs";
import type { ProfileOrderRow } from "../profileOrder";

const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
// Serve the app's public folder: the drawings by URL, the Hebrew font for everything else.
globalThis.fetch = (async (url: string) => (/^\/(profiles|klil)\//.test(String(url)) ? new Response(readFileSync(`public${url}`)) : new Response(font))) as typeof fetch;

const row = (makat: string, series: string): ProfileOrderRow => ({
  key: makat,
  makat,
  name: `פרופיל ${makat}`,
  series,
  supplier: "קליל",
  stockMm: 6000,
  bars: 2,
  plannedBars: 2,
  barKg: 3.1,
  kgPrice: 33,
  netMm: 9000,
});

describe("profile drawings", () => {
  it("finds the drawing of a catalog makat", () => {
    // Klil's own picture first (Klil writes 05987), then the drawing cut from Klil's series catalog,
    // then the Alumin-Packer drawing when Klil has neither.
    expect(makatImageUrl("5987")).toBe("/klil/5987.png");
    expect(makatImageUrl(" 05987 ")).toBe("/klil/5987.png");
    expect(alumiPackerImageUrl("5987")).toBe("/profiles/5987.png");
    expect(makatImageUrl("5624")).toBe("/klil/catalog-5624.png");
    expect(makatImageUrl("5233")).toBe("/profiles/5233.png");
    expect(makatImageUrl("no-such-makat")).toBeUndefined();
    expect(makatImageUrl("")).toBeUndefined();
  });

  it("puts each makat's drawing in the profile order PDF", async () => {
    const rows = [row("5987", "7300"), row("5624", "1700"), row("99999", "7300")];
    const ctx = { customerName: "לקוח", quoteLabel: "הצעה 1", dateMs: Date.UTC(2026, 11, 2), supplierName: "קליל" };
    const withPhotos = await buildProfileOrderPdf(rows, ctx);
    const without = await buildProfileOrderPdf(rows, ctx, { photos: false });
    expect((await PDFDocument.load(withPhotos)).getPageCount()).toBeGreaterThan(0);
    const images = (bytes: Uint8Array) => (Buffer.from(bytes).toString("latin1").match(/\/Subtype \/Image/g) ?? []).length;
    // Two drawings (a PNG with transparency adds its alpha mask as another image object).
    expect(images(withPhotos)).toBeGreaterThanOrEqual(2);
    expect(images(without)).toBe(0);
  }, 30_000);
});
