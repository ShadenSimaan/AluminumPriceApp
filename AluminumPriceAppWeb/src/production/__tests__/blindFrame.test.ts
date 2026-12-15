import { describe, expect, it } from "vitest";
import { blindProductScene, effectiveSpec, profileOverrideText, blindBox, blindFrameMeters, blindFrontScene, blindSectionScene, sillSectionScene, blindOptionLabels, blindTotals, blindUMeters, emptyBlindSpec, newBlindFrameRow, normalizeBlindRows, normalizeBlindSpec } from "../blindFrame";
import { emptyPreframeOrder, newPreframeRow, normalizePreframeOrder, preframeOrderSummary } from "../preframeOrder";
import { preframeOrderTitle } from "../pdf/productionPdfs";

const spec = { ...emptyBlindSpec(), frameWidthMm: 50, uWidthMm: 30, uDepthMm: 25, uGapMm: 15, sillHeightMm: 20, sillDepthMm: 80 };

describe("משקופי עיוור", () => {
  it("counts running metres with and without a sill, and the U on both sides", () => {
    const r = newBlindFrameRow({ widthCm: 100, heightCm: 210, qty: 2 });
    expect(blindFrameMeters(r)).toBeCloseTo(((2 * 210 + 100 + 100) / 100) * 2);
    expect(blindFrameMeters({ ...r, sill: false })).toBeCloseTo(((2 * 210 + 100) / 100) * 2);
    expect(blindUMeters(r)).toBeCloseTo(8.4);
    expect(blindTotals([r, newBlindFrameRow({ widthCm: 0, heightCm: 100 })], 50)).toMatchObject({ pieces: 2, cost: blindFrameMeters(r) * 50 });
  });

  it("adds the shutter box on top: its own size, else the opening's width and the order's height", () => {
    const t = newBlindFrameRow({ widthCm: 160, heightCm: 150, box: true, boxWidthCm: 200, boxHeightCm: 30 });
    expect(blindBox(t)).toEqual({ widthCm: 200, heightCm: 30 });
    // the T's outline: twice the wider part across, twice the full height up
    expect(blindFrameMeters(t)).toBeCloseTo((2 * 200 + 2 * 180) / 100);
    const plain = newBlindFrameRow({ widthCm: 160, heightCm: 150, box: true });
    expect(blindBox(plain, { boxHeightCm: 25 })).toEqual({ widthCm: 160, heightCm: 25 });
    expect(blindBox({ ...plain, box: false }, { boxHeightCm: 25 })).toBeNull();
  });

  it("names the four choices", () => {
    expect(blindOptionLabels(newBlindFrameRow({ connected: false, sill: false, box: true, boxHeightCm: 25, anchor: "through" }))).toEqual(["לא מחובר", "דלת — בלי סף", "עם ארגז", "עוגן עובר", "ארגז: עוגן רגיל"]);
    expect(blindOptionLabels(newBlindFrameRow({ box: false, boxAnchor: "through" }))).toHaveLength(4);
  });

  it("draws the box's own anchors, through or regular", () => {
    const spec = emptyBlindSpec();
    const plates = (boxAnchor: "through" | "regular") =>
      blindFrontScene(newBlindFrameRow({ widthCm: 100, heightCm: 120, box: true, boxHeightCm: 30, anchor: "regular", boxAnchor }), spec).polys.filter((p) => p.fill === "#fb923c").length;
    // regular frame anchors: 6 × 2 pieces; the box adds 2 × 2 (regular) or 2 × 1 plates (through)
    expect(plates("regular")).toBe(16);
    expect(plates("through")).toBe(14);
    expect(normalizeBlindRows([{ id: "a", boxAnchor: "through" }, { id: "b" }]).map((r) => r.boxAnchor)).toEqual(["through", "regular"]);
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

  it("draws the frame from the front like the order sheet: box and window sizes, and the choices", () => {
    const words = (sc: ReturnType<typeof blindFrontScene>) => sc.labels.map((l) => [l.num, l.he].filter(Boolean).join(" "));
    const t = blindFrontScene(newBlindFrameRow({ widthCm: 160, heightCm: 150, box: true, boxWidthCm: 200, boxHeightCm: 30, anchor: "through", connected: false }), spec);
    expect(words(t)).toEqual(expect.arrayContaining(["200", "30", "180", "150", "160", "ארגז", "חלון", "U", "סף תחתון", "לא מחובר"]));
    for (const l of t.labels) expect(l.x).toBeGreaterThanOrEqual(0);
    const open = words(blindFrontScene(newBlindFrameRow({ widthCm: 90, heightCm: 210, sill: false }), emptyBlindSpec()));
    expect(open).toEqual(expect.arrayContaining(["90", "210", "ללא סף", "דלת"]));
    expect(open).not.toContain("חלון");
    expect(open).not.toContain("ארגז");
    expect(open).not.toContain("סף תחתון");
    // the wall thickness, out of the top-right corner, only when given
    const wall = words(blindFrontScene(newBlindFrameRow({ widthCm: 160, heightCm: 150, box: true, boxWidthCm: 200, boxHeightCm: 30, wallThicknessCm: 35 }), spec));
    expect(wall).toContain("35 עובי קיר");
    expect(words(t).some((w) => w.includes("עובי קיר"))).toBe(false);
    expect(normalizeBlindRows([{ id: "w", wallThicknessCm: "35" }])[0].wallThicknessCm).toBe(35);
    expect(normalizeBlindRows([{ id: "w" }])[0].wallThicknessCm).toBe(0);
    // a size not typed yet shows "?"
    expect(words(blindFrontScene(newBlindFrameRow({}), emptyBlindSpec()))).toContain("?");
  });

  it("lets one frame have its own profile sizes, drawn beside it (frame + U) and under it (sill)", () => {
    const own = newBlindFrameRow({ widthCm: 160, heightCm: 150, profile: { uWidthMm: 40, sillHeightMm: 100 } });
    expect(effectiveSpec(own, spec)).toMatchObject({ uWidthMm: 40, uDepthMm: 25, sillHeightMm: 100, sillDepthMm: 80, uGapMm: 15 });
    expect(profileOverrideText(own, spec)).toBe("רוחב U 40 · גובה סף 100");
    expect(profileOverrideText({ ...own, sill: false }, spec)).toBe("רוחב U 40");
    expect(profileOverrideText(newBlindFrameRow({}), spec)).toBe("");
    const words = (sc: ReturnType<typeof blindProductScene>) => sc.labels.map((l) => [l.num, l.he].filter(Boolean).join(" "));
    const w = words(blindProductScene(own, spec));
    expect(w).toEqual(expect.arrayContaining(["חתך צד — משקוף ו-U", "חתך סף תחתון", "40 רוחב U", "100 גובה", "160", "150"]));
    // a door has no sill view
    expect(words(blindProductScene({ ...own, sill: false }, spec))).not.toContain("חתך סף תחתון");
    expect(normalizeBlindRows([{ id: "p", profile: { uGapMm: "90", uWidthMm: -1, x: 3 } }])[0].profile).toEqual({ uGapMm: 90 });
  });

  it("explains the profile sizes in two cross-sections, numbers only where given", () => {
    const words = (sc: ReturnType<typeof blindSectionScene>) => sc.labels.map((l) => [l.num, l.he].filter(Boolean).join(" "));
    expect(words(blindSectionScene({ ...spec, uGapMm: 80 }))).toEqual(expect.arrayContaining(["80 מרחק", "30 רוחב U", "25 עומק U", "50 שפה"]));
    expect(words(sillSectionScene({ ...spec, sillDepthMm: 55, sillHeightMm: 85 }))).toEqual(expect.arrayContaining(["55 רוחב", "85 גובה"]));
    const blank = words(blindSectionScene(emptyBlindSpec()));
    expect(blank).toEqual(expect.arrayContaining(["מרחק", "רוחב U", "עומק U"]));
    expect(blank).not.toContain("שפה");
    // the frame is as high as the U: no height of its own
    expect(blank.some((w) => w.includes("גובה"))).toBe(false);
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
