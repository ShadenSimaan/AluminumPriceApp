import { describe, expect, it } from "vitest";
import { blindFrameMeters, blindFrameScene, blindSectionScene, sillSectionScene, blindOptionLabels, blindTotals, blindUMeters, emptyBlindSpec, newBlindFrameRow, normalizeBlindRows, normalizeBlindSpec } from "../blindFrame";
import { emptyPreframeOrder, newPreframeRow, normalizePreframeOrder, preframeOrderSummary } from "../preframeOrder";
import { preframeOrderTitle } from "../pdf/productionPdfs";

const spec = { ...emptyBlindSpec(), frameWidthMm: 50, frameDepthMm: 40, uWidthMm: 30, uDepthMm: 25, uGapMm: 15, sillHeightMm: 20, sillDepthMm: 80 };

describe("משקופי עיוור", () => {
  it("counts running metres with and without a sill, and the U on both sides", () => {
    const r = newBlindFrameRow({ widthCm: 100, heightCm: 210, qty: 2 });
    expect(blindFrameMeters(r)).toBeCloseTo(((2 * 210 + 100 + 100) / 100) * 2);
    expect(blindFrameMeters({ ...r, sill: false })).toBeCloseTo(((2 * 210 + 100) / 100) * 2);
    expect(blindUMeters(r)).toBeCloseTo(8.4);
    expect(blindTotals([r, newBlindFrameRow({ widthCm: 0, heightCm: 100 })], 50)).toMatchObject({ pieces: 2, cost: blindFrameMeters(r) * 50 });
  });

  it("names the four choices", () => {
    expect(blindOptionLabels(newBlindFrameRow({ connected: false, sill: false, box: true, boxHeightCm: 25, anchor: "through" }))).toEqual(["לא מחובר", "בלי סף תחתון", "עם ארגז 25", "עוגן עובר"]);
  });

  it("keeps blind frames and the order's sizes through save and load, and reads old orders", () => {
    const row = newBlindFrameRow({ widthCm: 90, heightCm: 200, box: true, anchor: "through" });
    const order = normalizePreframeOrder(JSON.parse(JSON.stringify({ ...emptyPreframeOrder(), blindRows: [row], blindSpec: spec, blindPricePerM: 40 })));
    expect(order.blindRows).toEqual([row]);
    expect(order.blindSpec).toEqual(spec);
    expect(order.blindPricePerM).toBe(40);
    const old = normalizePreframeOrder({ rows: [] });
    expect(old.blindRows).toEqual([]);
    expect(old.blindSpec).toEqual(emptyBlindSpec());
    expect(normalizeBlindRows([{ id: "a", anchor: "x" }])[0]).toMatchObject({ connected: true, sill: true, box: false, anchor: "regular" });
    expect(normalizeBlindSpec({ uGapMm: "-3" }).uGapMm).toBe(0);
  });

  it("draws the frame in 3D with its options, writing only width and height", () => {
    const full = blindFrameScene(newBlindFrameRow({ widthCm: 120, heightCm: 150, box: true, boxHeightCm: 25, anchor: "through", connected: false }), spec);
    const words = full.labels.map((l) => [l.num, l.he].filter(Boolean).join(" "));
    expect(words).toEqual(expect.arrayContaining(["120", "150", "25 ארגז", "משקוף", "סף", "לא מחובר — חלקים נפרדים"]));
    expect(full.polys.length).toBeGreaterThan(30);
    for (const l of full.labels) expect(l.x).toBeGreaterThanOrEqual(0);
    const open = blindFrameScene(newBlindFrameRow({ widthCm: 90, heightCm: 210, sill: false }), emptyBlindSpec()).labels.map((l) => l.he);
    expect(open).toContain("ללא סף");
    expect(open).toContain("U");
    expect(open).not.toContain("סף");
  });

  it("explains the profile sizes in two cross-sections, numbers only where given", () => {
    const words = (sc: ReturnType<typeof blindSectionScene>) => sc.labels.map((l) => [l.num, l.he].filter(Boolean).join(" "));
    expect(words(blindSectionScene({ ...spec, uGapMm: 80 }))).toEqual(expect.arrayContaining(["80 מרחק", "30 רוחב U", "25 עומק U", "40 גובה", "50 שפה"]));
    expect(words(sillSectionScene({ ...spec, sillDepthMm: 55, sillHeightMm: 85 }))).toEqual(expect.arrayContaining(["55 רוחב", "85 גובה"]));
    const blank = words(blindSectionScene(emptyBlindSpec()));
    expect(blank).toEqual(expect.arrayContaining(["מרחק", "רוחב U", "עומק U"]));
    expect(blank).not.toContain("שפה");
  });

  it("titles and sums up the order by what it holds", () => {
    const pre = { ...emptyPreframeOrder(), rows: [newPreframeRow({ widthCm: 100, heightCm: 100 })] };
    const both = { ...pre, blindRows: [newBlindFrameRow({ widthCm: 100, heightCm: 200 })] };
    expect(preframeOrderTitle(pre)).toBe("הזמנת פריקסטים");
    expect(preframeOrderTitle({ ...both, rows: [] })).toBe("הזמנת משקופי עיוור");
    expect(preframeOrderTitle(both)).toBe("הזמנת פריקסטים ומשקופי עיוור");
    expect(preframeOrderSummary(both)).toEqual({ text: "1 פריקסטים (4 מ׳ רץ) · 1 משקופי עיוור (6 מ׳ רץ)", pieces: 2 });
  });
});
