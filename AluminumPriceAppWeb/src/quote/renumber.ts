// One running number for windows and doors: W-01, W-02, D-03, W-04. Quotations made when doors had their own count
// (W-01, D-01) are renumbered once per device, in the order of their items, together with what the job keeps as its own
// copy of the name: draft glass orders, frames, hand-added rows and supplier requests. Pure functions, no UI.
import type { AppState, LineItem } from "../types";
import type { SupplierRequest } from "../rfq/types";
import { formatReference, referenceNumber, referencePrefix } from "../rfq/presets";
import { isWindowLine } from "../production/jobItems";

export const NUMBERING_VERSION = 1;

type Renamed = { byId: Map<string, string>; byRef: Map<string, string> };

/** Two items share a number (W-01 and D-01). */
export function numbersClash(refs: (string | undefined)[]): boolean {
  const numbers = refs.map((r) => referenceNumber(r ?? "")).filter((n): n is number => n != null);
  return new Set(numbers).size < numbers.length;
}

/** Names typed by hand ("כניסה") stay; every other window takes the next number, also when its name was empty. */
export function renumberLines(items: LineItem[]): { items: LineItem[]; renamed: Renamed } | null {
  if (!numbersClash(items.map((it) => it.configuration?.reference))) return null;
  const renamed: Renamed = { byId: new Map(), byRef: new Map() };
  let n = 0;
  const out = items.map((it) => {
    const cfg = it.configuration;
    const old = cfg?.reference?.trim() ?? "";
    if ((old && referenceNumber(old) == null) || !isWindowLine(it)) return it;
    n += 1;
    // A sized item without a drawing has no name of its own: the job pages give it the number left free here.
    if (!cfg) return it;
    const reference = formatReference(old ? (old[0].toUpperCase() as "W" | "D") : referencePrefix(cfg.category), n);
    renamed.byId.set(it.id, reference);
    if (old && !renamed.byRef.has(old)) renamed.byRef.set(old, reference);
    return reference === cfg.reference ? it : { ...it, configuration: { ...cfg, reference } };
  });
  return { items: out, renamed };
}

/** The job's own copies of the names: a row of a known item by its id, any other row by the old name. */
function renameRows<T>(value: T, renamed: Renamed): T {
  if (Array.isArray(value)) return value.map((v) => renameRows(v, renamed)) as T;
  if (!value || typeof value !== "object") return value;
  const row = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k] = renameRows(v, renamed);
  if (typeof row.reference === "string") {
    const old = row.reference.trim();
    const id = typeof row.lineId === "string" && row.lineId ? row.lineId : typeof row.rowKey === "string" ? row.rowKey.split(":")[0] : "";
    const ours = referenceNumber(old) != null || /^פריט \d+$/.test(old);
    const next = id ? (ours ? renamed.byId.get(id) : undefined) : renamed.byRef.get(old);
    if (next) out.reference = next;
  }
  return out as T;
}

/** A request whose supplier already answered keeps its numbers: the answer refers to them. */
export function renumberRequest<R extends SupplierRequest | null>(req: R): R {
  if (!req || req.supplierQuotation || !numbersClash(req.items.map((i) => i.reference))) return req;
  const names = new Map<string, string>();
  let n = 0;
  const items = req.items.map((it) => {
    const old = it.reference.trim();
    if (old && referenceNumber(old) == null) return it;
    n += 1;
    const reference = formatReference(old ? (old[0].toUpperCase() as "W" | "D") : referencePrefix(it.category), n);
    names.set(it.id, reference);
    return { ...it, reference };
  });
  const questions = req.questions.map((q) => {
    const ref = names.get(q.itemId);
    return ref && q.params.ref ? { ...q, params: { ...q.params, ref } } : q;
  });
  return { ...req, items, questions };
}

/** Renumber everything saved. Run only on up-to-date data (after the cloud's answer), or old copies would be sent as edits. */
export function renumberState(state: AppState): AppState {
  if ((state.numberingVersion ?? 0) >= NUMBERING_VERSION) return state;
  const projects = { ...state.production.projects };
  let glassOrders = state.production.glassOrders;
  const quotes = state.quotes.map((q) => {
    const r = renumberLines(q.items ?? []);
    if (!r) return q;
    const project = projects[q.id];
    if (project) {
      const measurements = project.measurements && Object.fromEntries(
        Object.entries(project.measurements).map(([id, m]) => {
          const next = m.reference && referenceNumber(m.reference) != null ? r.renamed.byId.get(id) : undefined;
          return [id, next ? { ...m, reference: next } : m];
        })
      );
      projects[q.id] = { ...renameRows(project, r.renamed), ...(measurements ? { measurements } : {}) };
    }
    // An order the factory already has keeps the names written on it.
    glassOrders = glassOrders.map((o) => (o.quoteId === q.id && o.status === "draft" ? { ...o, lines: renameRows(o.lines, r.renamed) } : o));
    return { ...q, items: r.items };
  });
  const current = renumberLines(state.current.items);
  return {
    ...state,
    numberingVersion: NUMBERING_VERSION,
    quotes,
    current: current ? { ...state.current, items: current.items } : state.current,
    supplierRequests: state.supplierRequests.map(renumberRequest),
    rfqDraft: renumberRequest(state.rfqDraft),
    production: { ...state.production, projects, glassOrders },
  };
}
