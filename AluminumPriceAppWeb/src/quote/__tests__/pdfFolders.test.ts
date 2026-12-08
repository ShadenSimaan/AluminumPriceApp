import { describe, expect, it } from "vitest";
import { pdfFolderSegments, safeFolderName } from "../../types";
import { pdfCustomerFolder } from "../../pdfExporter";
import { jobFolderName } from "../../production/exports";

describe("PDF folder layout", () => {
  it("puts every kind of PDF in its own folder, then the year, then the customer / supplier", () => {
    expect(pdfFolderSegments("quote", 2026, pdfCustomerFolder("לכבוד משה כהן"))).toEqual(["הצעת מחיר", "2026", "משה כהן"]);
    expect(pdfFolderSegments("payment_request", 2026, "דנה")).toEqual(["חשבון עסקה", "2026", "דנה"]);
    expect(pdfFolderSegments("glass_order", 2026, "זכוכית הצפון")).toEqual(["הזמנות זכוכית", "2026", "זכוכית הצפון"]);
    expect(pdfFolderSegments("supplier_rfq", 2026, "Alumil")).toEqual(["בקשה להצעת מחיר מספק", "2026", "Alumil"]);
    expect(pdfFolderSegments("cutting_list", 2026, jobFolderName("0042", "משה כהן"))).toEqual(["רשימות חיתוך", "2026", "0042 משה כהן"]);
  });

  it("leaves out an empty group", () => {
    expect(pdfFolderSegments("hardware_order", 2026, "  ")).toEqual(["הזמנות פרזול", "2026"]);
    expect(pdfFolderSegments("quote", 2026)).toEqual(["הצעת מחיר", "2026"]);
  });

  it("makes names safe as Windows folders", () => {
    expect(safeFolderName('a/b:c*d?"e<f>g|h\\i')).toBe("a_b_c_d__e_f_g_h_i");
    expect(safeFolderName("בע\"מ...  ")).toBe("בע_מ");
  });
});
