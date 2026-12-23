// עבודות ביצוע — approved jobs. A project is never a copy: it is the approved quotation itself (by id), so the
// quote, its production record and its supplier requests stay one set of data. Quotations marked לא אושרה (rejected),
// drafts and sent quotes are never projects; payment requests (חשבון עסקה) are billing documents, not jobs.
import { jobItemName, jobItems } from "../production/jobItems";
import { eklienSupplierSpec } from "../quote/eklienOptions";
import type { AppState, Customer, Quote } from "../types";
import type { RfqItem, SupplierRequest } from "../rfq/types";
import { createRfqItem, nextReference } from "../rfq/presets";
import { createSupplierRequest, rfqUuid } from "../rfq/rfqState";
import { customerName, quoteDisplayNumber, quoteStatus } from "../quote/status";
import { lineManufacturer } from "../quote/manufacturers";
import { EKLEIN_ID } from "../quote/manufacturers";
import type { ProjectPayment } from "../production/types";

export const isProjectQuote = (q: Pick<Quote, "status" | "documentType">) => q.documentType !== "payment_request" && quoteStatus(q) === "approved";

/** When the job was approved (the status change), else the quote's date. */
export const approvedAt = (q: Pick<Quote, "statusChangedAt" | "date">) => q.statusChangedAt ?? q.date;

export type CustomerProjects = { customer: Customer; projects: Quote[]; value: number; lastApproved: number };

/** Approved jobs grouped by customer, the latest approval first. */
export function projectsByCustomer(state: Pick<AppState, "quotes" | "customers">): CustomerProjects[] {
  const byCustomer = new Map<string, Quote[]>();
  for (const q of state.quotes) if (isProjectQuote(q)) byCustomer.set(q.customerId, [...(byCustomer.get(q.customerId) ?? []), q]);
  const out: CustomerProjects[] = [];
  for (const [id, list] of byCustomer) {
    const customer = state.customers.find((c) => c.id === id) ?? { id, name: customerName(state.customers, id), createdAt: 0 };
    const projects = list.slice().sort((a, b) => approvedAt(b) - approvedAt(a));
    out.push({ customer, projects, value: projects.reduce((s, q) => s + (q.totals?.grand ?? 0), 0), lastApproved: approvedAt(projects[0]) });
  }
  return out.sort((a, b) => b.lastApproved - a.lastApproved);
}

export function projectPayments(state: Pick<AppState, "production">, quoteId: string): ProjectPayment[] {
  return state.production.projects[quoteId]?.payments ?? [];
}

export const paidTotal = (payments: ProjectPayment[]) => payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);

/** Supplier requests that belong to a job: prepared for it, or the request its lines were priced from. */
export function projectRequests(state: Pick<AppState, "supplierRequests">, quote: Quote): SupplierRequest[] {
  const fromLines = new Set(quote.items.map((it) => it.supplierCost?.requestId).filter((x): x is string => Boolean(x)));
  return state.supplierRequests.filter((r) => r.projectQuoteId === quote.id || fromLines.has(r.id)).sort((a, b) => b.updatedAt - a.updatedAt);
}

const parse = (s: string | undefined) => {
  const n = Number(String(s ?? "").replace(/,/g, ".").replace(/[^\d.]/g, ""));
  return isFinite(n) && n > 0 ? n : null;
};

/**
 * The supplier request (הסכם / בקשה לספק) prepared from an approved quote: every product with its size, quantity,
 * location, opening drawing, glass, colour, series and the add-ons chosen — and nothing about the customer's
 * prices, the margin or the customer's contact details.
 */
/** An EKLIEN line: priced by the EKLIEN list, or on a profile of the EKLIEN company. */
export function isEklienLine(line: Quote["items"][number], state: Pick<AppState, "profiles" | "manufacturers">): boolean {
  return Boolean(line.eklien) || lineManufacturer(line, state.profiles, state.manufacturers)?.id === EKLEIN_ID;
}

/** Supplier requests (בקשה לספק) are for ordering from EKLIEN only: a job without EKLIEN lines has none. */
export function hasEklienLines(quote: Pick<Quote, "items">, state: Pick<AppState, "profiles" | "manufacturers">): boolean {
  return (quote.items ?? []).some((l) => isEklienLine(l, state));
}

export function supplierRequestFromQuote(state: AppState, quote: Quote, now = Date.now()): SupplierRequest {
  const unit = state.dimensionUnit ?? "cm";
  const req = createSupplierRequest({ company: state.rfqSettings.companyDefaults, defaultUnit: unit, now });
  const project = state.production.projects[quote.id];
  const taken: string[] = [];
  const series = new Set<string>();
  const items: RfqItem[] = [];
  const onlyEklien = hasEklienLines(quote, state);
  for (const [i, line] of jobItems(quote.items, project).entries()) {
    if (parse(line.qty) === null && project?.measurements?.[line.id]?.qty === 0) continue; // cancelled on site
    if (onlyEklien && !isEklienLine(line, state)) continue;
    const profile = state.profiles.find((p) => p.id === line.profileId) ?? state.profiles.find((p) => p.name === line.profileName);
    const maker = lineManufacturer(line, state.profiles, state.manufacturers);
    const seriesText = line.eklien ? `EKLIEN ${line.eklien.seriesId}` : [maker?.name, profile?.spec?.series].filter(Boolean).join(" ");
    if (seriesText) series.add(seriesText);
    const base: RfqItem = line.configuration
      ? structuredClone(line.configuration)
      : { ...createRfqItem({ id: rfqUuid(), openingType: "custom", unit, reference: "" }), customDescription: line.customerDescription || line.profileName || line.details || "פריט" };
    const category = base.category;
    const name = jobItemName(line, i);
    const ref = !name.startsWith("פריט ") && !taken.includes(name) ? name : nextReference(category, taken);
    taken.push(ref);
    const addons = (line.addons ?? []).filter((a) => a.checked).map((a) => a.name);
    const notes = [
      line.profileName ? `מוצר: ${line.profileName}` : "",
      // EKLIEN: the approved selections in the supplier's words (series, glass, hardware brand, handle, screens, blinds, motors).
      line.eklien ? `Approved spec: ${eklienSupplierSpec(line.eklien)}` : "",
      addons.length ? `תוספות: ${addons.join(", ")}` : "",
      line.details?.trim() ?? "",
      base.notes?.trim() ?? "",
    ].filter(Boolean);
    const item: RfqItem = {
      ...base,
      id: rfqUuid(),
      reference: ref,
      widthCm: parse(line.widthCm) ?? base.widthCm,
      heightCm: parse(line.heightCm) ?? base.heightCm,
      quantity: Math.max(1, Math.round(parse(line.qty) ?? base.quantity ?? 1)),
      location: line.location?.trim() || base.location || "",
      frameFinish: base.frameFinish || project?.profileColor || "",
      notes: [...new Set(notes)].join("\n"),
    };
    delete item.supplierPrice;
    items.push(item);
  }
  // The supplier the lines were bought from before (converted supplier quotation), else EKLIEN for EKLIEN lines.
  const pastSupplier = quote.items.map((it) => it.supplierCost?.supplierName).find(Boolean);
  const eklien = quote.items.some((it) => lineManufacturer(it, state.profiles, state.manufacturers)?.id === EKLEIN_ID);
  const profile = state.rfqSettings.suppliers.find((s) =>
    pastSupplier ? s.displayName.trim() === pastSupplier.trim() : eklien ? /EKL(IE|EI)N|אקליין/i.test(s.displayName) : false
  );
  const general = [
    series.size ? `סדרות: ${[...series].join(", ")}` : "",
    project?.profileColor ? `גוון פרופילים: ${project.profileColor}` : "",
    project?.profileNotes?.trim() ?? "",
  ].filter(Boolean);
  return {
    ...req,
    projectName: customerName(state.customers, quote.customerId),
    projectReference: `הצעה ${quoteDisplayNumber(quote)}`,
    generalSpecifications: general.join("\n"),
    notes: "",
    items,
    projectQuoteId: quote.id,
    ...(profile ? { supplierProfileId: profile.id, supplier: { ...profile.contact, name: profile.contact.name || profile.displayName } } : {}),
  };
}

/**
 * Makes sure an approved job has its supplier request ready: the request its lines came from is linked to it, or a
 * new one is prepared from the quote and saved (numbered). Nothing is sent. Returns the state unchanged when the job
 * already has one, or is not approved.
 */
export function ensureSupplierRequest(state: AppState, quoteId: string, now = Date.now()): AppState {
  const quote = state.quotes.find((q) => q.id === quoteId);
  if (!quote || !isProjectQuote(quote)) return state;
  if (state.supplierRequests.some((r) => r.projectQuoteId === quoteId)) return state;
  const fromLines = projectRequests(state, quote);
  if (fromLines.length) {
    const id = fromLines[0].id;
    return { ...state, supplierRequests: state.supplierRequests.map((r) => (r.id === id ? { ...r, projectQuoteId: quoteId } : r)) };
  }
  if (!quote.items.length || !hasEklienLines(quote, state)) return state;
  const req = { ...supplierRequestFromQuote(state, quote, now), number: state.nextSupplierRequestNumber };
  return { ...state, supplierRequests: [...state.supplierRequests, req], nextSupplierRequestNumber: state.nextSupplierRequestNumber + 1 };
}
