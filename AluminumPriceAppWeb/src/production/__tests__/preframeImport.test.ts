import { describe, expect, it } from "vitest";
import { buildPreframeRows, classifyHeader, guessUnit, findHeader, parseSides, PREFRAME_AI_PROMPT, preframeTemplateCsv, readPreframeFile, readPreframeText } from "../preframeImport";
import { writeXlsx } from "../../rfq/import/xlsx";

describe("ייבוא פריקסטים", () => {
  it("recognises headers in Hebrew and English", () => {
    expect(classifyHeader("תריס רוחב")).toBe("shutterWidth");
    expect(classifyHeader("גובה ארגז תריס (ס״מ)")).toBe("shutterHeight");
    expect(classifyHeader("חלון רוחב")).toBe("width");
    expect(classifyHeader("רוחב")).toBe("width");
    expect(classifyHeader("Window Height")).toBe("height");
    expect(classifyHeader("עובי קיר")).toBe("wall");
    expect(classifyHeader("Qty")).toBe("qty");
    expect(classifyHeader("מיקום")).toBe("location");
    expect(classifyHeader("הערות")).toBe("note");
    expect(classifyHeader("פריט")).toBe("reference");
    expect(classifyHeader("גובה כולל")).toBeUndefined();
    expect(classifyHeader("מטר רץ")).toBeUndefined();
  });

  it("reads the template (the AI's answer) pasted with a code fence", () => {
    const text = "```csv\n" + preframeTemplateCsv().replace("﻿", "") + "\n```";
    const rows = readPreframeText(text);
    const res = buildPreframeRows(rows, "cm");
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toMatchObject({ reference: "W-01", location: "סלון", shutterWidthCm: 200, shutterHeightCm: 30, widthCm: 160, heightCm: 150, wallThicknessCm: 25, qty: 1, sides: 4 });
    expect(res.rows[1]).toMatchObject({ reference: "D-01", shutterWidthCm: 0, shutterHeightCm: 0, widthCm: 240, sides: 3, note: "דלת — ללא תחתון" });
  });

  it("finds the header below a title, in any column order, and skips rows without a window size", () => {
    const rows = [
      ["רשימת פריקסטים — פרויקט כהן"],
      [],
      ["הערות", "כמות", "גובה", "רוחב", "חדר", "מס"],
      ["", "2", "1500", "1600", "סלון", "1"],
      ["חסר", "1", "", "900", "מטבח", "2"],
      ["", "", "", "", "", ""],
      ["", "3", "", "", "", "סה״כ"],
    ];
    const h = findHeader(rows)!;
    expect(h.headerRow).toBe(2);
    expect(guessUnit(rows, h.headerRow, h.mapping)).toBe("mm");
    const res = buildPreframeRows(rows, "mm", 4);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({ reference: "1", location: "סלון", widthCm: 160, heightCm: 150, qty: 2 });
    expect(res.skipped).toEqual([{ line: 5, reason: "חסר רוחב או גובה חלון" }]);
  });

  it("names rows without a reference after the ones already in the order; half a shutter box is none", () => {
    const res = buildPreframeRows([["רוחב", "גובה", "תריס רוחב"], ["100", "120", "130"]], "cm", 3);
    expect(res.rows[0]).toMatchObject({ reference: "פריקסט 3", shutterWidthCm: 0, shutterHeightCm: 0 });
  });

  it("reads sides", () => {
    expect(parseSides("3")).toBe(3);
    expect(parseSides("3 צדדים")).toBe(3);
    expect(parseSides("ללא תחתון")).toBe(3);
    expect(parseSides("")).toBe(4);
    expect(parseSides("4")).toBe(4);
  });

  it("reads an Excel file", () => {
    const bytes = writeXlsx([{ name: "פריקסטים", rows: [["פריט", "חלון רוחב", "חלון גובה", "עובי קיר"], ["A", 120, 140, 20]] }]);
    const sheets = readPreframeFile("x.xlsx", bytes);
    expect(buildPreframeRows(sheets[0].rows, "cm").rows[0]).toMatchObject({ reference: "A", widthCm: 120, heightCm: 140, wallThicknessCm: 20 });
  });

  it("fails clearly without a header row, and the prompt names every column", () => {
    expect(() => buildPreframeRows([["a", "b"], ["1", "2"]], "cm")).toThrow(/כותרות/);
    for (const h of ["תריס רוחב", "תריס גובה", "חלון רוחב", "חלון גובה", "עובי קיר", "צדדים"]) expect(PREFRAME_AI_PROMPT).toContain(h);
  });
});
