import { describe, expect, it } from "vitest";
import type { Profile } from "../../types";
import { createRfqItem } from "../../rfq/presets";
import { panelLeaves } from "../../rfq/layout";
import { applySuggestionToConfig, mirrorOpening, preferredType, profileWindowSuggestion, reshape, shapeInfo } from "../profileWindow";

const profile = (name: string): Profile => ({ id: name, name, unitPrice: 1000 });

describe("profileWindowSuggestion", () => {
  it("draws a sliding window for a Klil sliding series", () => {
    const s = profileWindowSuggestion(profile("7300 חלון הזזה — זכוכית ורשת"))!;
    expect(s.types[0]).toBe("sliding_window");
    expect(s.types).not.toContain("sliding_door");
    expect(profileWindowSuggestion(profile("7300"))!.types).toContain("sliding_door");
    expect(s.reason).toContain("7300");
    expect(s.screen).toBe(true);
  });

  it("offers hinged shapes for a hinged series and doors first for a door profile", () => {
    expect(profileWindowSuggestion(profile("4500 חלון ציר"))!.types.slice(0, 3)).toEqual(["casement_window", "tilt_turn_window", "top_hung_window"]);
    expect(profileWindowSuggestion(profile("דלת 4300 שתי כנפיים"))!.types[0]).toBe("hinged_door_double");
    expect(profileWindowSuggestion(profile("M9660 דריי קיפ"))!.types[0]).toBe("tilt_turn_window");
    expect(profileWindowSuggestion(profile("2600 הרם הזז"))!.types[0]).toBe("sliding_door");
  });

  it("reads sash count, lights and shutters from the name", () => {
    const s = profileWindowSuggestion(profile("7500 3 נתיבים קבוע עליון תריס אור"))!;
    expect(s.panels).toBe(3);
    expect(s.structure).toBe("top_light");
    expect(s.shutter).toBe(true);
  });

  it("has no drawing for products that are not windows, and nothing for unknown names", () => {
    expect(profileWindowSuggestion(profile("פרגולה אלומיניום"))!.noDrawing).toBe(true);
    expect(profileWindowSuggestion(profile("משהו כללי"))).toBeUndefined();
  });

  it("turns a tall sliding window into the sliding door of the same system", () => {
    const s = profileWindowSuggestion(profile("7300"))!;
    expect(preferredType(s, 120)).toBe("sliding_window");
    expect(preferredType(s, 220)).toBe("sliding_door");
    // The name says window: a tall window stays a window.
    expect(preferredType(profileWindowSuggestion(profile("7300 חלון הזזה"))!, 230)).toBe("sliding_window");
  });
});

describe("quick shape controls", () => {
  const base = () => createRfqItem({ id: "x", openingType: "sliding_window", unit: "cm", reference: "W-01", withDefaultSize: true });

  it("applies the profile's sash count and top light", () => {
    const cfg = applySuggestionToConfig(base(), profileWindowSuggestion(profile("7500 3 נתיבים קבוע עליון"))!);
    expect(shapeInfo(cfg)).toMatchObject({ structure: "top_light", count: 3 });
    expect(panelLeaves(cfg.layout)).toHaveLength(4);
  });

  it("changes sashes and structure, and mirrors the opening", () => {
    let cfg = reshape(base(), "bottom_fixed", 4);
    expect(shapeInfo(cfg)).toMatchObject({ structure: "bottom_fixed", count: 4 });
    cfg = reshape(cfg, "plain", 2);
    expect(shapeInfo(cfg)).toMatchObject({ structure: "plain", count: 2 });
    const dirs = panelLeaves(cfg.layout).map((p) => p.slideDirection);
    expect(panelLeaves(mirrorOpening(cfg).layout).map((p) => p.slideDirection)).toEqual(dirs.map((d) => (d === "left" ? "right" : "left")));
  });
});
