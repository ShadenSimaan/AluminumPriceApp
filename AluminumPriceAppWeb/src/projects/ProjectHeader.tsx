// The top of every section of an approved job: back to the job's tiles (and from the tiles to עבודות ביצוע), the customer and quotation, the approved value
// and the payments received, and the job's sections as tabs, all of them always visible.
import { useState } from "react";
import { ArrowRight, Banknote, FileText, Plus, Trash2, X } from "lucide-react";
import type { AppState, Quote } from "../types";
import type { AppTab } from "../shell/AppSidebar";
import type { ProductionState, ProjectPayment } from "../production/types";
import { newProject } from "../production/catalog";
import { QuoteLogo, QuoteNameEdit } from "../pages/QuoteIdentity";
import { customerName, quoteDisplayNumber } from "../quote/status";
import { EKLIEN_HIDDEN_ORDER_PAGES, isEklienJob } from "../quote/manufacturers";
import QuoteStatusSelect from "../pages/QuoteStatusSelect";
import type { QuoteStatus } from "../quote/status";
import { hasEklienLines, paidTotal, projectPayments } from "./projects";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat("he-IL", { day: "2-digit", month: "2-digit", year: "numeric" });

/** The sections of a job, in working order. `kind` matches the order pages (hidden for EKLIEN-only jobs). */
export const PROJECT_SECTIONS: { tab: AppTab; label: string; emoji: string; kind?: string; eklienOnly?: boolean }[] = [
  { tab: "jobHome", label: "ראשי", emoji: "🏠" },
  { tab: "siteMeasure", label: "מדידה בשטח", emoji: "📏" },
  { tab: "production", label: "ייצור ועלויות", emoji: "💰" },
  { tab: "profileOrders", label: "הזמנת חומר", emoji: "🧱", kind: "profiles" },
  { tab: "glassOrders", label: "זכוכית", emoji: "🪟", kind: "glass" },
  { tab: "hardwareOrders", label: "פרזול ואביזרים", emoji: "🔩", kind: "hardware" },
  { tab: "motorOrders", label: "מנועים", emoji: "⚡" },
  { tab: "boxOrders", label: "הזמנת ארגזים", emoji: "📦" },
  { tab: "shutterOrders", label: "הזמנת תריסים", emoji: "🎚️" },
  { tab: "preframeOrders", label: "פריקסטים ומשקופי עיוור", emoji: "📐" },
  { tab: "cuttingJobs", label: "מידות חיתוך", emoji: "✂️", kind: "cutting" },
  { tab: "rfq", label: "בקשה לספק EKLIEN", emoji: "📨", eklienOnly: true },
];

/** The sections of this job: EKLIEN jobs have no Klil/Alumil order pages; only they have a supplier request. */
export function projectSections(state: AppState, quote: Quote) {
  const eklien = hasEklienLines(quote, state);
  const eklienOnly = isEklienJob(quote, state.quotes, state.profiles, state.manufacturers);
  return PROJECT_SECTIONS.filter((s) => (s.eklienOnly ? eklien : !eklienOnly || !s.kind || !(EKLIEN_HIDDEN_ORDER_PAGES as readonly string[]).includes(s.kind)));
}


export default function ProjectHeader({
  state,
  quote,
  tab,
  onSection,
  onBack,
  onOpenQuote,
  onSetStatus,
  onRename,
  onUpdateProduction,
}: {
  state: AppState;
  quote: Quote;
  tab: AppTab;
  onSection: (tab: AppTab) => void;
  onBack: () => void;
  onOpenQuote: (quoteId: string) => void;
  onSetStatus: (quoteId: string, status: QuoteStatus) => void;
  onRename: (quoteId: string, name: string) => void;
  onUpdateProduction: (fn: (p: ProductionState) => ProductionState) => void;
}) {
  const sections = projectSections(state, quote);
  const payments = projectPayments(state, quote.id);
  const paid = paidTotal(payments);
  const value = quote.totals?.grand ?? 0;
  const [payOpen, setPayOpen] = useState(false);

  const setPayments = (fn: (list: ProjectPayment[]) => ProjectPayment[]) =>
    onUpdateProduction((p) => {
      const existing = p.projects[quote.id] ?? newProject(quote.id, p.settings);
      return { ...p, projects: { ...p.projects, [quote.id]: { ...existing, payments: fn(existing.payments ?? []), updatedAt: Date.now() } } };
    });

  return (
    <section className="card p-3 sm:p-4 grid gap-3 min-w-0">
      <div className="flex flex-wrap items-start gap-2">
        <button type="button" className="btn btn-ghost px-2 -ms-1 shrink-0" onClick={onBack} aria-label={tab === "jobHome" ? "חזרה לעבודות ביצוע" : "חזרה לחלקי העבודה"} title={tab === "jobHome" ? "לכל העבודות" : "לחלקי העבודה"}>
          <ArrowRight className="w-5 h-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1 basis-[12rem]">
          <div className="text-xs text-slate-500">עבודת ביצוע · הצעה {quoteDisplayNumber(quote)}</div>
          <div className="text-lg font-bold leading-tight truncate">{customerName(state.customers, quote.customerId)}</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {money.format(value)} · {paid ? <span className="text-emerald-700">התקבל {money.format(paid)}</span> : "טרם התקבל תשלום"}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <QuoteLogo quote={quote} state={state} />
            <QuoteNameEdit quote={quote} onRename={onRename} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 ms-auto">
          <QuoteStatusSelect quote={quote} onChange={(s) => onSetStatus(quote.id, s)} />
          <button type="button" className="btn btn-ghost px-2" onClick={() => setPayOpen((o) => !o)} aria-expanded={payOpen} title="תשלומים שהתקבלו">
            <Banknote className="w-4 h-4" aria-hidden />
            <span className="hidden sm:inline">תשלומים</span>
          </button>
          <button type="button" className="btn btn-ghost px-2" onClick={() => onOpenQuote(quote.id)} title="פתיחת הצעת המחיר">
            <FileText className="w-4 h-4" aria-hidden />
            <span className="hidden sm:inline">ההצעה</span>
          </button>
        </div>
      </div>

      {payOpen && <PaymentsEditor payments={payments} value={value} onChange={setPayments} onClose={() => setPayOpen(false)} />}

      {tab !== "jobHome" && (
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="חלקי העבודה">
        {/* The tiles screen (ראשי) is the back arrow. */}
        {sections.filter((s) => s.tab !== "jobHome").map((s) => {
          const active = s.tab === tab;
          return (
            <button
              key={s.tab}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSection(s.tab)}
              className={`rounded-full border px-2.5 sm:px-3 py-1.5 text-sm whitespace-nowrap transition-colors ${
                active ? "bg-sky-600 text-white border-sky-600" : "bg-white border-slate-200 text-slate-700 hover:border-sky-300"
              }`}
            >
              <span aria-hidden className="me-1">{s.emoji}</span>
              {s.label}
            </button>
          );
        })}
      </div>
      )}
    </section>
  );
}

function PaymentsEditor({ payments, value, onChange, onClose }: { payments: ProjectPayment[]; value: number; onChange: (fn: (l: ProjectPayment[]) => ProjectPayment[]) => void; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const paid = paidTotal(payments);
  const add = () => {
    const n = Number(amount.replace(/,/g, ""));
    if (!(n > 0)) return;
    onChange((l) => [...l, { id: crypto.randomUUID(), amount: n, date: new Date(date).getTime() || Date.now(), note: note.trim() }]);
    setAmount("");
    setNote("");
  };
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold text-sm">
          תשלומים שהתקבלו · <span className="tabular-nums">{money.format(paid)}</span>
          {value > 0 && <span className="text-slate-500 font-normal"> מתוך {money.format(value)} · יתרה {money.format(Math.max(0, value - paid))}</span>}
        </div>
        <button type="button" className="btn btn-ghost px-1.5" onClick={onClose} aria-label="סגירה">
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>
      {payments.length > 0 && (
        <ul className="grid gap-1">
          {payments
            .slice()
            .sort((a, b) => a.date - b.date)
            .map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-lg bg-white border border-emerald-100 px-2.5 py-1.5 text-sm">
                <span className="tabular-nums font-medium">{money.format(p.amount)}</span>
                <span className="text-slate-500 text-xs tabular-nums">{dateFmt.format(p.date)}</span>
                <span className="text-slate-600 text-xs truncate flex-1">{p.note}</span>
                <button type="button" className="btn btn-ghost px-1.5 text-rose-600" onClick={() => onChange((l) => l.filter((x) => x.id !== p.id))} aria-label="מחיקת תשלום">
                  <Trash2 className="w-3.5 h-3.5" aria-hidden />
                </button>
              </li>
            ))}
        </ul>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-[8rem_9rem_1fr_auto] gap-2">
        <input className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" inputMode="decimal" placeholder="סכום ₪" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="סכום" />
        <input className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="תאריך" />
        <input className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm col-span-2 sm:col-span-1" placeholder="הערה (מקדמה, צ׳ק…)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="הערה" />
        <button type="button" className="btn btn-primary justify-center col-span-2 sm:col-span-1" onClick={add} disabled={!(Number(amount.replace(/,/g, "")) > 0)}>
          <Plus className="w-4 h-4" aria-hidden />
          הוספה
        </button>
      </div>
    </div>
  );
}
