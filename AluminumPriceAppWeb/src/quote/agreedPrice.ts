// The agreed price (מחיר מוסכם): one final price including VAT that the estimator set with the customer, higher or
// lower than the calculated one. The items keep their calculated prices; everything the customer sees (item prices,
// totals, PDF) comes from the lines returned here. Expenses and per-line additions keep their price, so the whole
// difference, before VAT, is spread over the products by their share of the price. Removing the agreed price brings
// the calculated prices back, because they were never changed.
import {
  addonSum,
  lineQuantity,
  lineTotal,
  lineUnitPrice,
  normalizeTaxPercent,
  parseLooseNumber,
  parseMoneyInput,
  quoteMoney,
  roundMoney,
  subAddonSum,
  type DiscountMode,
  type PricedLine,
  type QuoteMoney,
} from "./pricing";

export type AgreedInput<L extends PricedLine = PricedLine> = {
  lines: L[];
  freeForm?: { price: string; qty: string }[];
  taxPercentText: string;
  discountPercentText?: string;
  discountMode?: DiscountMode;
  discountFinalText?: string;
  /** Final price including VAT; empty = no agreed price. */
  agreedPriceText?: string;
};

export type AgreedPricing<L extends PricedLine = PricedLine> = {
  /** The same lines at the agreed price (order, ids and everything else unchanged). */
  lines: L[];
  /** What the quotation comes to without the agreed price. */
  calculated: QuoteMoney;
  /** What the customer pays: no discount row, sub = net. */
  money: QuoteMoney;
  /** Agreed − calculated, before VAT and including VAT. */
  differenceNet: number;
  differenceGross: number;
  /** Products before VAT: calculated, and at the agreed price. */
  productsCalculated: number;
  productsAgreed: number;
  /** Expenses and per-line additions, before VAT: not changed by the agreed price. */
  unchanged: number;
};

const agorot = (n: number) => Math.round(n * 100);

/** The part of a line the difference is spread over: without the additions that have their own row. */
const productUnit = (line: PricedLine) => Math.max(0, lineUnitPrice(line) - subAddonSum(line));

/**
 * New unit prices (agorot) for the products so that Σ unit × qty is exactly `target`. Whole shekels first, so printed
 * prices stay round, then the agorot on one line. `spare` is what no unit price can carry (every quantity is above
 * one): it goes on that line's total.
 */
function spread(units: number[], qty: number[], target: number): { unit: number[]; carrier: number; spare: number } {
  const total = units.reduce((s, u, i) => s + u * qty[i], 0);
  const live = units.map((_, i) => i).filter((i) => units[i] > 0 && qty[i] > 0);
  const ideal = units.map((u) => (u * target) / total);
  const carrier = [...live].sort((a, b) => qty[a] - qty[b] || ideal[b] - ideal[a])[0];
  // Every price to its nearest shekel, so windows with the same price keep the same price; the rounding goes on one
  // line. Only when that would show on it (many small lines) are the shekels handed out line by line instead.
  let unit = ideal.map((u) => Math.round(u / 100) * 100);
  let rest = target - live.reduce((s, i) => s + unit[i] * qty[i], 0);
  if (Math.abs(rest) > ideal[carrier] * qty[carrier] * 0.02) {
    unit = ideal.map((u) => Math.floor(u / 100 + 1e-9) * 100);
    rest = target - live.reduce((s, i) => s + unit[i] * qty[i], 0);
    const byRemainder = [...live].sort((a, b) => ideal[b] - unit[b] - (ideal[a] - unit[a]) || a - b);
    for (let moved = true; moved; ) {
      moved = false;
      for (const i of byRemainder) {
        if (qty[i] * 100 > rest + 1e-6) continue;
        unit[i] += 100;
        rest -= qty[i] * 100;
        moved = true;
      }
    }
  }
  const add = Math.floor((rest + 1e-6) / qty[carrier]);
  unit[carrier] += add;
  return { unit, carrier, spare: rest - add * qty[carrier] };
}

/** The quotation at its agreed price; null when none was set or it cannot be reached (see agreedPriceProblem). */
export function agreedPricing<L extends PricedLine>(input: AgreedInput<L>): AgreedPricing<L> | null {
  const gross = roundMoney(parseMoneyInput(input.agreedPriceText));
  if (!(gross > 0)) return null;
  const units = input.lines.map((l) => agorot(productUnit(l)));
  const qty = input.lines.map(lineQuantity);
  const productsAg = units.reduce((s, u, i) => s + u * qty[i], 0);
  if (!(productsAg > 0)) return null;
  const free = (input.freeForm ?? []).reduce((s, a) => s + parseLooseNumber(a.price) * Math.max(0, parseLooseNumber(a.qty)), 0);
  const unchanged = roundMoney(free + input.lines.reduce((s, l) => s + subAddonSum(l) * lineQuantity(l), 0));
  const taxRate = normalizeTaxPercent(parseLooseNumber(input.taxPercentText));
  const net = roundMoney(gross / (1 + taxRate));
  const target = agorot(net) - agorot(unchanged);
  if (!(target > 0)) return null;

  const { unit, carrier, spare } = spread(units, qty, target);
  const lines = input.lines.map((line, i) => {
    if (!(units[i] > 0) || !(qty[i] > 0)) return line;
    const each = (unit[i] + (i === carrier ? spare / qty[i] : 0)) / 100;
    // The manual price excludes the additions, which lineUnitPrice adds back.
    const next: L & { subtotal?: number } = { ...line, manualUnitPrice: String(roundTiny(each + subAddonSum(line) - addonSum(line))) };
    if ("subtotal" in line) next.subtotal = roundMoney(lineTotal(next));
    return next;
  });
  const calculated = quoteMoney(input);
  return {
    lines,
    calculated,
    money: { sub: net, discountRate: 0, discount: 0, net, taxRate, tax: roundMoney(gross - net), grand: gross },
    differenceNet: roundMoney(net - calculated.net),
    differenceGross: roundMoney(gross - calculated.grand),
    productsCalculated: roundMoney(productsAg / 100),
    productsAgreed: target / 100,
    unchanged,
  };
}

const roundTiny = (n: number) => Math.round(n * 1e8) / 1e8;

/** Why a typed agreed price cannot be used, in the estimator's words; null when it is fine or empty. */
export function agreedPriceProblem(input: AgreedInput): string | null {
  const text = (input.agreedPriceText ?? "").trim();
  if (!text) return null;
  if (!(parseMoneyInput(text) > 0)) return "יש להזין סכום גדול מאפס";
  if (agreedPricing(input)) return null;
  return input.lines.some((l) => productUnit(l) * lineQuantity(l) > 0)
    ? "המחיר המוסכם נמוך מההוצאות הנוספות לבדן, לא ניתן לחלק אותו על הפריטים"
    : "אין בהצעה פריטים עם מחיר לחלק עליהם את ההפרש";
}

/** Totals as the customer pays them: the agreed price when there is one, else the calculated price. */
export function finalMoney(input: AgreedInput): QuoteMoney {
  return agreedPricing(input)?.money ?? quoteMoney(input);
}

/** The lines as the customer sees them. */
export function finalLines<L extends PricedLine>(input: AgreedInput<L>): L[] {
  return agreedPricing(input)?.lines ?? input.lines;
}
