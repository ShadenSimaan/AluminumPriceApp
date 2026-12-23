import { describe, expect, it } from "vitest";
import { agreedPriceProblem, agreedPricing, finalLines, finalMoney } from "../agreedPrice";
import { lineTotal, lineUnitPrice, quoteMoney, roundMoney, type PricedLine } from "../pricing";
import { toCustomerPdfPayload } from "../customerPayload";
import { DEFAULT_STATE } from "../../appState";
import type { AppCurrentState, LineItem } from "../../types";

const line = (price: string, qty = "1", extra: Partial<PricedLine> = {}): PricedLine => ({ unitPrice: "0", manualUnitPrice: price, priceBasis: "per_unit", qty, addons: [], ...extra });
const sum = (ls: PricedLine[]) => roundMoney(ls.reduce((s, l) => s + lineTotal(l), 0));

// The figures of the validation case: products 113,460 + expenses 60,000 + VAT 18% = 204,682.80.
const products = [25646, 24702, 11875, 11115, ...Array.from({ length: 17 }, () => 1106), ...Array.from({ length: 12 }, () => 1640)];
const rest = 113460 - products.reduce((a, b) => a + b, 0);
const lines = [...products, rest].map((p) => line(String(p)));
const freeForm = [{ price: "27000", qty: "1" }, { price: "3000", qty: "1" }, { price: "30000", qty: "1" }];
const base = { lines, freeForm, taxPercentText: "18" };

describe("agreed final price", () => {
  it("raises the products only: 204,682.80 agreed at 209,740", () => {
    const a = agreedPricing({ ...base, agreedPriceText: "209,740" })!;
    expect(lines).toHaveLength(34);
    expect(a.calculated.grand).toBe(204682.8);
    expect(a.money).toMatchObject({ grand: 209740, net: 177745.76, tax: 31994.24, discount: 0 });
    expect(a.differenceNet).toBe(4285.76);
    expect(a.unchanged).toBe(60000);
    expect(a.productsAgreed).toBe(117745.76);
    expect(sum(a.lines)).toBe(117745.76);
    expect(roundMoney(sum(a.lines) + a.unchanged + a.money.tax)).toBe(209740);
    // Printed prices stay whole shekels, except the one line that carries the agorot.
    expect(a.lines.filter((l) => lineUnitPrice(l) % 1 !== 0)).toHaveLength(1);
    // Windows with one price keep one price.
    for (const p of [1106, 1640]) expect(new Set(a.lines.filter((_, i) => lineUnitPrice(lines[i]) === p).map((l) => lineUnitPrice(l))).size).toBe(1);
    // Proportional: no price moves more than a shekel from its share, and the line with the rounding under 0.1%.
    const factor = 117745.76 / 113460;
    a.lines.forEach((l, i) => expect(Math.abs(lineUnitPrice(l) - lineUnitPrice(lines[i]) * factor)).toBeLessThan(Math.max(1, lineUnitPrice(l) * 0.001)));
  });

  it("lowers the price the same way, and leaves the lines it was given alone", () => {
    const before = JSON.stringify(lines);
    const a = agreedPricing({ ...base, agreedPriceText: "190000" })!;
    expect(a.money.grand).toBe(190000);
    expect(roundMoney(sum(a.lines) + 60000)).toBe(a.money.net);
    expect(a.differenceGross).toBe(-14682.8);
    expect(JSON.stringify(lines)).toBe(before);
    expect(finalMoney({ ...base, agreedPriceText: "" })).toEqual(quoteMoney(base));
    expect(finalLines(base)).toBe(lines);
  });

  it("adds up exactly with quantities, additions and any VAT", () => {
    for (const qty of [["2", "3"], ["7", "5"], ["3", "3"], ["4", "1"]])
      for (const tax of ["18", "0.17", "0"])
        for (const price of ["9999.99", "7321.37", "12001", "3500.01"]) {
          const ls = [
            line("733.5", qty[0], { addons: [{ price: "50", checked: true }, { price: "120", checked: true, custom: true }] }),
            { widthCm: "120", heightCm: "133", unitPrice: "410", qty: qty[1], addons: [] } as PricedLine,
          ];
          const a = agreedPricing({ lines: ls, freeForm: [{ price: "99.9", qty: "1" }], taxPercentText: tax, agreedPriceText: price })!;
          expect(roundMoney(sum(a.lines) + 99.9)).toBe(a.money.net);
          expect(roundMoney(a.money.net + a.money.tax)).toBe(Number(price));
        }
  });

  it("explains a price that cannot be used", () => {
    expect(agreedPriceProblem({ ...base, agreedPriceText: "60000" })).toMatch(/נמוך מההוצאות/);
    expect(agreedPriceProblem({ ...base, agreedPriceText: "abc" })).toBeTruthy();
    expect(agreedPriceProblem({ ...base, agreedPriceText: "" })).toBeNull();
    expect(finalMoney({ ...base, agreedPriceText: "60000" }).grand).toBe(204682.8);
  });

  it("replaces the discount and reaches the customer only as prices", () => {
    const items = lines.slice(0, 3).map((l, i) => ({ id: `l${i}`, profileId: "", ...l, addons: [] }) as unknown as LineItem);
    const current = { ...DEFAULT_STATE.current, items, discountPercentText: "10", agreedPriceText: "80000" } as AppCurrentState;
    const pdf = toCustomerPdfPayload(current, {});
    expect(pdf.discountPercentText).toBe("");
    expect(pdf.finalTotalText).toBe("80000");
    expect(sum(pdf.items)).toBe(roundMoney(80000 / 1.18));
    expect(JSON.stringify(pdf)).not.toMatch(/agreed|calculated|difference|markup|profit/i);
    expect(finalMoney({ lines: pdf.items, freeForm: pdf.freeFormAdditions, taxPercentText: pdf.taxPercentText, agreedPriceText: pdf.finalTotalText }).grand).toBe(80000);
  });
});
