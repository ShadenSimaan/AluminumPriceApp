import type { Customer, Quote } from "../types";

/** Where a saved document stands with the customer. Absent on older quotes = draft. */
export type QuoteStatus = "draft" | "sent" | "approved" | "rejected";

export const QUOTE_STATUSES: QuoteStatus[] = ["draft", "sent", "approved", "rejected"];

export function quoteStatus(quote: Pick<Quote, "status">): QuoteStatus {
  return QUOTE_STATUSES.includes(quote.status as QuoteStatus) ? (quote.status as QuoteStatus) : "draft";
}

/** Payment requests are "paid" rather than "approved". */
export function statusLabel(status: QuoteStatus, documentType?: Quote["documentType"]): string {
  if (status === "approved" && documentType === "payment_request") return "שולם";
  return { draft: "טיוטה", sent: "נשלחה ללקוח", approved: "אושרה", rejected: "לא אושרה" }[status];
}

export const STATUS_STYLES: Record<QuoteStatus, string> = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  sent: "bg-sky-50 text-sky-800 border-sky-200",
  approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
};

export function quoteDisplayNumber(quote: Pick<Quote, "documentType" | "quoteNumber" | "documentNumber">): string {
  const n = quote.documentType === "payment_request" ? quote.documentNumber : quote.quoteNumber;
  return n ? String(n).padStart(4, "0") : "—";
}

export function customerName(customers: Customer[], id: string): string {
  const name = customers.find((c) => c.id === id)?.name ?? "";
  return name.replace(/^לכבוד\s+/, "").trim() || "לקוח ללא שם";
}

/** A quote sent this many days ago without an answer is worth a follow-up call. */
export const FOLLOW_UP_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

export type DashboardStats = {
  openCount: number;
  openValue: number;
  approvedThisMonthCount: number;
  approvedThisMonthValue: number;
  createdThisMonth: number;
  /** Share of decided quotes (approved or rejected) that were approved; null when none were decided. */
  winRate: number | null;
  followUps: Quote[];
};

export function dashboardStats(quotes: Quote[], now = Date.now()): DashboardStats {
  const d = new Date(now);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const offers = quotes.filter((q) => q.documentType !== "payment_request");
  const open = offers.filter((q) => ["draft", "sent"].includes(quoteStatus(q)));
  const approvedThisMonth = offers.filter(
    (q) => quoteStatus(q) === "approved" && (q.statusChangedAt ?? q.date) >= monthStart
  );
  const approved = offers.filter((q) => quoteStatus(q) === "approved").length;
  const rejected = offers.filter((q) => quoteStatus(q) === "rejected").length;
  const followUps = offers
    .filter((q) => quoteStatus(q) === "sent" && now - (q.statusChangedAt ?? q.date) >= FOLLOW_UP_DAYS * DAY)
    .sort((a, b) => (a.statusChangedAt ?? a.date) - (b.statusChangedAt ?? b.date));
  return {
    openCount: open.length,
    openValue: open.reduce((sum, q) => sum + (q.totals?.grand ?? 0), 0),
    approvedThisMonthCount: approvedThisMonth.length,
    approvedThisMonthValue: approvedThisMonth.reduce((sum, q) => sum + (q.totals?.grand ?? 0), 0),
    createdThisMonth: offers.filter((q) => q.date >= monthStart).length,
    winRate: approved + rejected > 0 ? approved / (approved + rejected) : null,
    followUps,
  };
}

/** Free-text search over customer name, phone, email and document number. */
export function quoteMatches(quote: Quote, customers: Customer[], query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const customer = customers.find((c) => c.id === quote.customerId);
  const haystack = [
    customer?.name,
    customer?.phone,
    customer?.email,
    quote.customerPhone,
    quote.customerEmail,
    quote.name,
    quoteDisplayNumber(quote),
    String(quote.quoteNumber ?? ""),
    String(quote.documentNumber ?? ""),
    ...quote.items.map((item) => item.location ?? ""),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}
