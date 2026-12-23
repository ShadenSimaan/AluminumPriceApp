// ניתוח נתונים — figures from approved jobs only. Drafts, sent quotes and quotations marked לא אושרה are never
// counted. Approved value (what the customer agreed to pay) and payments actually received are kept apart.
import type { AppState, Quote } from "../types";
import { approvedAt, isProjectQuote, paidTotal, projectPayments } from "../projects/projects";
import { effectiveCatalog, newProject } from "../production/catalog";
import { computeProject, quoteLike } from "../production/compute";
import { customerName } from "../quote/status";

export type ProjectFigures = {
  quote: Quote;
  customerId: string;
  customer: string;
  approvedAt: number;
  /** Agreed price including VAT. */
  value: number;
  /** Agreed price before VAT (the business's revenue). */
  revenue: number;
  /** Production cost before VAT (materials, labour, purchases, extras), as on ייצור ועלויות. */
  cost: number;
  profit: number;
  /** Payments received, all dates. */
  received: number;
  payments: { date: number; amount: number }[];
};

export function projectFigures(state: AppState): ProjectFigures[] {
  const settings = state.production.settings;
  const catalog = effectiveCatalog(settings);
  return state.quotes.filter(isProjectQuote).map((q) => {
    const project = state.production.projects[q.id] ?? newProject(q.id, settings);
    let cost = 0;
    try {
      cost = computeProject(quoteLike(q), project, settings, catalog, state.profiles, state.shutterMotors).costs.total;
    } catch {
      cost = 0; // a job the costing cannot read yet counts no cost rather than breaking the page
    }
    const value = q.totals?.grand ?? 0;
    const revenue = Math.max(0, value - (q.totals?.tax ?? 0));
    const payments = projectPayments(state, q.id);
    return {
      quote: q,
      customerId: q.customerId,
      customer: customerName(state.customers, q.customerId),
      approvedAt: approvedAt(q),
      value,
      revenue,
      cost,
      profit: revenue - cost,
      received: paidTotal(payments),
      payments: payments.map((p) => ({ date: p.date, amount: p.amount })),
    };
  });
}

export type Totals = { count: number; value: number; revenue: number; cost: number; profit: number; received: number };
const zero = (): Totals => ({ count: 0, value: 0, revenue: 0, cost: 0, profit: 0, received: 0 });

const add = (t: Totals, f: ProjectFigures, received: number) => {
  t.count += 1;
  t.value += f.value;
  t.revenue += f.revenue;
  t.cost += f.cost;
  t.profit += f.profit;
  t.received += received;
};

/** Jobs approved in a year; received = payments for those jobs (any date). */
export function yearTotals(all: ProjectFigures[], year: number): Totals {
  const t = zero();
  for (const f of all) if (new Date(f.approvedAt).getFullYear() === year) add(t, f, f.received);
  return t;
}

/** Per month of a year: value approved that month, and payments received that month (from every job). */
export function monthly(all: ProjectFigures[], year: number): { month: number; revenue: number; value: number; received: number; count: number }[] {
  const out = Array.from({ length: 12 }, (_, month) => ({ month, revenue: 0, value: 0, received: 0, count: 0 }));
  for (const f of all) {
    const d = new Date(f.approvedAt);
    if (d.getFullYear() === year) {
      out[d.getMonth()].revenue += f.revenue;
      out[d.getMonth()].value += f.value;
      out[d.getMonth()].count += 1;
    }
    for (const p of f.payments) {
      const pd = new Date(p.date);
      if (pd.getFullYear() === year) out[pd.getMonth()].received += p.amount;
    }
  }
  return out;
}

/** Every year with an approved job, newest first. */
export function yearly(all: ProjectFigures[]): (Totals & { year: number })[] {
  const years = [...new Set(all.map((f) => new Date(f.approvedAt).getFullYear()))].sort((a, b) => b - a);
  return years.map((year) => ({ year, ...yearTotals(all, year) }));
}

export type CustomerFigures = Totals & { customerId: string; customer: string; projects: ProjectFigures[] };

/** Per customer, for the jobs approved in the year (all years when `year` is null), largest first. */
export function byCustomer(all: ProjectFigures[], year: number | null): CustomerFigures[] {
  const map = new Map<string, CustomerFigures>();
  for (const f of all) {
    if (year != null && new Date(f.approvedAt).getFullYear() !== year) continue;
    const c = map.get(f.customerId) ?? { customerId: f.customerId, customer: f.customer, projects: [], ...zero() };
    add(c, f, f.received);
    c.projects.push(f);
    map.set(f.customerId, c);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}
