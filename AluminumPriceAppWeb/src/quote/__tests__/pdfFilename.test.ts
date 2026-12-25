import { describe, expect, it } from "vitest";
import { getPdfFilename, pdfCompanyNames } from "../../pdfExporter";
import { nextWindowReference } from "../WindowTypeSelector";

const date = new Date(2026, 10, 27).getTime();

describe("PDF file name", () => {
  it("adds the quoted company after the customer name", () => {
    const names = pdfCompanyNames([
      { manufacturer: { id: "a", name: "Alumil" } },
      { manufacturer: { id: "a", name: "Alumil" } },
      {},
    ]);
    expect(getPdfFilename("לכבוד משה כהן", date, "quote", undefined, names)).toBe("משה כהן - Alumil 2026-11-27.pdf");
  });

  it("joins several companies and keeps the old name when none is known", () => {
    const names = pdfCompanyNames([
      { manufacturer: { id: "k", name: "קליל" } },
      { manufacturer: { id: "e", name: "EKLEIN" } },
    ]);
    expect(getPdfFilename("דנה", date, "quote", undefined, names)).toBe("דנה - קליל + EKLEIN 2026-11-27.pdf");
    expect(getPdfFilename("דנה", date, "quote")).toBe("דנה 2026-11-27.pdf");
  });
});

describe("window references", () => {
  it("counts windows and doors with one running number", () => {
    expect(nextWindowReference("sliding_window", ["W-01", "D-02"])).toBe("W-03");
    expect(nextWindowReference("hinged_door_single", ["W-01", "D-02", "W-03"])).toBe("D-04");
    expect(nextWindowReference("sliding_door", ["W-01", "W-02", "W-04"], "W-03")).toBe("D-03");
  });
});
