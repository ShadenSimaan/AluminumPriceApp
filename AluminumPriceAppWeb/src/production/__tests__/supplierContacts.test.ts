import { describe, expect, it } from "vitest";
import { findSupplier, missingSupplierNames, newOrderSupplier, supplierOrderMessage } from "../supplierContacts";
import { normalizeProductionState } from "../catalog";

describe("ספקים להזמנות", () => {
  const klil = { ...newOrderSupplier("profiles", "קליל"), phone: "050-1111111" };
  const alumil = { ...newOrderSupplier("profiles", "Alumil"), phone: "050-2222222" };
  const fach = { ...newOrderSupplier("preframes", "פח בע״מ"), phone: "050-3333333" };
  const list = [klil, alumil, fach];

  it("finds the supplier by name, ignoring case and spaces, within its order only", () => {
    expect(findSupplier(list, "profiles", " קליל ")).toBe(klil);
    expect(findSupplier(list, "profiles", "alumil")).toBe(alumil);
    expect(findSupplier(list, "profiles", "פח בע״מ")).toBeUndefined();
    expect(findSupplier(list, "hardware", "קליל")).toBeUndefined();
  });

  it("uses the only supplier when the order names none", () => {
    expect(findSupplier(list, "preframes", "")).toBe(fach);
    expect(findSupplier(list, "profiles", "")).toBeUndefined();
  });

  it("suggests names the orders use that are not listed", () => {
    expect(missingSupplierNames(list, "profiles", ["קליל", "גרציאני", "גרציאני", "", "ALUMIL"])).toEqual(["גרציאני"]);
  });

  it("writes the order message", () => {
    const msg = supplierOrderMessage({ greet: "משה", orderLabel: "הזמנת פרופילים", customerName: "משפחת כהן", quoteLabel: "הצעה מס׳ 0001", summary: "3 מק״טים, 12 מוטות", companyName: "אלום" });
    expect(msg.split("\n")).toEqual(["שלום משה,", "מצורפת הזמנת פרופילים — משפחת כהן (הצעה מס׳ 0001).", "3 מק״טים, 12 מוטות.", "נא לאשר זמינות, מחיר ומועד אספקה. תודה,", "אלום"]);
    expect(supplierOrderMessage({ orderLabel: "הזמנת מנועים", customerName: "א", quoteLabel: "ב", companyName: "ג" }).startsWith("שלום,\n")).toBe(true);
  });

  it("keeps the supplier list when the data is loaded again", () => {
    const state = normalizeProductionState({ orderSuppliers: [klil, { ...fach, kind: "bad" }, { name: "no id", kind: "hardware" }] });
    expect(state.orderSuppliers).toEqual([klil]);
    expect(normalizeProductionState(undefined).orderSuppliers).toEqual([]);
  });
});
