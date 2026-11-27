import { useMemo, useState } from "react";
import { Copy, Factory, FilePlus2, Search, Trash2 } from "lucide-react";
import type { Customer, Manufacturer, Profile, Quote } from "../types";
import { documentTypeLabel } from "../types";
import ManufacturerBadge from "../quote/ManufacturerBadge";
import { quoteManufacturers } from "../quote/manufacturers";
import { customerName, quoteDisplayNumber, quoteMatches, quoteStatus, QUOTE_STATUSES, statusLabel, type QuoteStatus } from "../quote/status";
import QuoteStatusSelect from "./QuoteStatusSelect";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" });

type DocFilter = "all" | "quote" | "payment_request";

/** Every saved quotation and payment request in one searchable list, newest first. */
export default function QuotesPage({
  quotes,
  customers,
  profiles,
  manufacturers,
  openQuoteId,
  onOpenQuote,
  onDuplicateQuote,
  onDeleteQuote,
  onSetStatus,
  onNewQuote,
  onOpenProduction,
}: {
  quotes: Quote[];
  customers: Customer[];
  profiles: Profile[];
  manufacturers: Manufacturer[];
  openQuoteId?: string;
  onOpenQuote: (id: string) => void;
  onDuplicateQuote: (id: string) => void;
  onDeleteQuote: (id: string) => void;
  onSetStatus: (id: string, status: QuoteStatus) => void;
  onNewQuote: () => void;
  /** Costing, supplier orders and cutting for a saved quotation. */
  onOpenProduction?: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | "all">("all");
  const [docFilter, setDocFilter] = useState<DocFilter>("all");

  const searched = useMemo(
    () =>
      quotes
        .filter((q) => docFilter === "all" || (q.documentType ?? "quote") === docFilter)
        .filter((q) => quoteMatches(q, customers, query))
        .sort((a, b) => b.date - a.date),
    [quotes, customers, query, docFilter]
  );
  const counts = useMemo(() => {
    const out: Record<string, number> = { all: searched.length };
    for (const q of searched) out[quoteStatus(q)] = (out[quoteStatus(q)] ?? 0) + 1;
    return out;
  }, [searched]);
  const shown = statusFilter === "all" ? searched : searched.filter((q) => quoteStatus(q) === statusFilter);
  const shownTotal = shown.reduce((sum, q) => sum + (q.totals?.grand ?? 0), 0);

  const chip = (key: QuoteStatus | "all", label: string) => (
    <button
      key={key}
      type="button"
      aria-pressed={statusFilter === key}
      onClick={() => setStatusFilter(key)}
      className={`px-3 py-1 rounded-full text-sm border transition-colors ${
        statusFilter === key ? "bg-sky-600 text-white border-sky-600" : "bg-white border-slate-200 text-slate-700 hover:border-slate-400"
      }`}
    >
      {label}
      <span className={`ms-1.5 text-xs ${statusFilter === key ? "text-sky-100" : "text-slate-400"}`}>{counts[key] ?? 0}</span>
    </button>
  );

  return (
    <section className="card p-4 sm:p-5 w-full min-w-0 grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">הצעות וחשבונות</h2>
          <p className="text-sm text-slate-500">כל המסמכים השמורים. לחיצה על שורה פותחת את המסמך.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onNewQuote}>
          <FilePlus2 className="w-4 h-4" aria-hidden />
          הצעה חדשה
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="חיפוש לפי לקוח, טלפון, מספר הצעה או מיקום"
            className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-sm"
          />
        </label>
        <select
          aria-label="סוג מסמך"
          value={docFilter}
          onChange={(event) => setDocFilter(event.target.value as DocFilter)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">כל סוגי המסמכים</option>
          <option value="quote">הצעות מחיר</option>
          <option value="payment_request">חשבונות עסקה</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {chip("all", "הכל")}
        {QUOTE_STATUSES.map((s) => chip(s, statusLabel(s)))}
      </div>

      {shown.length === 0 ? (
        <div className="text-center text-slate-500 py-10 text-sm">
          {quotes.length === 0 ? "עדיין אין מסמכים שמורים. הצעה נשמרת אוטומטית ברגע שיש לה שם לקוח." : "אין מסמכים שמתאימים לחיפוש."}
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-slate-500 text-xs border-b border-slate-200">
                <th className="text-start font-medium py-2 px-2">מס׳</th>
                <th className="text-start font-medium py-2 px-2">לקוח</th>
                <th className="text-start font-medium py-2 px-2">תאריך</th>
                <th className="text-start font-medium py-2 px-2">חברות</th>
                <th className="text-start font-medium py-2 px-2">פריטים</th>
                <th className="text-end font-medium py-2 px-2">סה״כ</th>
                <th className="text-start font-medium py-2 px-2">סטטוס</th>
                <th className="py-2 px-2"><span className="sr-only">פעולות</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((q) => {
                const companies = quoteManufacturers(q.items, profiles, manufacturers);
                const isOpen = q.id === openQuoteId;
                return (
                  <tr
                    key={q.id}
                    className={`border-b border-slate-100 cursor-pointer hover:bg-slate-50 ${isOpen ? "bg-sky-50/60" : ""}`}
                    onClick={() => onOpenQuote(q.id)}
                  >
                    <td className="py-2.5 px-2 tabular-nums whitespace-nowrap">
                      <div className="font-semibold">{quoteDisplayNumber(q)}</div>
                      <div className="text-xs text-slate-500">{documentTypeLabel(q.documentType)}</div>
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold">{customerName(customers, q.customerId)}</div>
                      {isOpen && <div className="text-xs text-sky-700">פתוח כעת</div>}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap text-slate-600">{date.format(q.date)}</td>
                    <td className="py-2.5 px-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {companies.length ? companies.map((m) => <ManufacturerBadge key={m.id} manufacturer={m} className="h-5" />) : <span className="text-slate-400">—</span>}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 tabular-nums">{q.items.length}</td>
                    <td className="py-2.5 px-2 text-end tabular-nums whitespace-nowrap font-semibold" dir="ltr">
                      {money.format(q.totals?.grand ?? 0)}
                    </td>
                    <td className="py-2.5 px-2">
                      <QuoteStatusSelect quote={q} onChange={(status) => onSetStatus(q.id, status)} />
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                      {onOpenProduction && q.documentType !== "payment_request" && (
                        <button
                          type="button"
                          className={`btn px-2 ${quoteStatus(q) === "approved" ? "btn-secondary text-emerald-700" : "btn-ghost"}`}
                          title="ייצור ועלויות — חישוב עלויות, הזמנת זכוכית ופרזול, חיתוך"
                          aria-label="ייצור ועלויות"
                          onClick={() => onOpenProduction(q.id)}
                        >
                          <Factory className="w-4 h-4" />
                          {quoteStatus(q) === "approved" && <span className="text-xs">ייצור</span>}
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost px-2" title="שכפול" aria-label="שכפול" onClick={() => onDuplicateQuote(q.id)}>
                        <Copy className="w-4 h-4" />
                      </button>
                      <button type="button" className="btn btn-ghost px-2 text-rose-600" title="מחיקה" aria-label="מחיקה" onClick={() => onDeleteQuote(q.id)}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex justify-between text-sm text-slate-600 px-2 pt-3">
            <span>{shown.length} מסמכים</span>
            <span>
              סה״כ: <b className="tabular-nums" dir="ltr">{money.format(shownTotal)}</b>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
