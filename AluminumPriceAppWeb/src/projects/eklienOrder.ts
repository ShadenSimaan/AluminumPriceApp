// Ordering a confirmed EKLIEN job: the whole job goes to EKLIEN in one request (every window as agreed with the
// customer), and at the end of the file the amount we pay EKLIEN — the supplier price, never the customer's.
import type { AppState, Quote } from "../types";
import type { SupplierRequest } from "../rfq/types";
import { eklienSupplierSpec } from "../quote/eklienOptions";
import { eklienMatchRows } from "../quote/eklienLink";
import { DEFAULT_EKLIEN_DEFAULTS } from "../quote/eklienPricing";
import { jobItems } from "../production/jobItems";
import { isEklienLine, supplierRequestFromQuote } from "./projects";

export type EklienPaymentRow = {
  lineId: string;
  reference: string;
  location: string;
  /** "W × H" in cm. */
  size: string;
  units: number;
  /** The approved selections in the supplier's words. */
  spec: string;
  /** USD per unit we pay: the supplier's own quotation when there is one, else the configuration list. */
  unitUsd: number | null;
  totalUsd: number | null;
  source: "quoted" | "list" | "missing";
  /** Choices whose price the supplier has not confirmed yet. */
  confirm: string[];
};

export type EklienPaymentTotals = { usd: number; ils: number; rate: number; units: number; missing: number; unconfirmed: number };

const num = (s: string | undefined) => {
  const n = Number(String(s ?? "").replace(/,/g, ".").replace(/[^\d.]/g, ""));
  return isFinite(n) && n > 0 ? n : 0;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/** One row per EKLIEN window of the job, with what we pay for it. */
export function eklienPaymentRows(quote: Pick<Quote, "items"> & { id?: string }, state: Pick<AppState, "profiles" | "manufacturers" | "eklienDefaults"> & Partial<Pick<AppState, "production">>): EklienPaymentRow[] {
  const defaults = state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS;
  const quoted = new Map(quote.items.map((l) => [l.id, l]));
  const lines = jobItems(quote.items, quote.id ? state.production?.projects[quote.id] : undefined).filter((l) => isEklienLine(l, state) && l.qty !== "0");
  return lines.map((line, i) => {
    const match = eklienMatchRows([line], state.profiles, defaults)[0];
    const was = quoted.get(line.id);
    // The supplier quoted the size it was asked for: a size changed on site needs a new price.
    const resized = !was || num(was.widthCm) !== num(line.widthCm) || num(was.heightCm) !== num(line.heightCm);
    const units = Math.max(1, Math.round(num(line.qty) || 1));
    const unitUsd = match?.quotedUsd ?? match?.listUsd ?? null;
    return {
      lineId: line.id,
      reference: line.jobName || line.configuration?.reference?.trim() || match?.reference || `#${i + 1}`,
      location: line.location?.trim() || line.configuration?.location?.trim() || "",
      size: `${num(line.widthCm) || "?"} × ${num(line.heightCm) || "?"}`,
      units,
      spec: line.eklien ? eklienSupplierSpec(line.eklien) : [match?.series, match?.config].filter(Boolean).join(" · ") || line.profileName || "",
      unitUsd: unitUsd == null ? null : r2(unitUsd),
      totalUsd: unitUsd == null ? null : r2(unitUsd * units),
      source: match?.quotedUsd != null ? "quoted" : match?.listUsd != null ? "list" : "missing",
      confirm: match?.quotedUsd != null ? (resized ? ["המידה השתנתה במדידה בשטח — לבקש מחיר מעודכן"] : []) : match?.confirm ?? [],
    };
  });
}

export function eklienPaymentTotals(rows: EklienPaymentRow[], rate: number): EklienPaymentTotals {
  const usd = r2(rows.reduce((s, r) => s + (r.totalUsd ?? 0), 0));
  return {
    usd,
    ils: Math.round(usd * rate),
    rate,
    units: rows.reduce((s, r) => s + r.units, 0),
    missing: rows.filter((r) => r.unitUsd == null).length,
    unconfirmed: rows.filter((r) => r.confirm.length > 0).length,
  };
}

/** The job's request rebuilt from the approved quote, keeping its number, dates, supplier and answers' ids. */
export function refreshedEklienRequest(state: AppState, quote: Quote, existing: SupplierRequest | undefined, now = Date.now()): SupplierRequest {
  const fresh = supplierRequestFromQuote(state, quote, now);
  if (!existing) return fresh;
  return {
    ...fresh,
    id: existing.id,
    number: existing.number,
    createdAt: existing.createdAt,
    updatedAt: now,
    supplierProfileId: existing.supplierProfileId ?? fresh.supplierProfileId,
    supplier: existing.supplier?.name ? existing.supplier : fresh.supplier,
    notes: existing.notes || fresh.notes,
  };
}
