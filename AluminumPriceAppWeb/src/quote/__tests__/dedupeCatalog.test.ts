import { describe, expect, it } from "vitest";
import { dedupeCatalog } from "../dedupeCatalog";
import { normalizeState } from "../../appState";
import type { AppState } from "../../types";

const addon = (id: string, name: string, price = "650") => ({ id, name, price, checked: false });

describe("duplicate add-ons and profiles from several copies of the app", () => {
  it("keeps one of each, the same one on every device, and relinks quote lines", () => {
    const state = {
      addons: [addon("b2", "מנגנון דרי קיף"), addon("x9", "מנוע סיני", "300"), addon("a1", "מנגנון דרי קיף"), addon("c3", " מנגנון  דרי קיף ")],
      profiles: [
        { id: "p2", name: "7300 זכוכית ורשת", unitPrice: 1800 },
        { id: "p1", name: "7300 זכוכית ורשת", unitPrice: 1800 },
        { id: "p3", name: "7300 זכוכית ורשת", unitPrice: 1900 },
      ],
      quotes: [{ id: "q", items: [{ id: "l", profileId: "p2" }] }],
      current: { items: [{ id: "l2", profileId: "p2" }] },
    } as unknown as AppState;
    const out = dedupeCatalog(state);
    expect(out.addons.map((a) => a.id)).toEqual(["a1", "x9"]);
    // Different price: a real, separate profile.
    expect(out.profiles.map((p) => p.id)).toEqual(["p1", "p3"]);
    expect(out.quotes[0].items[0].profileId).toBe("p1");
    expect(out.current.items[0].profileId).toBe("p1");
    // Another device with the copies in another order keeps the same ones.
    const other = dedupeCatalog({ ...state, addons: [...state.addons].reverse(), profiles: [...state.profiles].reverse() });
    expect(other.addons.map((a) => a.id).sort()).toEqual(["a1", "x9"]);
    expect(other.profiles.map((p) => p.id).sort()).toEqual(["p1", "p3"]);
    expect(dedupeCatalog(out)).toBe(out);
  });

  it("built-in add-ons and EKLIEN profiles have fixed ids, so fresh copies agree", () => {
    const a = normalizeState({});
    const b = normalizeState({});
    expect(a.addons.map((x) => x.id)).toEqual(b.addons.map((x) => x.id));
    expect(a.profiles.map((x) => x.id)).toEqual(b.profiles.map((x) => x.id));
    // Saved data with the add-ons doubled loads clean.
    const doubled = normalizeState({ ...a, addons: [...a.addons, ...a.addons.map((x, i) => ({ ...x, id: `rnd-${i}` }))] });
    expect(doubled.addons).toHaveLength(a.addons.length);
  });
});
