import { describe, expect, it } from "vitest";
import { chooseStartupSource, stateHasData, type SavedState } from "../storage";

const withData = (savedAt?: number) => ({ customers: [{ id: "c1" }], quotes: [], savedAt }) as unknown as SavedState;
const empty = (savedAt?: number) => ({ customers: [], quotes: [], savedAt }) as unknown as SavedState;

describe("startup data source", () => {
  it("detects real data", () => {
    expect(stateHasData(withData())).toBe(true);
    expect(stateHasData(empty())).toBe(false);
    expect(stateHasData(null)).toBe(false);
  });

  it("never lets a newer empty localStorage beat a file with data", () => {
    // Today's case: localStorage came back empty and was stamped after the file was saved.
    expect(chooseStartupSource(withData(1000), { savedAt: 5000, hasData: false })).toBe("file");
  });

  it("never lets an empty file beat localStorage with data", () => {
    expect(chooseStartupSource(empty(9000), { savedAt: 1000, hasData: true })).toBe("local");
  });

  it("uses the newer copy when both have data", () => {
    expect(chooseStartupSource(withData(5000), { savedAt: 1000, hasData: true })).toBe("file");
    expect(chooseStartupSource(withData(1000), { savedAt: 5000, hasData: true })).toBe("local");
  });

  it("keeps localStorage over an old unstamped file (first run of this version on app.exe)", () => {
    expect(chooseStartupSource(withData(), { savedAt: 0, hasData: true })).toBe("local");
  });

  it("falls back to localStorage when there is no file", () => {
    expect(chooseStartupSource(null, { savedAt: 0, hasData: true })).toBe("local");
  });
});
