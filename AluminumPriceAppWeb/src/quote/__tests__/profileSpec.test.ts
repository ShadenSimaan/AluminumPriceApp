import { describe, expect, it } from "vitest";
import { analyzeProfileName, buildProfileName, isValidSpec, organizeProfiles, profileIssues, type LinkCatalog } from "../profileSpec";
import { KLIL_CATALOG, DEFAULT_COSTING_SETTINGS, effectiveCatalog } from "../../production/catalog";
import { templateKind } from "../../production/matching";
import { computeProject } from "../../production/compute";
import { newProject } from "../../production/catalog";
import { ALUMIL_ID, EKLEIN_ID, KLIL_ID } from "../manufacturers";
import type { LineItem, Profile } from "../../types";

const link: LinkCatalog = {
  templateSeries: new Set(KLIL_CATALOG.templates.map((t) => t.series)),
  templates: KLIL_CATALOG.templates,
  kindOf: templateKind,
};

function organize(name: string, manufacturerId?: string, unitPrice = 1000): Profile {
  return organizeProfiles([{ id: name, name, unitPrice, manufacturerId }], link)[0];
}

describe("analyzeProfileName", () => {
  it("reads series, product, screen and shutter from a price-list name", () => {
    const s = analyzeProfileName("7300 זכוכית ורשת ותריס אור", KLIL_ID);
    expect(s).toMatchObject({ category: "window", series: "7300", opening: "sliding", glass: true, screen: true, shutter: "roller" });
  });

  it("treats 9960 as the Alumil SMARTIA M9660 system and notes the correction", () => {
    const s = analyzeProfileName("חלון M9960 ALUMIL", ALUMIL_ID);
    expect(s.series).toBe("M9660");
    expect(s.opening).toBe("tilt_turn");
    expect(s.notes.join(" ")).toContain("M9660");
  });

  it("fills in the company from the series when it is missing", () => {
    expect(analyzeProfileName("חלון  דלת 9200 עם  ארגז ו תריס אור").manufacturerId).toBe(KLIL_ID);
    expect(analyzeProfileName("דלת הרם הזז 560 עם תריס אור").manufacturerId).toBe(ALUMIL_ID);
    expect(analyzeProfileName("EKLIEN", EKLEIN_ID).category).toBe("entrance_door");
  });

  it("keeps two series written together", () => {
    const s = analyzeProfileName("7500 -7300 זכוכית עם תריס 1200", KLIL_ID);
    expect([s.series, s.altSeries, s.shutter]).toEqual(["7500", "7300", "louver_1200"]);
  });

  it("does not read shutter model 1200 as a series", () => {
    expect(analyzeProfileName("חלון 5600 עם תריס 1200", KLIL_ID).series).toBe("5600");
  });

  it("classifies non-window items", () => {
    expect(analyzeProfileName("פרגולה רפפה חשמלית").category).toBe("pergola");
    expect(analyzeProfileName("מעקה זכוכית  בטחון 4+4").category).toBe("railing");
    expect(analyzeProfileName("החלפת  זכוכית בדודית").category).toBe("service");
    expect(analyzeProfileName("ארגז תריס  חצוני").category).toBe("shutter_box");
    expect(analyzeProfileName("קבוע  4300  רק זכוכית", KLIL_ID).category).toBe("fixed");
    expect(analyzeProfileName("1700 חלון מ 30 ותריס אור וקבוע תחתון", KLIL_ID).category).toBe("window");
  });
});

describe("buildProfileName", () => {
  it.each([
    ["1700 זכוכית ורשת ותריס אור", KLIL_ID, "1700 חלון הזזה — זכוכית, רשת ותריס אור"],
    ["5600 כנף ורשת", KLIL_ID, "5600 חלון ציר — זכוכית ורשת"],
    ["קבוע  4300  רק זכוכית", KLIL_ID, "4300 קבוע — זכוכית בלבד"],
    ["4400  חלון קבוע זכוכית  בטחון 4+4", KLIL_ID, "4400 קבוע — זכוכית בטחון 4+4"],
    ["1700 חלון מ 30 ותריס אור וקבוע תחתון", KLIL_ID, "1700 חלון הזזה עם קבוע תחתון ומונובלוק 30 — זכוכית ותריס אור"],
    ["דלת הרם הזז 560 עם תריס אור", undefined, "S560 דלת הרם-הזז — זכוכית ותריס אור"],
    ["7600", KLIL_ID, "7600 חלון הזזה"],
    ["EKLIEN", EKLEIN_ID, "EKLEIN דלת כניסה"],
    ["החלפת  זכוכית בדודית", undefined, "החלפת זכוכית בידודית"],
  ])("%s → %s", (name, mfr, expected) => {
    const p = organize(name, mfr);
    expect(p.name).toBe(expected);
    expect(p.originalName).toBe(name);
    expect(buildProfileName(p.spec!, name)).toBe(expected);
  });
});

describe("production link", () => {
  it("links a window to the window templates of its series", () => {
    const p = organize("7300 זכוכית ורשת", KLIL_ID);
    expect(p.spec!.production.series).toBe("7300");
    const names = p.spec!.production.templateIds.map((id) => KLIL_CATALOG.templates.find((t) => t.id === id)!.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => !n.startsWith("דלת"))).toBe(true);
  });

  it("links a door to door templates and a monoblock window to monoblock templates", () => {
    const door = organize("4900 דלת כנף אחת", KLIL_ID);
    expect(door.spec!.production.templateIds).toEqual(["t102"]);
    const mono = organize("1700 חלון מ 30 ותריס אור וקבוע תחתון", KLIL_ID);
    for (const id of mono.spec!.production.templateIds) {
      expect(KLIL_CATALOG.templates.find((t) => t.id === id)!.name).toMatch(/מונובלוק 30/);
    }
  });

  it("does not link a two-leaf door to a one-leaf template", () => {
    expect(organize("4400 דלת שתי כנפים", KLIL_ID).spec!.production.templateIds).toEqual([]);
  });

  it("uses the first series with templates, or the Alumin-Packer spelling", () => {
    expect(organize("7500 -7300 זכוכית עם תריס 1200", KLIL_ID).spec!.production.series).toBe("7500"); // its own catalogue templates
    expect(organize("7800 -7300 זכוכית עם תריס 1200", KLIL_ID).spec!.production.series).toBe("7300");
    expect(organize("חלון דלת S350 ALUMIL", ALUMIL_ID).spec!.production.series).toBe("S350"); // the Alumil technical catalogue first (the Alumin-Packer "s350" stays as a fallback)
    expect(organize("חלון  דלת 9200 עם  ארגז ו תריס אור").spec!.production.series).toBe("9000");
  });

  it("reports series without cutting templates and missing prices", () => {
    const list = [organize("7800 חלון זכוכית ורשת", KLIL_ID), organize("4400 דלת  חד כנפית", KLIL_ID, 0)];
    const texts = profileIssues(list, new Set(["4400"])).map((i) => i.text);
    expect(texts).toContain("אין תבניות חיתוך לסדרה 7800");
    expect(texts).toContain("מחיר 0");
  });

  it("marks duplicates after renaming", () => {
    const out = organizeProfiles(
      [
        { id: "a", name: "חלון ממד תקני הזזה", unitPrice: 2500 },
        { id: "b", name: "חלון ממד תקני הזזה", unitPrice: 2500 },
      ],
      link
    );
    expect(out.every((p) => p.spec!.notes.some((n) => n.startsWith("כפול")))).toBe(true);
  });

  it("re-analyzes a malformed saved spec and leaves a valid one alone", () => {
    const broken = { id: "x", name: "7300 זכוכית", unitPrice: 1, spec: { category: "window" } } as unknown as Profile;
    expect(isValidSpec(organizeProfiles([broken], link)[0].spec)).toBe(true);
    const good = organize("7300 זכוכית ורשת", KLIL_ID);
    const edited = { ...good, name: "שם שלי" };
    expect(organizeProfiles([edited], link, { rename: true })[0].name).toBe("שם שלי");
  });

  it("the cost engine builds the line from the profile's linked templates", () => {
    const settings = DEFAULT_COSTING_SETTINGS;
    const catalog = effectiveCatalog(settings);
    const profile = organize("4900 דלת כנף אחת", KLIL_ID);
    // The line text names no series at all: only the profile link can find the template.
    const item: LineItem = {
      id: "l1",
      widthCm: "100",
      heightCm: "220",
      qty: "1",
      profileId: profile.id,
      profileName: "דלת כניסה לבית",
      unitPrice: "3500",
      addons: [],
      subtotal: 0,
    };
    const project = newProject("q1", settings);
    const r = computeProject({ items: [item], taxPercentText: "18" }, project, settings, catalog, [profile]);
    expect(r.lines[0].template?.id).toBe("t102");
    expect(r.lines[0].series).toBe("4900");
  });

  it("a service line is not asked for a cutting template", () => {
    const settings = DEFAULT_COSTING_SETTINGS;
    const profile = organize("החלפת  זכוכית בדודית");
    const item: LineItem = { id: "l1", widthCm: "100", heightCm: "100", qty: "1", profileId: profile.id, profileName: profile.name, unitPrice: "250", addons: [], subtotal: 0 };
    const r = computeProject({ items: [item], taxPercentText: "18" }, newProject("q", settings), settings, effectiveCatalog(settings), [profile]);
    expect(r.lines[0].issues.some((i) => i.level === "warn" && i.text.includes("תבנית"))).toBe(false);
  });
});
