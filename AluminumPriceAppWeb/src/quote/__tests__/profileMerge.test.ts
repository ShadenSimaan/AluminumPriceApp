import { describe, expect, it } from "vitest";
import type { AppState, Profile, Quote } from "../../types";
import { organizeProfiles, linkProduction, analyzeProfileName } from "../profileSpec";
import { linkCatalog, DEFAULT_COSTING_SETTINGS } from "../../production/catalog";
import { dedupeProfiles } from "../dedupeCatalog";
import { duplicateProfileGroups, mergeProfileGroups, profileUses } from "../profileMerge";
import { hasEklienLines, ensureSupplierRequest } from "../../projects/projects";
import { DEFAULT_STATE } from "../../appState";
import { defaultEklienConfig, DEFAULT_EKLIEN_DEFAULTS } from "../eklienPricing";

const catalog = linkCatalog(DEFAULT_COSTING_SETTINGS);
const organize = (list: Profile[], rename = false) => organizeProfiles(list, catalog, { rename });

describe("duplicate price profiles", () => {
  const list = organize([
    { id: "profile-default-7", name: "7600 זכוכית", unitPrice: 3000, manufacturerId: "mfr-klil" },
    { id: "b", name: "7600 חלון הזזה — זכוכית", unitPrice: 3000, manufacturerId: "mfr-klil", originalName: "7600 זכוכית" },
    { id: "c", name: "7600", unitPrice: 2500, manufacturerId: "mfr-klil" },
    { id: "d", name: "7600 זכוכית ותריס אור", unitPrice: 3800, manufacturerId: "mfr-klil" },
    { id: "e", name: "חלון דלת 7600 עם תריס רפפה 1200", unitPrice: 4200, manufacturerId: "mfr-klil" },
  ]);

  it("merges the same product at the same price into one, with the clearer name", () => {
    const { profiles, removed } = dedupeProfiles(list);
    expect(profiles).toHaveLength(4);
    expect(removed.get("b")).toBe("profile-default-7");
    const kept = profiles.find((p) => p.id === "profile-default-7")!;
    expect(kept.name).toBe("7600 חלון הזזה — זכוכית");
    expect(kept.spec?.notes.some((n) => n.startsWith("כפול"))).toBe(false);
  });

  it("lists the same product at another price for the user to choose, never merging it alone", () => {
    const { profiles } = dedupeProfiles(list);
    const groups = duplicateProfileGroups(profiles, { c: 5, "profile-default-7": 18 });
    expect(groups).toHaveLength(1);
    expect(groups[0].samePrice).toBe(false);
    expect(groups[0].keep.id).toBe("profile-default-7");
    expect(groups[0].others.map((p) => p.id)).toEqual(["c"]);
  });

  it("moves quote lines to the kept profile and keeps their issued prices", () => {
    const { profiles } = dedupeProfiles(list);
    const quote = { id: "q1", items: [{ id: "l1", profileId: "c", profileName: "7600", unitPrice: "2500", widthCm: "100", heightCm: "100", qty: "1", addons: [] }] } as unknown as Quote;
    const state = { ...DEFAULT_STATE, profiles, quotes: [quote] } as AppState;
    const g = duplicateProfileGroups(profiles, profileUses(state))[0];
    const next = mergeProfileGroups(state, [{ keep: g.keep, others: g.others, price: 3000 }]);
    expect(next.profiles).toHaveLength(profiles.length - 1);
    const kept = next.profiles.find((p) => p.id === g.keep.id)!;
    expect(kept).toMatchObject({ unitPrice: 3000, name: "7600 חלון הזזה — זכוכית" });
    expect(next.quotes[0].items[0]).toMatchObject({ profileId: g.keep.id, unitPrice: "2500", profileName: "7600" });
  });
});

describe("cutting formulas from the Klil / Alumil catalogues", () => {
  it("links Alumil S350 to its technical catalogue and Klil 2600 to its lift-and-slide cut sheets", () => {
    const s350 = linkProduction(analyzeProfileName("S350 חלון/דלת הזזה זכוכית", "mfr-alumil"), catalog);
    expect(s350.series).toBe("S350");
    expect(s350.templateIds.length).toBeGreaterThan(1);
    const l2600 = linkProduction(analyzeProfileName("2600 חלון/דלת הרם-הזז זכוכית", "mfr-klil"), catalog);
    expect(l2600.series).toBe("2600");
    expect(l2600.templateIds.length).toBeGreaterThan(0);
  });
});

describe("supplier requests are for EKLIEN only", () => {
  const state = { ...DEFAULT_STATE, profiles: organize([{ id: "k", name: "7300 זכוכית ורשת", unitPrice: 1800, manufacturerId: "mfr-klil" }]) } as AppState;
  const line = (extra: object) => ({ id: Math.random().toString(), widthCm: "100", heightCm: "100", qty: "1", unitPrice: "1", addons: [], ...extra });
  it("a Klil-only job gets no request; a job with an EKLIEN line gets one with only that line", () => {
    const klil = { id: "q1", status: "approved", documentType: "quote", items: [line({ profileId: "k" })] } as unknown as Quote;
    expect(hasEklienLines(klil, state)).toBe(false);
    expect(ensureSupplierRequest({ ...state, quotes: [klil] }, "q1").supplierRequests).toHaveLength(0);
    const mixed = { ...klil, id: "q2", items: [line({ profileId: "k" }), line({ eklien: { ...defaultEklienConfig("casement_window" as never, DEFAULT_EKLIEN_DEFAULTS), seriesId: "AWR75" }, profileName: "EKLIEN AWR75" })] } as unknown as Quote;
    expect(hasEklienLines(mixed, state)).toBe(true);
    const next = ensureSupplierRequest({ ...state, quotes: [mixed] }, "q2");
    expect(next.supplierRequests).toHaveLength(1);
    expect(next.supplierRequests[0].items).toHaveLength(1);
  });
});
