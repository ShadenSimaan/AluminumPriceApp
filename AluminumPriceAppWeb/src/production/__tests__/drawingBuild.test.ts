import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog, newProject } from "../catalog";
import { computeProject } from "../compute";
import { buildFromDrawing, hasDivisions } from "../drawingBuild";
import { divisionRulesFor } from "../divisionRules";
import { resolveTemplateCuts, shapeKey } from "../cutShapes";
import { createRfqItem } from "../../rfq/presets";
import type { LineItem } from "../../types";
import type { FrameNode, GlazingNode, PanelNode, RfqItem } from "../../rfq/types";

const glass = (id: string): GlazingNode => ({ kind: "glass", id });
const panel = (id: string, operation: PanelNode["operation"], glazing: GlazingNode = glass(`${id}g`)): PanelNode => ({ kind: "panel", id, operation, glazing });

// Klil 4300 פרק ב עמ׳ 6–7: "כנף אחת עם קבוע צד, עליון ותחתון", L=1500, H=2000.
// H1=400 (top fixed), H2=1200 (middle row), H3=400 (bottom fixed); L1=700 (sash) | L2=800 (fixed with 3 glazing bars,
// H4..H7 = 300). Sizes run from the outer frame edge / divider centre lines, as dimensioned in the catalog.
const layout: FrameNode = {
  kind: "frameSplit",
  id: "rows",
  direction: "rows",
  children: [
    { sizeCm: 40, node: panel("top", "fixed") },
    {
      sizeCm: 120,
      node: {
        kind: "frameSplit",
        id: "mid",
        direction: "columns",
        children: [
          { sizeCm: 70, node: panel("sash", "casement") },
          {
            sizeCm: 80,
            node: panel("side", "fixed", {
              kind: "glassSplit",
              id: "bars",
              direction: "rows",
              children: [30, 30, 30, 30].map((h, i) => ({ sizeCm: h, node: glass(`b${i}`) })),
            }),
          },
        ],
      },
    },
    { sizeCm: 40, node: panel("bottom", "fixed") },
  ],
};

const configuration: RfqItem = { ...createRfqItem({ id: "w1", openingType: "casement_window", unit: "cm", reference: "W-01" }), widthCm: 150, heightCm: 200, layout };
const item: LineItem = {
  id: "w1",
  widthCm: "150",
  heightCm: "200",
  qty: "1",
  unitPrice: "3000",
  addons: [],
  subtotal: 0,
  profileName: "קליל 4300",
  configuration,
};

describe("build from the drawing (חלוקות)", () => {
  const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
  const catalog = effectiveCatalog(settings);
  const template = catalog.templateById.get("t17")!;
  const rules = divisionRulesFor("4300")!;
  const L = 1500, H = 2000, H1 = 400, H2 = 1200, L1 = 700, L2 = 800, H4 = 300, H5 = 300;

  const r = buildFromDrawing({ item, series: "4300", rules, template, catalog, widthMm: L, heightMm: H, glassMm: 4 });
  if (!r.ok) throw new Error(r.reason);
  const { build } = r;
  const makatOf = (id: string) => catalog.profiles.get(id)!.makat.replace(/^0+/, "");
  const lengths = (makat: string) =>
    build.template.parts
      .filter((p) => makatOf(p.profileId) === makat)
      .flatMap((p) => Array(p.qty).fill(Number(p.eq)) as number[])
      .sort((a, b) => a - b);

  it("sees the divisions", () => {
    expect(hasDivisions(item)).toBe(true);
    expect(build).toMatchObject({ mullions: 3, bars: 3, fixedLights: 3, sashes: 1 });
  });

  it("cuts mullions, sash and glazing bars as the catalog formulas", () => {
    expect(lengths("4892")).toEqual([H2 - 8, L - 20, L - 20].sort((a, b) => a - b)); // 04892 L-20 ×2, H2-8
    expect(lengths("4891")).toEqual([L1 - 12, L1 - 12, H2 - 6, H2 - 6].sort((a, b) => a - b)); // כנף L1-12, H2-6
    expect(lengths("5217")).toEqual([L2 - 14, L2 - 14, L2 - 14]); // חציץ זיגוג L2-14 ×3
    expect(lengths("6062")).toEqual([L1 - 74]); // אף מים L1-74
    expect(lengths("4898")).toEqual([L, L, H, H]); // the frame stays from the template
  });

  it("glazes every light as the catalog", () => {
    const sizes = build.template.glass.map((g) => `${g.eqW}x${g.eqH}`).sort();
    expect(sizes).toEqual(
      [
        `${L - 40}x${H1 - 30}`, // top fixed
        `${L - 40}x${H1 - 30}`, // bottom fixed (H3-30)
        `${L1 - 76}x${H2 - 70}`, // sash
        `${L2 - 30}x${H4 - 21}`,
        `${L2 - 30}x${H5 - 15}`,
        `${L2 - 30}x${H5 - 15}`,
        `${L2 - 30}x${H4 - 21}`, // H7-21
      ].sort(),
    );
  });

  it("cuts the glazing beads of the fixed lights as the catalog", () => {
    const beads = [...lengths("5209"), ...lengths("5210")].sort((a, b) => a - b);
    const expected = [
      ...Array(4).fill(L - 30), // top + bottom lights, width
      ...Array(4).fill(H1 - 29), // top + bottom lights, height
      ...Array(8).fill(L2 - 24), // 4 lights between the bars, width
      ...[H4 - 20, H4 - 20, H4 - 20, H4 - 20], // H4, H7
      ...[H5 - 17.5, H5 - 17.5, H5 - 17.5, H5 - 17.5], // H5, H6
    ].sort((a, b) => a - b);
    expect(beads).toEqual(expected);
  });

  it("gives every piece its cut shape from the catalog page", () => {
    const cuts = resolveTemplateCuts(build.template, (id) => catalog.profiles.get(id));
    const at = (makat: string) => build.template.parts.map((p, i) => [p, cuts[i]] as const).filter(([p]) => makatOf(p.profileId) === makat);
    for (const [, c] of at("4892")) expect([c!.status, shapeKey(c!.shape)]).toEqual(["catalog", "90|90"]);
    for (const [, c] of at("4891")) expect([c!.status, shapeKey(c!.shape)]).toEqual(["catalog", "45b|45b"]);
    for (const [, c] of at("5217")) expect([c!.status, shapeKey(c!.shape)]).toEqual(["catalog", "90|90"]);
    expect(at("4891").map(([, c]) => c!.axis).sort()).toEqual(["H", "L"]);
    for (const [, c] of at("4892")) expect(c!.source).toMatch(/4300/);
  });

  it("drives the line cost, the cutting list and the glass order from the drawing", () => {
    const project = newProject("q", settings);
    project.lines.w1 = { templateId: "t17" };
    const c = computeProject({ items: [item], taxPercentText: "18" }, project, settings, catalog);
    const l = c.lines[0];
    expect(l.drawingBuilt).toBe(true);
    expect(l.pieces.filter((p) => p.makat.replace(/^0+/, "") === "4898").every((p) => p.cut?.status === "catalog")).toBe(true);
    expect(l.template?.id).toBe("t17");
    expect(l.requiredVars).toEqual([]); // no H1/L1… to type: the drawing gives them
    expect(l.issues.filter((i) => i.level === "error")).toEqual([]);
    const count = (x: typeof l, makat: string) => x.pieces.filter((p) => p.makat.replace(/^0+/, "") === makat).reduce((s, p) => s + p.count, 0);
    expect(count(l, "5217")).toBe(3);
    expect(count(l, "4892")).toBe(3);
    expect(l.glass.reduce((s, g) => s + g.qty, 0)).toBe(7);
    expect(l.sashCount).toBe(1);

    // One more glazing bar in the drawing → one more bar, one more glass unit and more beads, and a higher cost.
    const more = structuredClone(item);
    const side = ((more.configuration!.layout as any).children[1].node.children[1].node as PanelNode).glazing as any;
    side.children = [24, 24, 24, 24, 24].map((h: number, i: number) => ({ sizeCm: h, node: glass(`m${i}`) }));
    const c2 = computeProject({ items: [more], taxPercentText: "18" }, project, settings, catalog);
    const l2 = c2.lines[0];
    expect(count(l2, "5217")).toBe(4);
    expect(l2.glass.reduce((s, g) => s + g.qty, 0)).toBe(8);
    expect(l2.aluminumNetKg).toBeGreaterThan(l.aluminumNetKg);
  });

  it("can be switched off per line (template formulas only)", () => {
    const project = newProject("q", settings);
    project.lines.w1 = { templateId: "t17", fromDrawing: false, vars: { H1: 400, H2: 1200, H3: 400, H4: 300, H5: 300, H6: 300, H7: 300, L1: 700, L2: 800 } };
    const c = computeProject({ items: [item], taxPercentText: "18" }, project, settings, catalog);
    expect(c.lines[0].drawingBuilt).toBe(false);
  });

  it("does not put a mullion between two sashes that meet (נושק) unless the template has one", () => {
    const pair = structuredClone(item);
    pair.configuration!.layout = {
      kind: "frameSplit",
      id: "c",
      direction: "columns",
      children: [
        { sizeCm: null, node: panel("a", "casement") },
        { sizeCm: null, node: panel("b", "casement") },
      ],
    };
    const t20 = catalog.templateById.get("t20")!; // שתי כנפיים – נושק
    expect(buildFromDrawing({ item: pair, series: "4300", rules, template: t20, catalog, widthMm: L, heightMm: H, glassMm: 4 }).ok).toBe(false);
    // With a mullion in the template (t17) the same drawing is built with a mullion between the sashes.
    const withMullion = buildFromDrawing({ item: pair, series: "4300", rules, template, catalog, widthMm: L, heightMm: H, glassMm: 4 });
    expect(withMullion.ok && withMullion.build.mullions).toBe(1);
  });

  it("leaves sliding drawings to the template and says why", () => {
    const sliding = structuredClone(item);
    sliding.configuration!.layout = {
      kind: "frameSplit",
      id: "c",
      direction: "columns",
      children: [
        { sizeCm: null, node: panel("a", "sliding") },
        { sizeCm: null, node: panel("b", "sliding") },
      ],
    };
    const r2 = buildFromDrawing({ item: sliding, series: "4300", rules, template, catalog, widthMm: L, heightMm: H, glassMm: 4 });
    expect(r2.ok).toBe(false);
  });
});

// Klil 4500 פרק ב עמ׳ 10–11: "דריי-קיפ + קבוע צד" — fixed light L1 on the left, tilt & turn sash L2 on the right.
describe("build from the drawing — 4500 (catalog ב10–11)", () => {
  const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
  const catalog = effectiveCatalog(settings);
  const template = catalog.templateById.get("t33")!;
  const rules = divisionRulesFor("4500")!;
  const L = 1500, H = 1400, L1 = 600, L2 = 900;
  const it4500: LineItem = {
    ...item,
    id: "w2",
    widthCm: "150",
    heightCm: "140",
    profileName: "קליל 4500",
    configuration: {
      ...configuration,
      widthCm: 150,
      heightCm: 140,
      layout: {
        kind: "frameSplit",
        id: "c",
        direction: "columns",
        children: [
          { sizeCm: 60, node: panel("fix", "fixed") },
          { sizeCm: 90, node: panel("dk", "tilt_turn") },
        ],
      },
    },
  };
  const r = buildFromDrawing({ item: it4500, series: "4500", rules, template, catalog, widthMm: L, heightMm: H, glassMm: 20 });
  if (!r.ok) throw new Error(r.reason);
  const t = r.build.template;
  const makatOf = (id: string) => catalog.profiles.get(id)!.makat.replace(/^0+/, "");
  const lengths = (makat: string) =>
    t.parts
      .filter((p) => makatOf(p.profileId) === makat)
      .flatMap((p) => Array(p.qty).fill(Number(p.eq)) as number[])
      .sort((a, b) => a - b);
  const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

  it("matches the catalog formulas", () => {
    expect(lengths("2955")).toEqual([H - 46]);
    expect(lengths("3847")).toEqual(sorted([L2 - 43, L2 - 43, H - 45, H - 45]));
    expect(lengths("2894")).toEqual(sorted([L2 - 133, L2 - 133, H - 173, H - 173]));
    expect(lengths("2942")).toEqual(sorted([L1 - 54, L1 - 54, H - 94, H - 94]));
    expect(lengths("3403")).toEqual(sorted([L, L, H, H]));
    expect(lengths("3413")).toEqual(sorted([L + 60, L + 60, H + 60, H + 60]));
    expect(t.glass.map((g) => `${g.eqW}x${g.eqH}`).sort()).toEqual([`${L1 - 64}x${H - 66}`, `${L2 - 143}x${H - 145}`].sort());
  });

  it("marks the inferred values for checking", () => {
    expect(r.build.issues.some((i) => i.text.includes("טרם אומתו"))).toBe(true);
  });
});

// Klil 4400: frame and sash are the same profile (04221); two tilt & turn sashes with a mullion 04574 between them.
describe("build from the drawing — 4400", () => {
  const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
  const catalog = effectiveCatalog(settings);
  const template = catalog.templateById.get("t96")!; // has the mullion 04574
  const rules = divisionRulesFor("4400")!;
  const L = 1500, H = 1400;
  const two = (a: PanelNode["operation"], b: PanelNode["operation"]): LineItem => ({
    ...item,
    id: "w3",
    configuration: {
      ...configuration,
      layout: {
        kind: "frameSplit",
        id: "c",
        direction: "columns",
        children: [
          { sizeCm: 75, node: panel("a", a) },
          { sizeCm: 75, node: panel("b", b) },
        ],
      },
    },
  });
  const makatOf = (id: string) => catalog.profiles.get(id)!.makat.replace(/^0+/, "");

  it("keeps the frame, rebuilds the sashes from the same profile, and picks the bead by glass thickness", () => {
    const r = buildFromDrawing({ item: two("tilt_turn", "tilt_turn"), series: "4400", rules, template, catalog, widthMm: L, heightMm: H, glassMm: 6 });
    if (!r.ok) throw new Error(r.reason);
    const lengths = (makat: string) =>
      r.build.template.parts.filter((p) => makatOf(p.profileId) === makat).flatMap((p) => Array(p.qty).fill(Number(p.eq)) as number[]).sort((a, b) => a - b);
    const sw = 750 - 21 - 22;
    expect(lengths("4221")).toEqual([sw, sw, sw, sw, H - 42, H - 42, H - 42, H - 42, L + 35, L + 35, H + 35, H + 35].sort((a, b) => a - b));
    expect(lengths("4574")).toEqual([H - 46]);
    expect(lengths("2775")).toEqual([sw - 89, sw - 89, sw - 89, sw - 89, H - 42 - 127, H - 42 - 127, H - 42 - 127, H - 42 - 127].sort((a, b) => a - b));
    expect(lengths("4220")).toEqual([sw - 60, sw - 60]);
    expect(r.build.template.glass.map((g) => `${g.eqW}x${g.eqH}`)).toEqual([`${sw - 99}x${H - 42 - 99}`, `${sw - 99}x${H - 42 - 99}`]);
    expect(r.build.issues.some((i) => i.text.includes("רשת אינה נבנית"))).toBe(true);
    const thick = buildFromDrawing({ item: two("tilt_turn", "tilt_turn"), series: "4400", rules, template, catalog, widthMm: L, heightMm: H, glassMm: 24 });
    expect(thick.ok && thick.build.template.parts.some((p) => makatOf(p.profileId) === "4576")).toBe(true);
  });

  it("leaves a 4400 fixed light to the template (no catalog glass formula)", () => {
    const r = buildFromDrawing({ item: two("fixed", "tilt_turn"), series: "4400", rules, template, catalog, widthMm: L, heightMm: H, glassMm: 6 });
    expect(r.ok).toBe(false);
  });
});
