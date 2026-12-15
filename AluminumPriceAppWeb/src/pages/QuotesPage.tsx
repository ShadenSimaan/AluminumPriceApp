import React, { useMemo, useState } from "react";
import { BarChart3, ChevronDown, ChevronLeft, FilePlus2, Phone, PhoneCall, Search, Upload, UserPlus } from "lucide-react";
import { RfqModal } from "../rfq/ui";
import type { Customer, Quote } from "../types";
import { customerName, dashboardStats, FOLLOW_UP_DAYS, quoteDisplayNumber, quoteMatches, quoteStatus, QUOTE_STATUSES, statusLabel, STATUS_STYLES, type QuoteStatus } from "../quote/status";
import QuoteStatusSelect from "./QuoteStatusSelect";
import { customerInitials } from "./customerUi";
import type { DraftRow } from "../customers/customerImport";

const CustomerImportDialog = React.lazy(() => import("../customers/CustomerImportDialog"));

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" });

type SortBy = "recent" | "name";

const DAY = 24 * 60 * 60 * 1000;

type CustomerRow = {
  customer: Customer;
  docs: Quote[];
  /** Newest document first; undefined for a customer with no document yet. */
  latest?: Quote;
  /** Newest document date, or when the customer was added. */
  lastActivity: number;
  total: number;
};

/**
 * The לקוחות page — the app's home: every customer as one card each (no documents here). The month in numbers and
 * the customers to call back open from the ניתוח button. Choosing a customer opens their card, where all their quotations and
 * payment requests are listed.
 */
export default function QuotesPage({
  quotes,
  customers,
  onOpenQuote,
  onSetStatus,
  onOpenCustomer,
  onNewCustomer,
  onImportCustomers,
  onNewQuoteForCustomer,
}: {
  quotes: Quote[];
  customers: Customer[];
  onOpenQuote: (id: string) => void;
  onSetStatus: (id: string, status: QuoteStatus) => void;
  /** Opens the customer's card (all their documents, production and orders). */
  onOpenCustomer: (customerId: string) => void;
  onNewCustomer: () => void;
  onImportCustomers: (rows: DraftRow[]) => void;
  onNewQuoteForCustomer: (customerId: string) => void;
}) {
  const [importOpen, setImportOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | "all">("all");
  const [sortBy, setSortBy] = useState<SortBy>("recent");
  const stats = useMemo(() => dashboardStats(quotes), [quotes]);
  const [followOpen, setFollowOpen] = useState(true);
  /** The month in numbers and the customers to call back open in their own window, so the page lists only customers. */
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const now = Date.now();

  const rows = useMemo<CustomerRow[]>(() => {
    const byCustomer = new Map<string, Quote[]>();
    for (const q of quotes) {
      const list = byCustomer.get(q.customerId);
      if (list) list.push(q);
      else byCustomer.set(q.customerId, [q]);
    }
    return customers.map((customer) => {
      const docs = (byCustomer.get(customer.id) ?? []).slice().sort((a, b) => b.date - a.date);
      return {
        customer,
        docs,
        latest: docs[0],
        lastActivity: docs[0]?.date ?? customer.createdAt ?? 0,
        total: docs.reduce((sum, q) => sum + (q.totals?.grand ?? 0), 0),
      };
    });
  }, [quotes, customers]);

  // Search matches the customer's details, or any of their documents (number, location…).
  const searched = useMemo(() => {
    const t = query.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter(
      (r) =>
        [r.customer.name, r.customer.phone, r.customer.email, r.customer.notes].filter(Boolean).join(" ").toLowerCase().includes(t) ||
        r.docs.some((q) => quoteMatches(q, customers, query))
    );
  }, [rows, customers, query]);

  // A status chip keeps the customers that have at least one document in that status.
  const counts = useMemo(() => {
    const out: Record<string, number> = { all: searched.length };
    for (const r of searched) for (const s of new Set(r.docs.map(quoteStatus))) out[s] = (out[s] ?? 0) + 1;
    return out;
  }, [searched]);

  const shown = useMemo(() => {
    const list = statusFilter === "all" ? searched : searched.filter((r) => r.docs.some((q) => quoteStatus(q) === statusFilter));
    return list.slice().sort((a, b) =>
      sortBy === "name"
        ? customerName(customers, a.customer.id).localeCompare(customerName(customers, b.customer.id), "he")
        : b.lastActivity - a.lastActivity
    );
  }, [searched, statusFilter, sortBy, customers]);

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
          <p className="text-sm text-slate-500">כל הלקוחות. לחיצה על לקוח פותחת את הכרטיס שלו עם כל ההצעות והחשבונות.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {quotes.length > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => setAnalysisOpen(true)} title="סיכום החודש, אחוז סגירה ולקוחות לחזור אליהם">
              <BarChart3 className="w-4 h-4" aria-hidden />
              ניתוח
              {stats.followUps.length > 0 && (
                <span className="text-xs rounded-full bg-amber-200 text-amber-900 px-1.5" title={`${stats.followUps.length} לקוחות לחזור אליהם`}>
                  {stats.followUps.length}
                </span>
              )}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)} title="ייבוא לקוחות מקובץ CSV / Excel / אנשי קשר">
            <Upload className="w-4 h-4" aria-hidden />
            <span className="hidden sm:inline">ייבוא</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={onNewCustomer}>
            <UserPlus className="w-4 h-4" aria-hidden />
            לקוח חדש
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

      {analysisOpen && (
        <RfqModal title="ניתוח — סיכום ומעקב" onClose={() => setAnalysisOpen(false)} dir="rtl">
          <div className="grid gap-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <Kpi label="הצעות פתוחות" value={String(stats.openCount)} hint={`שווי ${money.format(stats.openValue)}`} onClick={() => (setStatusFilter("sent"), setAnalysisOpen(false))} />
              <Kpi label="אושרו החודש" value={money.format(stats.approvedThisMonthValue)} hint={`${stats.approvedThisMonthCount} הצעות`} onClick={() => (setStatusFilter("approved"), setAnalysisOpen(false))} />
              <Kpi label="נוצרו החודש" value={String(stats.createdThisMonth)} />
              <Kpi label="אחוז סגירה" value={stats.winRate == null ? "—" : `${Math.round(stats.winRate * 100)}%`} hint="מתוך שאושרו או נדחו" />
            </div>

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
            {stats.followUps.length === 0 && <div className="text-sm text-slate-500">אין לקוחות שמחכים לתשובה מעל {FOLLOW_UP_DAYS} ימים.</div>}
          </div>
        </RfqModal>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-0 basis-full sm:basis-[14rem]">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="חיפוש לפי שם, טלפון, מספר הצעה או מיקום"
            aria-label="חיפוש לקוח"
            className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-sm"
          />
        </label>
        <select
          aria-label="מיון"
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as SortBy)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="recent">פעילות אחרונה</option>
          <option value="name">לפי שם (א–ת)</option>
        </select>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
        {chip("all", "הכל")}
        {QUOTE_STATUSES.map((s) => chip(s, statusLabel(s)))}
      </div>

      {shown.length === 0 ? (
        <div className="text-center text-slate-500 py-10 text-sm">
          {customers.length === 0 ? "עדיין אין לקוחות. מוסיפים לקוח חדש כדי להתחיל." : "אין לקוחות שמתאימים לחיפוש."}
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 min-w-0">
            {shown.map((r) => {
              const { customer, docs, latest } = r;
              const name = customerName(customers, customer.id);
              const phone = (customer.phone ?? "").trim();
              const st = latest ? quoteStatus(latest) : undefined;
              return (
                <li key={customer.id} className="min-w-0 rounded-xl border border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/30 transition-colors flex items-center gap-2 p-2.5">
                  <button type="button" className="min-w-0 flex-1 flex items-center gap-3 text-start" onClick={() => onOpenCustomer(customer.id)} title="כרטיס הלקוח">
                    <span className="shrink-0 w-11 h-11 rounded-full bg-sky-100 text-sky-800 font-bold flex items-center justify-center text-sm" aria-hidden>
                      {customerInitials(customer.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="font-semibold truncate">{name}</span>
                        {st && latest && (
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${STATUS_STYLES[st]}`}>{statusLabel(st, latest.documentType)}</span>
                        )}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {docs.length ? (
                          <>
                            {docs.length === 1 ? "מסמך אחד" : `${docs.length} מסמכים`} · <span dir="ltr" className="tabular-nums">{money.format(r.total)}</span>
                          </>
                        ) : (
                          "אין מסמכים עדיין"
                        )}
                      </span>
                      {latest && <span className="block text-xs text-slate-400">עודכן לאחרונה: {date.format(latest.date)}</span>}
                      {phone && <span className="block text-xs text-slate-400"><span dir="ltr">{phone}</span></span>}
                    </span>
                    <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
                  </button>
                  {phone ? (
                    <a href={`tel:${phone}`} className="btn btn-ghost px-2 shrink-0" aria-label={`חיוג ל${name}`} title={phone}>
                      <Phone className="w-4 h-4" aria-hidden />
                    </a>
                  ) : (
                    !docs.length && (
                      <button type="button" className="btn btn-ghost px-2 text-sky-700 shrink-0" aria-label={`הצעה חדשה ל${name}`} title="הצעה חדשה ללקוח" onClick={() => onNewQuoteForCustomer(customer.id)}>
                        <FilePlus2 className="w-4 h-4" aria-hidden />
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ul>
          <div className="text-sm text-slate-600 px-1">{shown.length} לקוחות</div>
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
