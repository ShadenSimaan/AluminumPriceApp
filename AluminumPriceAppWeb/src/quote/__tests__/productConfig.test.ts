import { describe, expect, it } from "vitest";
import type { Addon, Profile } from "../../types";
import { createRfqItem } from "../../rfq/presets";
import { ALUMIL_ID, KLIL_ID } from "../manufacturers";
import { addonChangedByHand, configOptions, findProfileFor, profileGroup, withAutoAddons } from "../productConfig";

const p = (id: string, name: string, manufacturerId = KLIL_ID, unitPrice = 1000): Profile => ({ id, name, manufacturerId, unitPrice });
const DREIKIP: Addon = { id: "addon-default-dreikip", name: "מנגנון דרי קיף", price: "650", checked: false };
const MOTOR: Addon = { id: "m", name: "מנוע חשמלי סמפי/נייס", price: "800", checked: false };

describe("product steps", () => {
  it("groups profiles by how they open", () => {
    expect(profileGroup(p("a", "7300 חלון הזזה"))).toBe("sliding");
    expect(profileGroup(p("b", "4300 חלון ציר"))).toBe("casement");
    expect(profileGroup(p("c", "2600 הרם הזז"))).toBe("lift_slide");
  });

  it("offers only the shapes the series' profiles make", () => {
    const opts = configOptions([p("a", "7300 חלון הזזה"), p("b", "7300 חלון הזזה עם תריס")]);
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.every((o) => o.type === "sliding_window" || o.type === "fixed_window" || o.type === "sliding_door")).toBe(true);
    const sliding = opts.find((o) => o.type === "sliding_window")!;
    expect(sliding.profileIds.sort()).toEqual(["a", "b"]);
    expect(opts.some((o) => o.type === "casement_window")).toBe(false);
  });

  it("hinged series offer one and two sashes and tilt-and-turn", () => {
    const opts = configOptions([p("a", "4300 חלון ציר")]);
    expect(opts.some((o) => o.type === "casement_window" && o.panels === 1)).toBe(true);
    expect(opts.some((o) => o.type === "casement_window" && o.panels === 2)).toBe(true);
    expect(opts.some((o) => o.type === "tilt_turn_window")).toBe(true);
    expect(opts.some((o) => o.type === "sliding_window")).toBe(false);
  });
});

describe("automatic add-ons", () => {
  const tilt = createRfqItem({ id: "t", openingType: "tilt_turn_window", unit: "cm", reference: "" });
  const casement = createRfqItem({ id: "c", openingType: "casement_window", unit: "cm", reference: "" });
  const klil = p("k", "4300 חלון ציר");
  const alumil = { ...p("al", "M9660 חלון", ALUMIL_ID), spec: undefined };

  it("ticks the tilt-and-turn mechanism once, and unticks it when the shape changes", () => {
    const on = withAutoAddons([{ ...DREIKIP }, MOTOR], [DREIKIP, MOTOR], tilt, klil);
    expect(on.filter((a) => a.checked).map((a) => a.id)).toEqual([DREIKIP.id]);
    expect(withAutoAddons(on, [DREIKIP, MOTOR], tilt, klil)).toBe(on);
    const off = withAutoAddons(on, [DREIKIP, MOTOR], casement, klil);
    expect(off.find((a) => a.id === DREIKIP.id)?.checked).toBe(false);
  });

  it("does not charge the mechanism when the profile price includes it", () => {
    const res = withAutoAddons([{ ...DREIKIP }], [DREIKIP], tilt, alumil);
    expect(res.find((a) => a.id === DREIKIP.id)?.checked).toBe(false);
  });

  it("keeps a choice made by hand", () => {
    const byHand = [addonChangedByHand({ ...DREIKIP, checked: true }, false)];
    expect(withAutoAddons(byHand, [DREIKIP], tilt, klil)).toBe(byHand);
    const tickedByHand = [addonChangedByHand({ ...DREIKIP }, true)];
    expect(withAutoAddons(tickedByHand, [DREIKIP], casement, klil)[0].checked).toBe(true);
  });
});

describe("import matching", () => {
  const list = [p("a", "7300 חלון הזזה"), p("b", "7300 חלון הזזה עם תריס"), p("c", "4300 חלון ציר")];
  it("finds the profile from a series and the shape", () => {
    expect(findProfileFor("7300", "sliding_window", list).profile?.id).toBe("a");
    expect(findProfileFor("7300", "sliding_window", list, "7300 עם תריס").profile?.id).toBe("b");
    expect(findProfileFor("4300", "casement_window", list).profile?.id).toBe("c");
  });
  it("never reads a size as a series", () => {
    expect(findProfileFor("", "sliding_window", list, "7300 x 1200").profile).toBeUndefined();
  });
});
