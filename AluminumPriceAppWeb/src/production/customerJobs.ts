// Customers with their saved quotations, for the customer picker of the order pages.
import { useMemo } from "react";
import type { AppState, Quote } from "../types";
import { quoteStatus } from "../quote/status";

export type CustomerJobs = {
  id: string;
  name: string;
  phone: string;
  email: string;
  /** Saved quotations (not payment requests), approved first, newest first. */
  quotes: Quote[];
  approved: number;
  /** Date of the newest saved quotation (0 = none). */
  last: number;
  /** Grand total of the newest saved quotation. */
  lastTotal: number | null;
  createdAt: number;
};

/**
 * Every customer, in the order of the customers page: newest saved quotation first, then newest customer.
 * Quotations of a customer that no longer exists are listed under their id.
 */
export function useCustomerJobs(state: Pick<AppState, "quotes" | "customers">): CustomerJobs[] {
  return useMemo(() => {
    const by = new Map<string, Quote[]>();
    for (const q of state.quotes) if (q.documentType !== "payment_request") by.set(q.customerId, [...(by.get(q.customerId) ?? []), q]);
    const ids = [...new Set([...state.customers.map((c) => c.id), ...by.keys()])];
    const list: CustomerJobs[] = ids.map((id) => {
      const c = state.customers.find((x) => x.id === id);
      const quotes = by.get(id) ?? [];
      const sorted = [...quotes].sort((a, b) => Number(quoteStatus(b) === "approved") - Number(quoteStatus(a) === "approved") || b.date - a.date);
      const newest = [...quotes].sort((a, b) => b.date - a.date)[0];
      return {
        id,
        name: c?.name?.trim() || "לקוח ללא שם",
        phone: c?.phone ?? "",
        email: c?.email ?? "",
        quotes: sorted,
        approved: sorted.filter((q) => quoteStatus(q) === "approved").length,
        last: newest?.date ?? 0,
        lastTotal: newest?.totals?.grand ?? null,
        createdAt: c?.createdAt ?? 0,
      };
    });
    return list.sort((a, b) => b.last - a.last || b.createdAt - a.createdAt);
  }, [state.quotes, state.customers]);
}

/** The jobs to list: the chosen customer's quotations, otherwise every approved one (newest first). */
export function jobsFor(state: Pick<AppState, "quotes">, selected: CustomerJobs | undefined): Quote[] {
  if (selected) return selected.quotes;
  return state.quotes
    .filter((q) => q.documentType !== "payment_request" && quoteStatus(q) === "approved")
    .sort((a, b) => (b.statusChangedAt ?? b.date) - (a.statusChangedAt ?? a.date));
}
