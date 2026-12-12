// Suppliers of the profile / hardware / pre-frame orders, kept in each order's settings: finding the one an order
// goes to (by name) and the WhatsApp message that goes with its PDF.
import type { OrderSupplier, SupplierKind } from "./types";

const same = (a: string, b: string) => a.trim().toLocaleLowerCase("he") === b.trim().toLocaleLowerCase("he");

export function suppliersOf(list: OrderSupplier[], kind: SupplierKind): OrderSupplier[] {
  return list.filter((s) => s.kind === kind);
}

/**
 * The supplier an order goes to: the one with that name, or — when the order names none — the only supplier of
 * that kind. Undefined when there is no match.
 */
export function findSupplier(list: OrderSupplier[], kind: SupplierKind, name: string | undefined): OrderSupplier | undefined {
  const mine = suppliersOf(list, kind).filter((s) => s.name.trim());
  if (name?.trim()) return mine.find((s) => same(s.name, name));
  return mine.length === 1 ? mine[0] : undefined;
}

/** Names used by the orders (catalog suppliers, typed names) that are not in the list yet. */
export function missingSupplierNames(list: OrderSupplier[], kind: SupplierKind, names: string[]): string[] {
  const mine = suppliersOf(list, kind);
  const out: string[] = [];
  for (const n of names) {
    const t = n.trim();
    if (t && !mine.some((s) => same(s.name, t)) && !out.some((o) => same(o, t))) out.push(t);
  }
  return out;
}

export function newOrderSupplier(kind: SupplierKind, name = ""): OrderSupplier {
  return { id: crypto.randomUUID(), kind, name, contact: "", phone: "", email: "", address: "", notes: "" };
}

/** The message sent with an order PDF on WhatsApp. */
export function supplierOrderMessage(input: {
  /** Name or contact person to greet; empty = "שלום,". */
  greet?: string;
  /** e.g. "הזמנת פרופילים" */
  orderLabel: string;
  customerName: string;
  quoteLabel: string;
  /** e.g. "12 מוטות, 85 ק״ג" */
  summary?: string;
  companyName: string;
}): string {
  return [
    input.greet?.trim() ? `שלום ${input.greet.trim()},` : "שלום,",
    `מצורפת ${input.orderLabel} — ${input.customerName} (${input.quoteLabel}).`,
    ...(input.summary?.trim() ? [`${input.summary.trim()}.`] : []),
    "נא לאשר זמינות, מחיר ומועד אספקה. תודה,",
    input.companyName,
  ].join("\n");
}
