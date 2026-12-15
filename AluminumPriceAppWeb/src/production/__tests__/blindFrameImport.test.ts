import { describe, expect, it } from "vitest";
import { blindTemplateCsv, buildBlindRows, classifyBlindHeader, parseAnchor, parseSill, parseYesNo, BLIND_AI_PROMPT } from "../blindFrameImport";
import { readPreframeText } from "../preframeImport";

const defaults = { connected: true, sill: true, box: false, anchor: "regular" as const, boxAnchor: "regular" as const };

describe("ייבוא משקופי עיוור", () => {
  it("recognises the blind frame's headers", () => {
    expect(classifyBlindHeader("ארגז רוחב")).toBe("boxWidth");
    expect(classifyBlindHeader("גובה ארגז (ס״מ)")).toBe("boxHeight");
    expect(classifyBlindHeader("ארגז")).toBe("box");
    expect(classifyBlindHeader("חלון רוחב")).toBe("width");
    expect(classifyBlindHeader("Height")).toBe("height");
    expect(classifyBlindHeader("מחובר")).toBe("connected");
    expect(classifyBlindHeader("סף תחתון")).toBe("sill");
    expect(classifyBlindHeader("עוגן")).toBe("anchor");
    expect(classifyBlindHeader("עוגן ארגז")).toBe("boxAnchor");
    expect(classifyBlindHeader("עובי קיר")).toBe("wall");
    expect(classifyBlindHeader("רוחב סף")).toBeUndefined();
    expect(classifyBlindHeader("רוחב U")).toBeUndefined();
    expect(classifyBlindHeader("מטר רץ")).toBeUndefined();
  });

  it("parses yes / no, sill and anchor values", () => {
    expect(parseYesNo("לא מחובר", true)).toBe(false);
    expect(parseYesNo("כן", false)).toBe(true);
    expect(parseYesNo("", true)).toBe(true);
    expect(parseSill("3", true)).toBe(false);
    expect(parseSill("דלת", true)).toBe(false);
    expect(parseSill("עם סף", false)).toBe(true);
    expect(parseAnchor("עוגן עובר", "regular")).toBe("through");
    expect(parseAnchor("", "through")).toBe("through");
  });

  it("reads the template (the AI's answer)", () => {
    const res = buildBlindRows(readPreframeText("```csv\n" + blindTemplateCsv().replace("﻿", "") + "\n```"), "cm", defaults);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toMatchObject({ reference: "W-01", location: "סלון", box: true, boxWidthCm: 200, boxHeightCm: 25, widthCm: 180, heightCm: 150, wallThicknessCm: 25, connected: true, sill: true, anchor: "regular" });
    expect(res.rows[1]).toMatchObject({ reference: "D-01", box: false, boxWidthCm: 0, connected: false, sill: false, anchor: "through", note: "דלת" });
    expect(BLIND_AI_PROMPT).toContain("ארגז רוחב,ארגז גובה,חלון רוחב");
    expect(res.rows[0].boxAnchor).toBe("regular");
  });

  it("uses the defaults for missing choice columns, converts mm, skips rows without a size", () => {
    const rows = [
      ["רשימת משקופים"],
      ["מס", "רוחב", "גובה", "כמות", "ארגז גובה"],
      ["1", "1600", "1500", "2", "250"],
      ["2", "900", "", "1", ""],
      ["3", "800", "2100", "", ""],
    ];
    const res = buildBlindRows(rows, "mm", { ...defaults, anchor: "through" }, 5);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toMatchObject({ reference: "1", widthCm: 160, heightCm: 150, qty: 2, box: true, boxHeightCm: 25, anchor: "through", connected: true });
    expect(res.rows[1]).toMatchObject({ widthCm: 80, heightCm: 210, qty: 1, box: false });
    expect(res.skipped).toEqual([{ line: 4, reason: "חסר רוחב או גובה חלון" }]);
  });
});
