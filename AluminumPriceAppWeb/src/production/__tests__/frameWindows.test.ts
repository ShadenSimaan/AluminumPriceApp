import { describe, expect, it } from "vitest";
import { freeWindows } from "../frameWindows";

const w = (id: string, widthCm: number, heightCm: number, qty = 1) => ({ id, widthCm, heightCm, qty });
const list = [w("a", 100, 100), w("b", 200, 150, 3), w("c", 0, 0), w("d", 90, 210), w("cancelled", 50, 50, 0)];

describe("windows that still need a frame", () => {
  it("leaves out linked, cancelled and unsized windows, and counts what is left", () => {
    const frames = [{ id: "f1", lineId: "a", qty: 1 }, { id: "f2", lineId: "b", qty: 1 }, { id: "f3", qty: 1 }];
    expect(freeWindows(list, frames).map((x) => [x.id, x.left])).toEqual([["b", 2], ["d", 1]]);
    expect(freeWindows(list, frames, { except: "f1" }).map((x) => x.id)).toEqual(["a", "b", "d"]);
  });
  it("puts the closest size first", () => {
    expect(freeWindows(list, [], { sizeCm: { width: 92, height: 208 } })[0].id).toBe("d");
  });
});
