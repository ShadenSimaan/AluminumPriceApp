import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog } from "../catalog";
import { axisOf, parseEnd, resolveCut, resolveTemplateCuts, shapeKey, shapePolygon, type CutInfo } from "../cutShapes";
import { CUT_SHEETS } from "../data/klilCutSheets";
import { kerfAlongBar, optimizeCuts } from "../cutting";

const catalog = effectiveCatalog(DEFAULT_COSTING_SETTINGS);
const cutsOf = (templateId: string) => {
  const t = catalog.templates.find((x) => x.id === templateId)!;
  const cuts = resolveTemplateCuts(t, (id) => catalog.profiles.get(id));
  return t.parts.map((p, i) => ({ makat: catalog.profiles.get(p.profileId)!.makat, eq: p.eq, cut: cuts[i] as CutInfo }));
};
const find = (rows: ReturnType<typeof cutsOf>, makat: string, eq: string) => rows.find((r) => r.makat.replace(/^0+/, "") === makat && r.eq === eq)!.cut;

describe("cutting shapes from the Klil catalogs", () => {
  it("has a shape (or an explicit '+') for every catalog row", () => {
    for (const s of CUT_SHEETS)
      for (const r of s.rows) {
        // "+" and "***" are the catalog's "no cut length" (bought to size, or set by the hardware).
        if (r.eq === "+" || r.eq === "***") expect(r.shape).toBeNull();
        else expect(r.shape, `${s.id} ${r.makat} ${r.eq}`).toMatch(/^(90|45b|45t)\|(90|45b|45t)$/);
      }
  });

  it("reads L / H from the formula", () => {
    expect(axisOf("L/2-33")).toBe("L");
    expect(axisOf("H1-23")).toBe("H");
    expect(axisOf("297.5")).toBe("");
  });

  it("7600 sliding window (t114): sash rails 90°/45°, sash sides mitred, frame straight", () => {
    const rows = cutsOf("t114");
    const rail = find(rows, "7484", "L/2-33");
    expect(rail.axis).toBe("L");
    expect(shapeKey(rail.shape)).toBe("90|45t");
    expect(rail.status).not.toBe("unverified");
    const side = find(rows, "7484", "H-69");
    expect(side.axis).toBe("H");
    expect(shapeKey(side.shape)).toBe("45b|45b");
    expect(side.side).toBe("שמאל וימין");
    expect(shapeKey(find(rows, "7520", "L-27").shape)).toBe("90|90");
    expect(shapeKey(find(rows, "7517", "H").shape)).toBe("90|90");
    expect(find(rows, "7520", "L-27").component).toContain("מסילה עליונה");
  });

  it("5600 tilt & turn (t111): frame and sash mitred, beads straight, with the catalog page", () => {
    const rows = cutsOf("t111");
    const frame = find(rows, "6966", "L");
    expect(shapeKey(frame.shape)).toBe("45b|45b");
    expect(frame.status).toBe("catalog");
    expect(frame.source).toBe("קליל 5600 · פרק ב עמ׳ 2");
    expect(frame.component).toBe("משקוף");
    expect(frame.side).toBe("עליון ותחתון");
    expect(shapeKey(find(rows, "6970", "H-136").shape)).toBe("90|90");
  });

  it("5600 door (t113): jambs and leaf sides 45° at the top, 90° at the floor, as a mirrored pair", () => {
    const rows = cutsOf("t113");
    const jamb = find(rows, "6966", "H");
    expect(shapeKey(jamb.shape)).toBe("45b|90");
    expect(jamb.mirrored).toBe(true);
    expect(jamb.source).toBe("קליל 5600 · פרק ב עמ׳ 18");
    expect(shapeKey(find(rows, "7419", "H-32.5").shape)).toBe("45b|90");
    expect(shapeKey(find(rows, "6966", "L").shape)).toBe("45b|45b");
  });

  it("flags a template formula that differs from the catalog", () => {
    const rows = cutsOf("t110");
    const screen = find(rows, "7525", "H-52");
    expect(screen.catalogEq).toBe("H-53");
    expect(shapeKey(screen.shape)).toBe("45b|45b");
  });

  it("never guesses: unknown profiles and ambiguous uses stay 'לאימות'", () => {
    const unknown = resolveCut({ series: ["7600"], makat: "99999", part: { eq: "L-10", label: "", qty: 2 }, profileName: "x" });
    expect(unknown.status).toBe("unverified");
    expect(unknown.shape).toBeNull();
    // 07516 on the width is 90/45 at the outer sashes and 90/90 at the middle sash: an unknown formula is ambiguous.
    const ambiguous = resolveCut({ series: ["7600"], makat: "7516", part: { eq: "L/5-3", label: "", qty: 2 }, profileName: "כנף" });
    expect(ambiguous.status).toBe("unverified");
    const otherSeries = resolveCut({ series: ["s350"], makat: "4301", part: { eq: "L", label: "", qty: 2 }, profileName: "משקוף" });
    expect(otherSeries.notes.join()).toContain("אין עדיין נתוני חיתוך");
  });

  it("a manual override wins and keeps its own position", () => {
    const c = resolveCut({
      series: ["7600"],
      makat: "07516",
      part: { eq: "L/2-33", label: "", qty: 4, cut: { left: "45t", right: "30b", position: "כנף ימין" } },
      profileName: "כנף",
    });
    expect(c.status).toBe("manual");
    expect(shapeKey(c.shape)).toBe("45t|30b");
    expect(c.side).toBe("כנף ימין");
  });

  it("draws the outline as in the catalog icon", () => {
    const pts = shapePolygon({ left: parseEnd("45b")!, right: parseEnd("45b")! }, 100, 10);
    expect(pts).toEqual([
      [10, 0],
      [90, 0],
      [100, 10],
      [0, 10],
    ]);
    const rail = shapePolygon({ left: parseEnd("90")!, right: parseEnd("45t")! }, 100, 10);
    expect(rail).toEqual([
      [0, 0],
      [100, 0],
      [90, 10],
      [0, 10],
    ]);
  });

  it("counts the saw loss of an angled cut along the bar (kerf / sin θ)", () => {
    const mitre = { left: parseEnd("45b")!, right: parseEnd("45b")! };
    const cut = { axis: "L", shape: mitre, status: "catalog", component: "משקוף", side: "", notes: [] } as CutInfo;
    expect(kerfAlongBar({ cut }, 4)).toBeCloseTo(5.657, 3);
    expect(kerfAlongBar({}, 4)).toBe(4);
    // 6000 bar, trims 10+10 → 5980 usable: 5 straight pieces of 1192 fit exactly, mitred ones do not.
    const o = { stockMm: 6000, kerfMm: 4, trimMm: 10, minReusableMm: 0 };
    const straight = optimizeCuts(Array.from({ length: 5 }, () => ({ lengthMm: 1192, label: "" })), o);
    const mitred = optimizeCuts(Array.from({ length: 5 }, () => ({ lengthMm: 1192, label: "", cut })), o);
    expect(straight.bars).toHaveLength(1); // 5 × 1196 = 5980 ≤ 5980
    expect(mitred.bars).toHaveLength(2); // 5 × 1197.66 > 5980
  });
  it("2600 lift-and-slide (kt-2600-b2): sash and interlock mitred, rails and jambs straight", () => {
    const rows = cutsOf("kt-2600-b2");
    expect(shapeKey(find(rows, "7704", "L/2+16").shape)).toBe("45b|45b");
    expect(shapeKey(find(rows, "7705", "H-106").shape)).toBe("45b|45b");
    expect(shapeKey(find(rows, "7707", "L-57").shape)).toBe("90|90");
    expect(find(rows, "7704", "L/2+16").source).toBe("קליל 2600 · פרק ב עמ׳ 2");
  });

  it("4900 door (t102): frame and leaf jambs 45° at the head, 90° at the floor; bottom rail straight", () => {
    const rows = cutsOf("t102");
    expect(shapeKey(find(rows, "5276", "h").shape)).toBe("45b|90");
    expect(shapeKey(find(rows, "5276", "l").shape)).toBe("45b|45b");
    expect(shapeKey(find(rows, "5467", "l-135").shape)).toBe("90|90");
    expect(find(rows, "5276", "h").status).toBe("catalog");
  });

  it("4400 (t5): the shared frame / sash profile 04221 is mitred, from the catalog", () => {
    const rows = cutsOf("t5");
    const sash = rows.find((r) => r.makat.replace(/^0+/, "") === "4221" && r.cut.status === "catalog")!;
    expect(shapeKey(sash.cut.shape)).toBe("45b|45b");
    expect(sash.cut.source).toMatch(/^קליל 4400 · פרק ב עמ׳ /);
  });

  it("4300 mullion 04892 carries the ד18 note for a glazing-bar cross", () => {
    const t = catalog.templates.find((x) => x.parts.some((p) => catalog.profiles.get(p.profileId)!.makat.replace(/^0+/, "") === "4892"))!;
    const cuts = resolveTemplateCuts(t, (id) => catalog.profiles.get(id));
    const i = t.parts.findIndex((p) => catalog.profiles.get(p.profileId)!.makat.replace(/^0+/, "") === "4892");
    expect((cuts[i] as CutInfo).notes.join()).toContain("פרק ד עמ׳ 18");
  });
});
