import { describe, expect, it } from "vitest";
import { DEFAULT_STATE } from "../../appState";
import type { AppState, LineItem, Profile } from "../../types";
import { createRfqItem } from "../../rfq/presets";
import { numberedGlass, setGlassOverride } from "../../rfq/layout";
import { DEFAULT_BLINDS_RATES } from "../blinds";
import { compactProductCardRows } from "../customerSpecs";
import { toCustomerPdfItem } from "../customerPayload";
import { applyEklienToLine, DEFAULT_EKLIEN_DEFAULTS, defaultEklienConfig } from "../eklienPricing";
import { withoutEklienText } from "../eklienText";
import { afterGlassEdit, buildFromSpec, changeGlass, hasGlass, specOfGlass, type GlassChoice } from "../glassChange";
import { analyzeProfileName } from "../profileSpec";
import { parseLooseNumber } from "../pricing";
import { cleanSwappedLines, swapLineProfile, swapQuoteProfiles } from "../remapQuote";

let n = 0;
const newId = () => `n${++n}`;
const prof = (id: string, name: string, manufacturerId: string, unitPrice = 3000): Profile => ({ id, name, unitPrice, manufacturerId, spec: { ...analyzeProfileName(name), production: { templateIds: [] } } }) as Profile;
const klil = prof("k", "7600 חלון הזזה — זכוכית", "mfr-klil");
const klil7000 = prof("k7", "7000 חלון הזזה — זכוכית", "mfr-klil");
const ek = prof("e", "EKLIEN AWR75", "mfr-eklein", 0);
const profiles = [klil, klil7000, ek];
const swap = { eklien: DEFAULT_EKLIEN_DEFAULTS, blinds: DEFAULT_BLINDS_RATES, newId };
const settings = DEFAULT_STATE.production.settings;
const ctx = { profiles, settings, newId };

const window = (patch: Partial<LineItem> = {}): LineItem => {
  const cfg = createRfqItem({ openingType: "casement_window", widthCm: 200, heightCm: 150 } as never);
  return { id: newId(), widthCm: "200", heightCm: "150", qty: "1", unitPrice: "3000", priceBasis: "per_m2", addons: [], subtotal: 0, configuration: { ...cfg, widthCm: 200, heightCm: 150 }, ...patch };
};
const eklienWindow = (): LineItem => {
  const w = window();
  const spec = { ...w.configuration!.glassSpec, construction: "double" as const, coatings: ["low_e" as const, "uv" as const] };
  w.configuration = { ...w.configuration!, glassSpec: spec, shading: [{ id: "s", type: "interior", operation: "motorized", color: "", customType: "", appliesTo: [], notes: "" } as never] };
  return applyEklienToLine(w, { ...defaultEklienConfig("casement_window", DEFAULT_EKLIEN_DEFAULTS), seriesId: "AWR75", glassOptions: ["lowE"], blinds: true, blindsMotors: 1 }, parseLooseNumber);
};
const pdfText = (l: LineItem) => JSON.stringify([toCustomerPdfItem(l).details, compactProductCardRows(toCustomerPdfItem(l))]);

describe("moving a line to another company's profile", () => {
  it("leaves nothing of EKLIEN on the customer document", () => {
    const line = eklienWindow();
    expect(pdfText(line)).toMatch(/EKLIEN.*Low-E/);
    const [next] = swapQuoteProfiles([{ ...line, profileId: "x" }], { x: "k" }, profiles, swap);
    expect(next.eklien).toBeUndefined();
    expect(pdfText(next)).not.toMatch(/EKLIEN|Low-E|HOPO|UV|דופן/);
    expect(pdfText(next)).toContain("7600");
    // Its blinds stay, at the new company's price: 3 m² × 1800.
    expect(next.addons).toMatchObject([{ blinds: "electric", price: "5400" }]);
    expect(next.subtotal).toBe(9000 + 5400);
  });

  it("keeps notes typed by the user, also inside an edited or older text", () => {
    const old = "חלון ציר EKLIEN AWR75 עם נתק תרמי · דופן 1.8 מ״מ · זכוכית 5+16A+5, ציפוי Low-E (כסף יחיד) · 2 כנפיים נפתחות, פרזול HOPO · לתאם גוון · צילון\nקומה 2";
    expect(withoutEklienText(old)).toBe("לתאם גוון\nקומה 2");
    expect(withoutEklienText("זכוכית מהמחסן · לשאול את EKLIEN")).toBe("זכוכית מהמחסן · לשאול את EKLIEN");
    expect(withoutEklienText(undefined)).toBe("");
  });

  it("writes the EKLIEN text and price when moving to EKLIEN", () => {
    const next = swapLineProfile(changeGlass([window({ profileId: "k" })], new Set([`n${n}`]), { glass: { typeId: "low_e", tempered: false, argon: false, addPerM2: 50 } }, ctx)[0], ek, swap);
    expect(next.details).toMatch(/EKLIEN AWR75/);
    expect(next.addons).toEqual([]);
    expect(next.priceBasis).toBe("per_unit");
  });

  it("cleans quotations changed before, without touching prices, once", () => {
    const stale = { ...eklienWindow(), profileId: "k", profileName: klil.name, manualUnitPrice: undefined, unitPrice: "3000", priceBasis: "per_m2" as const, subtotal: 9000 };
    const fine = eklienWindow();
    const state = { ...DEFAULT_STATE, profiles, quotes: [{ id: "q", items: [stale, fine] }] } as unknown as AppState;
    const next = cleanSwappedLines(state);
    expect(next.quotes[0].items[0]).toMatchObject({ details: "", subtotal: 9000, addons: stale.addons });
    expect(next.quotes[0].items[0].eklien).toBeUndefined();
    expect(next.quotes[0].items[1]).toBe(fine);
    expect(cleanSwappedLines(next)).toBe(next);
  });
});

describe("one glass for many windows", () => {
  const choice = (patch: Partial<GlassChoice> = {}): GlassChoice => ({ typeId: "low_e", tempered: true, argon: true, addPerM2: 0, ...patch });

  it("gives each window its own series' build-up and changes only the chosen ones", () => {
    const items = [window({ profileId: "k", details: "קומה 1" }), window({ profileId: "k7" }), window({ profileId: "k" })];
    const next = changeGlass(items, new Set([items[0].id, items[1].id]), { glass: choice() }, ctx);
    expect(next[0].details).toBe("זכוכית: בידודית 6-12-6 מ״מ · Low-E · מחוסמת · גז ארגון\nקומה 1");
    expect(next[1].details).toContain("4-6-4");
    expect(next[2]).toBe(items[2]);
    const again = changeGlass(next, new Set([items[0].id]), { glass: choice({ typeId: "clear", tempered: false, argon: false }) }, ctx);
    expect(again[0].details).toBe("זכוכית: בידודית 6-12-6 מ״מ · שקופה\nקומה 1");
    const card = compactProductCardRows(toCustomerPdfItem(next[0]));
    expect(card.find((r) => r.label === "זכוכית")?.value).toMatch(/Low-E.*6-12-6 מ״מ · גז ארגון$/);
    expect(card.find((r) => r.label === "הערות")?.value).toBe("קומה 1");
  });

  it("reaches production, and replaces glass set for single sections", () => {
    const w = window({ profileId: "k" });
    const id = numberedGlass(w.configuration!.layout)[0].glass.id;
    w.configuration = { ...w.configuration!, glass: "5-5", layout: setGlassOverride(w.configuration!.layout, id, w.configuration!.glassSpec) };
    const [next] = changeGlass([w], new Set([w.id]), { glass: choice({ build: { outer: "4+4", gapMm: 10, inner: "5" } }) }, ctx);
    expect(next.configuration!.glass).toBe("");
    expect(numberedGlass(next.configuration!.layout)[0].glass.override).toBeUndefined();
    expect(buildFromSpec(next.configuration!.glassSpec, settings.glassTypes)).toEqual({ outer: { thickness: "4+4", typeId: "low_e", tempered: true }, gapMm: 10, inner: { thickness: "5", typeId: "clear", tempered: true }, spacer: "aluminum", argon: true });
    for (const t of settings.glassTypes) expect(buildFromSpec(specOfGlass(t.id, { outer: { thickness: "6", typeId: t.id } }, settings.glassTypes), settings.glassTypes)?.outer.typeId).toBe(t.id);
    expect(buildFromSpec(window().configuration!.glassSpec, settings.glassTypes)).toBeUndefined();
  });

  it("adds the price per m² once, following the size", () => {
    const w = window({ profileId: "k" });
    const ids = new Set([w.id]);
    const once = changeGlass(changeGlass([w], ids, { glass: choice({ addPerM2: 100 }) }, ctx), ids, { glass: choice({ addPerM2: 200 }) }, ctx);
    expect(once[0].addons).toHaveLength(1);
    expect(once[0].subtotal).toBe(9000 + 600);
    expect(changeGlass(once, ids, { glass: choice() }, ctx)[0].subtotal).toBe(9000);
  });

  it("changes EKLIEN windows by their own list", () => {
    const l = eklienWindow();
    const [next] = changeGlass([l], new Set([l.id]), { glass: choice(), eklien: { glassId: "triple", options: ["argon"] } }, ctx);
    expect(next.details).toContain("זכוכית 5+12A+5+12A+5, מילוי גז ארגון 95%");
    expect(next.details).not.toContain("Low-E");
    expect(next.configuration!.glassSpec).toMatchObject({ construction: "triple", coatings: [] });
    expect(next.addons).toEqual([]);
    expect(Number(next.manualUnitPrice)).toBeGreaterThan(Number(l.manualUnitPrice));
  });

  it("drops the written line when the glass is edited in the drawing, and skips lines without glass", () => {
    const w = window({ profileId: "k" });
    const [next] = changeGlass([w], new Set([w.id]), { glass: choice() }, ctx);
    expect(afterGlassEdit(next.configuration, next)).toBe(next);
    expect(afterGlassEdit(next.configuration, { ...next, configuration: { ...next.configuration!, glass: "8" } }).details).toBe("");
    expect(hasGlass({ ...w, configuration: undefined, profileId: undefined, profileName: "התקנה" }, profiles)).toBe(false);
  });
});
