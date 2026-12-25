import { describe, expect, it } from "vitest";
import type { Customer, Quote } from "../../types";
import { dashboardStats, quoteMatches, quoteStatus, statusLabel } from "../status";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date(2026, 10, 27, 12).getTime();

function quote(id: string, patch: Partial<Quote> = {}): Quote {
  return {
    id,
    customerId: "c1",
    title: "",
    date: now,
    items: [],
    taxPercent: 18,
    totals: { sub: 0, tax: 0, grand: 1000 },
    ...patch,
  };
}

describe("quote status", () => {
  it("treats older quotes without a status as drafts", () => {
    expect(quoteStatus(quote("a"))).toBe("draft");
    expect(statusLabel("approved", "payment_request")).toBe("שולם");
  });

  it("summarises open, approved and follow-up quotes", () => {
    const stats = dashboardStats(
      [
        quote("draft"),
        quote("sent-old", { status: "sent", statusChangedAt: now - 10 * DAY }),
        quote("sent-new", { status: "sent", statusChangedAt: now - 2 * DAY }),
        quote("won", { status: "approved", statusChangedAt: now - DAY, totals: { sub: 0, tax: 0, grand: 5000 } }),
        quote("lost", { status: "rejected" }),
        quote("invoice", { documentType: "payment_request", status: "approved" }),
      ],
      now
    );
    expect(stats.openCount).toBe(3);
    expect(stats.openValue).toBe(3000);
    expect(stats.approvedThisMonthValue).toBe(5000);
    expect(stats.winRate).toBe(0.5);
    expect(stats.followUps.map((q) => q.id)).toEqual(["sent-old"]);
  });

  it("finds a quote by the name given to it", () => {
    expect(quoteMatches(quote("a", { name: "אפשרות קליל" }), [], "קליל")).toBe(true);
    expect(quoteMatches(quote("a"), [], "קליל")).toBe(false);
  });

  it("finds quotes by customer, phone or number", () => {
    const customers: Customer[] = [{ id: "c1", name: "לכבוד משה כהן", phone: "050-1234567", createdAt: 0 }];
    const q = quote("a", { quoteNumber: 42 });
    expect(quoteMatches(q, customers, "משה")).toBe(true);
    expect(quoteMatches(q, customers, "1234567")).toBe(true);
    expect(quoteMatches(q, customers, "0042")).toBe(true);
    expect(quoteMatches(q, customers, "דנה")).toBe(false);
  });
});
