import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog, normalizeCostingSettings } from "../catalog";
import { makatImageUrl } from "../profileImages";
import { deleteCustomProfile, profileCategory, profileUsage, saveProfileEdit } from "../profileLibrary";
import type { ProfileDef } from "../types";

const fresh = () => structuredClone(DEFAULT_COSTING_SETTINGS);

describe("profile library", () => {
  it("groups profiles by the earliest keyword in the name, unless a group was chosen", () => {
    expect(profileCategory({ name: "מסילה תחתונה עם רשת" })).toBe("מסילות");
    expect(profileCategory({ name: "כנף לרשת" })).toBe("כנפיים");
    expect(profileCategory({ name: "סרגל זיגוג 24" })).toBe("סרגלי זיגוג");
    expect(profileCategory({ name: "משהו" })).toBe("אחר");
    expect(profileCategory({ name: "מסילה", category: "מיוחד" })).toBe("מיוחד");
  });

  it("indexes which templates cut each profile", () => {
    const usage = profileUsage(KLIL_CATALOG.templates);
    const t = KLIL_CATALOG.templates.find((x) => x.parts.length)!;
    const uses = usage.get(t.parts[0].profileId)!;
    expect(uses.some((u) => u.template.id === t.id && u.parts.length >= 1)).toBe(true);
  });

  it("adds a custom profile that shows in the catalog with its photo", () => {
    const p: ProfileDef = { id: "cp-x", series: "9999", makat: "ZX-1", name: " כנף חדשה ", weightGm: 500, supplier: "קליל", image: "data:image/png;base64,AAAA", notes: "" };
    const s = saveProfileEdit(fresh(), p, undefined);
    expect(s.customProfiles).toHaveLength(1);
    expect(s.customProfiles[0].name).toBe("כנף חדשה");
    expect(s.customProfiles[0].notes).toBeUndefined();
    const c = effectiveCatalog(s);
    expect(c.profiles.get("cp-x")?.series).toBe("9999");
    expect(c.series).toContain("9999");
    expect(makatImageUrl("ZX-1")).toBe("data:image/png;base64,AAAA");
    expect(deleteCustomProfile(s, "cp-x").customProfiles).toHaveLength(0);
  });

  it("stores only the changed fields of a catalog profile, and survives save / load", () => {
    const base = effectiveCatalog(fresh()).profiles.get(KLIL_CATALOG.profiles[0].id)!;
    const s = saveProfileEdit(fresh(), { ...base, name: "שם חדש", notes: "הערה", image: "data:image/jpeg;base64,BBBB", hidden: true }, base);
    expect(s.profileOverrides[base.id]).toEqual({ name: "שם חדש", notes: "הערה", image: "data:image/jpeg;base64,BBBB", hidden: true });
    const loaded = normalizeCostingSettings(JSON.parse(JSON.stringify(s)));
    expect(effectiveCatalog(loaded).profiles.get(base.id)).toMatchObject({ name: "שם חדש", hidden: true, makat: base.makat });
    // Saving the catalog values again removes the override.
    expect(saveProfileEdit(s, base, base).profileOverrides[base.id]).toBeUndefined();
  });
});
