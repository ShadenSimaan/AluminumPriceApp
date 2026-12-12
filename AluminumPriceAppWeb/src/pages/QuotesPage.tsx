import React, { useMemo, useState } from "react";
import { ChevronDown, Copy, Factory, FilePlus2, PhoneCall, Search, Trash2, Upload, UserPlus } from "lucide-react";
import type { Customer, Manufacturer, Profile, Quote } from "../types";
import { documentTypeLabel } from "../types";
import ManufacturerBadge from "../quote/ManufacturerBadge";
import { quoteManufacturers } from "../quote/manufacturers";
import { customerName, dashboardStats, FOLLOW_UP_DAYS, quoteDisplayNumber, quoteMatches, quoteStatus, QUOTE_STATUSES, statusLabel, type QuoteStatus } from "../quote/status";
import QuoteStatusSelect from "./QuoteStatusSelect";
import type { DraftRow } from "../customers/customerImport";

const CustomerImportDialog = React.lazy(() => import("../customers/CustomerImportDialog"));

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" });

type DocFilter = "all" | "quote" | "payment_request";

const DAY = 24 * 60 * 60 * 1000;

/**
 * The לקוחות page — the app's home: the month in numbers and the customers to call back on top, then one searchable
 * list of every saved quotation and payment request, newest first. A customer's name opens their card; customers
 * without a document yet are listed at the end, so every customer is on the one list.
 */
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
  onOpenCustomer,
  onNewCustomer,
  onImportCustomers,
  onNewQuoteForCustomer,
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
  /** Opens the customer's card (all their documents, production and orders). */
  onOpenCustomer: (customerId: string) => void;
  onNewCustomer: () => void;
  onImportCustomers: (rows: DraftRow[]) => void;
  onNewQuoteForCustomer: (customerId: string) => void;
}) {
  const [importOpen, setImportOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | "all">("all");
  const [docFilter, setDocFilter] = useState<DocFilter>("all");
  const stats = useMemo(() => dashboardStats(quotes), [quotes]);
  const [followOpen, setFollowOpen] = useState(true);
  const now = Date.now();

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
  // Customers with no document yet: at the end of the list while nothing narrows it to documents.
  const withoutDocs = useMemo(() => {
    if (statusFilter !== "all" || docFilter !== "all") return [];
    const has = new Set(quotes.map((q) => q.customerId));
    const t = query.trim().toLowerCase();
    return customers
      .filter((c) => !has.has(c.id))
      .filter((c) => !t || [c.name, c.phone, c.email, c.notes].filter(Boolean).join(" ").toLowerCase().includes(t))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [customers, quotes, query, statusFilter, docFilter]);
  // a span on phones, where the whole card is already a button
  const nameButton = (customerId: string, className = "") => (
    <span
      role="link"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.stopPropagation();
          onOpenCustomer(customerId);
        }
      }}
      className={`cursor-pointer font-semibold text-start hover:text-sky-700 hover:underline ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        onOpenCustomer(customerId);
      }}
      title="כרטיס הלקוח"
    >
      {customerName(customers, customerId)}
    </span>
  );

  const chip = (key: QuoteStatus | "all", label: string) => (
    <button
      key={key}
      type="button"
      aria-pressed={statusFilter === key}
      onClick={() => setStatusFilter(key)}
      className={`shrink-0 px-3 py-1 rounded-full text-sm border transition-colors ${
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
          <h2 className="text-xl font-semibold">לקוחות</h2>
          <p className="text-sm text-slate-500">כל הלקוחות וההצעות והחשבונות שלהם. לחיצה על שורה פותחת את המסמך, ועל שם הלקוח — את הכרטיס שלו.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)} title="ייבוא לקוחות מקובץ CSV / Excel / אנשי קשר">
            <Upload className="w-4 h-4" aria-hidden />
            <span className="hidden sm:inline">ייבוא</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={onNewCustomer}>
            <UserPlus className="w-4 h-4" aria-hidden />
            לקוח חדש
          </button>
          <button type="button" className="btn btn-primary" onClick={onNewQuote}>
            <FilePlus2 className="w-4 h-4" aria-hidden />
            הצעה חדשה
          </button>
        </div>
      </div>
      {importOpen && (
        <React.Suspense fallback={null}>
          <CustomerImportDialog
            customers={customers}
            onClose={() => setImportOpen(false)}
            onImport={(rows) => {
              onImportCustomers(rows);
              setImportOpen(false);
            }}
          />
        </React.Suspense>
      )}

      {quotes.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <Kpi label="הצעות פתוחות" value={String(stats.openCount)} hint={`שווי ${money.format(stats.openValue)}`} onClick={() => setStatusFilter("sent")} />
          <Kpi label="אושרו החודש" value={money.format(stats.approvedThisMonthValue)} hint={`${stats.approvedThisMonthCount} הצעות`} onClick={() => setStatusFilter("approved")} />
          <Kpi label="נוצרו החודש" value={String(stats.createdThisMonth)} />
          <Kpi label="אחוז סגירה" value={stats.winRate == null ? "—" : `${Math.round(stats.winRate * 100)}%`} hint="מתוך שאושרו או נדחו" />
        </div>
      )}

      {stats.followUps.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70">
          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-2 text-start"
            onClick={() => setFollowOpen((o) => !o)}
            aria-expanded={followOpen}
          >
            <PhoneCall className="w-4 h-4 text-amber-700 shrink-0" aria-hidden />
            <span className="font-semibold text-amber-900">לחזור ללקוח</span>
            <span className="text-xs rounded-full bg-amber-200/70 text-amber-900 px-1.5">{stats.followUps.length}</span>
            <span className="text-xs text-amber-800/80 truncate hidden sm:inline">נשלחו לפני {FOLLOW_UP_DAYS} ימים או יותר ועדיין אין תשובה</span>
            <ChevronDown className={`w-4 h-4 ms-auto text-amber-800 transition-transform ${followOpen ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {followOpen && (
            <ul className="grid gap-1 px-2 pb-2">
              {stats.followUps.slice(0, 5).map((q) => {
                const customer = customers.find((c) => c.id === q.customerId);
                return (
                  <li key={q.id} className="flex items-center gap-2 rounded-lg bg-white border border-amber-100 px-2.5 py-1.5">
                    <button type="button" className="min-w-0 flex-1 text-start" onClick={() => onOpenQuote(q.id)}>
                      <span className="block font-medium truncate">{customerName(customers, q.customerId)}</span>
                      <span className="block text-xs text-slate-500">
                        {quoteDisplayNumber(q)} · נשלחה לפני {Math.floor((now - (q.statusChangedAt ?? q.date)) / DAY)} ימים · <span dir="ltr">{money.format(q.totals?.grand ?? 0)}</span>
                      </span>
                    </button>
                    {customer?.phone && (
                      <a href={`tel:${customer.phone}`} className="btn btn-secondary px-2.5 py-1.5" aria-label={`חיוג ל${customer.name}`} title={customer.phone}>
                        <PhoneCall className="w-4 h-4" aria-hidden />
                      </a>
                    )}
                    <QuoteStatusSelect quote={q} onChange={(status) => onSetStatus(q.id, status)} />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-0 basis-full sm:basis-[14rem]">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="חיפוש לפי לקוח, טלפון, מספר הצעה או מיקום"
            aria-label="חיפוש לקוח או מסמך"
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

      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
        {chip("all", "הכל")}
        {QUOTE_STATUSES.map((s) => chip(s, statusLabel(s)))}
      </div>

      {shown.length === 0 && withoutDocs.length === 0 ? (
        <div className="text-center text-slate-500 py-10 text-sm">
          {quotes.length === 0 && customers.length === 0 ? "עדיין אין לקוחות. מוסיפים לקוח חדש, או יוצרים הצעה — היא נשמרת ברגע שיש לה שם לקוח." : "אין לקוחות או מסמכים שמתאימים לחיפוש."}
        </div>
      ) : (
        <>
        {/* Phones: one card per document */}
        <ul className="sm:hidden grid gap-2">
          {shown.map((q) => (
            <li key={q.id} className={`rounded-xl border p-3 grid gap-2 ${q.id === openQuoteId ? "border-sky-300 bg-sky-50/60" : "border-slate-200 bg-white"}`}>
              <button type="button" className="text-start grid gap-0.5" onClick={() => onOpenQuote(q.id)}>
                <span className="flex items-baseline justify-between gap-2">
                  {nameButton(q.customerId, "truncate")}
                  <span className="font-bold tabular-nums whitespace-nowrap" dir="ltr">{money.format(q.totals?.grand ?? 0)}</span>
                </span>
                <span className="text-xs text-slate-500">
                  {documentTypeLabel(q.documentType)} {quoteDisplayNumber(q)} · {date.format(q.date)} · {q.items.length} פריטים
                </span>
              </button>
              <div className="flex items-center gap-1">
                <QuoteStatusSelect quote={q} onChange={(status) => onSetStatus(q.id, status)} />
                <span className="flex-1" />
                {onOpenProduction && q.documentType !== "payment_request" && (
                  <button type="button" className="btn btn-ghost px-2" aria-label="ייצור ועלויות" onClick={() => onOpenProduction(q.id)}>
                    <Factory className="w-4 h-4" />
                  </button>
                )}
                <button type="button" className="btn btn-ghost px-2" aria-label="שכפול" onClick={() => onDuplicateQuote(q.id)}>
                  <Copy className="w-4 h-4" />
                </button>
                <button type="button" className="btn btn-ghost px-2 text-rose-600" aria-label="מחיקה" onClick={() => onDeleteQuote(q.id)}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
          {withoutDocs.map((c) => (
            <li key={c.id} className="rounded-xl border border-dashed border-slate-200 bg-white p-3 flex items-center gap-2">
              <button type="button" className="flex-1 min-w-0 text-start" onClick={() => onOpenCustomer(c.id)}>
                <span className="block font-semibold truncate">{c.name}</span>
                <span className="block text-xs text-slate-500">{c.phone ? <span dir="ltr">{c.phone}</span> : null} {c.phone ? "· " : ""}אין מסמכים עדיין</span>
              </button>
              <button type="button" className="btn btn-ghost px-2 text-sky-700" aria-label={`הצעה חדשה ל${c.name}`} onClick={() => onNewQuoteForCustomer(c.id)}>
                <FilePlus2 className="w-4 h-4" />
              </button>
            </li>
          ))}
          <li className="flex justify-between text-sm text-slate-600 px-1 pt-1">
            <span>{shown.length} מסמכים{withoutDocs.length ? ` · ${withoutDocs.length} לקוחות בלי מסמך` : ""}</span>
            <span>
              סה״כ: <b className="tabular-nums" dir="ltr">{money.format(shownTotal)}</b>
            </span>
          </li>
        </ul>
        <div className="hidden sm:block overflow-x-auto -mx-1">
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
                      {nameButton(q.customerId)}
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
              {withoutDocs.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 cursor-pointer hover:bg-slate-50" onClick={() => onOpenCustomer(c.id)}>
                  <td className="py-2.5 px-2 text-slate-400">—</td>
                  <td className="py-2.5 px-2">
                    <div className="font-semibold">{c.name}</div>
                    {c.phone && <div className="text-xs text-slate-500" dir="ltr">{c.phone}</div>}
                  </td>
                  <td className="py-2.5 px-2 text-slate-400 text-xs" colSpan={5}>
                    אין מסמכים עדיין
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    <button type="button" className="btn btn-ghost px-2 text-sky-700" title="הצעה חדשה ללקוח" aria-label={`הצעה חדשה ל${c.name}`} onClick={() => onNewQuoteForCustomer(c.id)}>
                      <FilePlus2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-between text-sm text-slate-600 px-2 pt-3">
            <span>{shown.length} מסמכים{withoutDocs.length ? ` · ${withoutDocs.length} לקוחות בלי מסמך` : ""}</span>
            <span>
              סה״כ: <b className="tabular-nums" dir="ltr">{money.format(shownTotal)}</b>
            </span>
          </div>
        </div>
        </>
      )}
    </section>
  );
}

function Kpi({ label, value, hint, onClick }: { label: string; value: string; hint?: string; onClick?: () => void }) {
  const body = (
    <>
      <span className="block text-xs text-slate-500">{label}</span>
      <span className="block text-lg font-bold tabular-nums leading-tight mt-0.5" dir="auto">{value}</span>
      {hint && <span className="block text-[11px] text-slate-500 truncate">{hint}</span>}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-start hover:border-sky-300 hover:bg-sky-50/50" title="סינון הרשימה">
      {body}
    </button>
  ) : (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">{body}</div>
  );
}
