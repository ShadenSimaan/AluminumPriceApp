import { useMemo } from "react";
import { ArrowLeft, FilePlus2, PhoneCall, Truck, Users } from "lucide-react";
import type { Customer, Quote } from "../types";
import { documentTypeLabel } from "../types";
import type { SupplierRequest } from "../rfq/types";
import { customerName, dashboardStats, FOLLOW_UP_DAYS, quoteDisplayNumber, type QuoteStatus } from "../quote/status";
import QuoteStatusSelect from "./QuoteStatusSelect";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" });
const DAY = 24 * 60 * 60 * 1000;

/** Start page: what needs attention today, the month in numbers, and the latest documents. */
export default function DashboardPage({
  quotes,
  customers,
  supplierRequests,
  onOpenQuote,
  onSetStatus,
  onNewQuote,
  onGoTo,
}: {
  quotes: Quote[];
  customers: Customer[];
  supplierRequests: SupplierRequest[];
  onOpenQuote: (id: string) => void;
  onSetStatus: (id: string, status: QuoteStatus) => void;
  onNewQuote: () => void;
  onGoTo: (tab: "quotes" | "customers" | "rfq") => void;
}) {
  const stats = useMemo(() => dashboardStats(quotes), [quotes]);
  const recent = useMemo(() => [...quotes].sort((a, b) => b.date - a.date).slice(0, 6), [quotes]);
  const now = Date.now();

  const kpi = (label: string, value: string, hint?: string) => (
    <div className="card p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="text-2xl font-bold tabular-nums mt-1" dir="auto">{value}</div>
      {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
    </div>
  );

  const row = (q: Quote, extra?: string) => (
    <li key={q.id}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenQuote(q.id)}
        onKeyDown={(event) => event.key === "Enter" && onOpenQuote(q.id)}
        className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-slate-50 cursor-pointer"
      >
        <div className="min-w-0 flex-1">
          <div className="font-semibold truncate">{customerName(customers, q.customerId)}</div>
          <div className="text-xs text-slate-500">
            {documentTypeLabel(q.documentType)} {quoteDisplayNumber(q)} · {extra ?? date.format(q.date)}
          </div>
        </div>
        <div className="tabular-nums font-semibold whitespace-nowrap" dir="ltr">{money.format(q.totals?.grand ?? 0)}</div>
        <QuoteStatusSelect quote={q} onChange={(status) => onSetStatus(q.id, status)} />
      </div>
    </li>
  );

  return (
    <section className="grid gap-4 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">שלום, אלום סמעאן סאמי</h1>
          <p className="text-sm text-slate-500">{new Intl.DateTimeFormat("he-IL", { dateStyle: "full" }).format(now)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={onNewQuote}>
            <FilePlus2 className="w-4 h-4" aria-hidden />
            הצעה חדשה
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onGoTo("rfq")}>
            <Truck className="w-4 h-4" aria-hidden />
            בקשה לספק
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onGoTo("customers")}>
            <Users className="w-4 h-4" aria-hidden />
            לקוחות
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpi("הצעות פתוחות", String(stats.openCount), `שווי ${money.format(stats.openValue)}`)}
        {kpi("אושרו החודש", money.format(stats.approvedThisMonthValue), `${stats.approvedThisMonthCount} הצעות`)}
        {kpi("הצעות שנוצרו החודש", String(stats.createdThisMonth))}
        {kpi("אחוז סגירה", stats.winRate == null ? "—" : `${Math.round(stats.winRate * 100)}%`, "מתוך הצעות שאושרו או נדחו")}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <section className="card p-4 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <PhoneCall className="w-4 h-4 text-amber-600" aria-hidden />
            <h2 className="text-lg font-semibold">לחזור ללקוח</h2>
          </div>
          <p className="text-xs text-slate-500 mb-2">הצעות שנשלחו לפני {FOLLOW_UP_DAYS} ימים או יותר ועדיין אין תשובה.</p>
          {stats.followUps.length ? (
            <ul className="grid">{stats.followUps.slice(0, 6).map((q) => row(q, `נשלחה לפני ${Math.floor((now - (q.statusChangedAt ?? q.date)) / DAY)} ימים`))}</ul>
          ) : (
            <p className="text-sm text-slate-500 py-4 text-center">אין הצעות שמחכות לתשובה. סמנו הצעה כ״נשלחה ללקוח״ כדי לעקוב אחריה.</p>
          )}
        </section>

        <section className="card p-4 min-w-0">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-lg font-semibold">מסמכים אחרונים</h2>
            <button type="button" className="btn btn-ghost text-sky-700" onClick={() => onGoTo("quotes")}>
              לכל ההצעות
              <ArrowLeft className="w-4 h-4" aria-hidden />
            </button>
          </div>
          {recent.length ? (
            <ul className="grid">{recent.map((q) => row(q))}</ul>
          ) : (
            <p className="text-sm text-slate-500 py-4 text-center">עדיין אין מסמכים. התחילו בהצעה חדשה.</p>
          )}
        </section>
      </div>

      {supplierRequests.length > 0 && (
        <section className="card p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">בקשות לספקים</h2>
            <button type="button" className="btn btn-ghost text-sky-700" onClick={() => onGoTo("rfq")}>
              לכל הבקשות
              <ArrowLeft className="w-4 h-4" aria-hidden />
            </button>
          </div>
          <p className="text-sm text-slate-600">{supplierRequests.length} בקשות שמורות.</p>
        </section>
      )}
    </section>
  );
}
