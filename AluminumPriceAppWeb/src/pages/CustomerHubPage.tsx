// תיקיית לקוח — one customer in one place: contact details and every quotation, each with its status. Approved
// quotations open their job under עבודות ביצוע (production and the supplier orders live there).
import { useMemo, useState } from "react";
import { ArrowRight, Copy, Factory, FilePlus2, FolderOpen, Mail, MoreVertical, Pencil, Phone, Trash2 } from "lucide-react";
import type { AppState } from "../types";
import { documentTypeLabel } from "../types";
import { quoteDisplayNumber, quoteStatus, type QuoteStatus } from "../quote/status";
import { QuoteLogo, QuoteNameEdit } from "./QuoteIdentity";
import QuoteStatusSelect from "./QuoteStatusSelect";
import { isProjectQuote } from "../projects/projects";
import { customerInitials, waLink } from "./customerUi";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short", year: "numeric" });

export type CustomerHubProps = {
  state: AppState;
  customerId: string;
  onBack: () => void;
  onEdit: () => void;
  onNewQuote: () => void;
  onOpenQuote: (quoteId: string) => void;
  onDuplicateQuote: (quoteId: string) => void;
  onDeleteQuote: (quoteId: string) => void;
  onSetStatus: (quoteId: string, status: QuoteStatus) => void;
  onRename: (quoteId: string, name: string) => void;
  onDuplicateCustomer: () => void;
  onDeleteCustomer: () => void;
  onOpenPdfFolder?: () => void;
  /** Opens an approved quotation under עבודות ביצוע. */
  onOpenProject?: (quoteId: string) => void;
};

export default function CustomerHubPage(props: CustomerHubProps) {
  const { state, customerId } = props;
  const customer = state.customers.find((c) => c.id === customerId);
  const docs = useMemo(() => state.quotes.filter((q) => q.customerId === customerId).sort((a, b) => b.date - a.date), [state.quotes, customerId]);
  const [menuOpen, setMenuOpen] = useState(false);

  if (!customer) {
    return (
      <section className="card p-6 text-center grid gap-3 justify-items-center">
        <div className="text-slate-600">הלקוח לא נמצא (ייתכן שנמחק).</div>
        <button type="button" className="btn btn-primary" onClick={props.onBack}>
          חזרה ללקוחות
        </button>
      </section>
    );
  }

  const approved = docs.filter((q) => q.documentType !== "payment_request" && quoteStatus(q) === "approved");
  const approvedSum = approved.reduce((s, q) => s + (q.totals?.grand ?? 0), 0);
  const phone = (customer.phone ?? "").trim();
  const email = (customer.email ?? "").trim();

  return (
    <div className="grid gap-4 min-w-0">
      {/* Header */}
      <section className="card p-4 sm:p-5 grid gap-4">
        <div className="flex items-start gap-3">
          <button type="button" className="btn btn-ghost px-2 -ms-1 shrink-0" onClick={props.onBack} aria-label="חזרה לרשימת הלקוחות" title="לכל הלקוחות">
            <ArrowRight className="w-5 h-5" aria-hidden />
          </button>
          <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-700 text-white text-lg font-bold shrink-0" aria-hidden>
            {customerInitials(customer.name)}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl font-bold leading-tight break-words">{customer.name}</h1>
            {customer.notes?.trim() && <p className="text-sm text-slate-600 mt-1 whitespace-pre-line">{customer.notes.trim()}</p>}
          </div>
          <div className="relative shrink-0">
            <button type="button" className="btn btn-ghost px-2" onClick={() => setMenuOpen((o) => !o)} aria-label="עוד פעולות" aria-expanded={menuOpen}>
              <MoreVertical className="w-5 h-5" aria-hidden />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden />
                <div role="menu" className="absolute end-0 top-full mt-1 z-50 min-w-[13rem] rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                  <MenuItem icon={Pencil} label="עריכת פרטי לקוח" onClick={() => (setMenuOpen(false), props.onEdit())} />
                  {props.onOpenPdfFolder && <MenuItem icon={FolderOpen} label="תיקיית PDF" onClick={() => (setMenuOpen(false), props.onOpenPdfFolder?.())} />}
                  <MenuItem icon={Copy} label="שכפול לקוח" onClick={() => (setMenuOpen(false), props.onDuplicateCustomer())} />
                  <div className="my-1 h-px bg-slate-100" />
                  <MenuItem icon={Trash2} label="מחיקת לקוח" danger onClick={() => (setMenuOpen(false), props.onDeleteCustomer())} />
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {phone && (
            <a className="btn btn-secondary" href={`tel:${phone}`} dir="ltr">
              <Phone className="w-4 h-4" aria-hidden />
              {phone}
            </a>
          )}
          {phone && (
            <a className="btn btn-secondary text-[#128C4B]" href={waLink(phone)} target="_blank" rel="noreferrer">
              וואטסאפ
            </a>
          )}
          {email && (
            <a className="btn btn-secondary max-w-full" href={`mailto:${email}`} dir="ltr">
              <Mail className="w-4 h-4 shrink-0" aria-hidden />
              <span className="truncate">{email}</span>
            </a>
          )}
          {!phone && !email && (
            <button type="button" className="btn btn-ghost text-sky-700" onClick={props.onEdit}>
              <Pencil className="w-4 h-4" aria-hidden />
              הוספת טלפון / אימייל
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Stat label="הצעות" value={String(docs.length)} />
          <Stat label="אושרו" value={String(approved.length)} />
          <Stat label="סכום מאושר" value={approvedSum ? money.format(approvedSum) : "—"} />
        </div>
      </section>

      {/* Every document */}
      <section className="card p-4 sm:p-5 grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">הצעות מחיר</h2>
          {/* On phones the + button of the bottom bar does this. (.btn sets display, so the wrapper hides it.) */}
          <span className="hidden lg:inline-flex">
            <button type="button" className="btn btn-primary" onClick={props.onNewQuote}>
              <FilePlus2 className="w-4 h-4" aria-hidden />
              הצעה חדשה
            </button>
          </span>
        </div>
        {docs.length === 0 ? (
          <EmptyJobs onNewQuote={props.onNewQuote} />
        ) : (
          <ul className="grid divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {docs.map((q) => {
              const isJob = isProjectQuote(q);
              return (
                <li key={q.id} className="bg-white p-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1 basis-[14rem]">
                  <button type="button" className="block w-full min-w-0 text-start" onClick={() => props.onOpenQuote(q.id)}>
                    <div className="font-semibold">
                      {documentTypeLabel(q.documentType)} <span className="tabular-nums">{quoteDisplayNumber(q)}</span>
                      {q.title?.trim() && q.title.trim() !== documentTypeLabel(q.documentType) && <span className="text-slate-500 font-normal"> · {q.title.trim()}</span>}
                      {q.id === state.current.quoteId && <span className="ms-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">פתוח כעת</span>}
                    </div>
                    <div className="text-xs text-slate-500">
                      {dateFmt.format(new Date(q.date))} · {(q.items?.length ?? 0) + (q.freeFormAdditions?.length ?? 0)} פריטים · <span className="tabular-nums">{money.format(q.totals?.grand ?? 0)}</span>
                    </div>
                  </button>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <QuoteLogo quote={q} state={state} />
                    <QuoteNameEdit quote={q} onRename={props.onRename} />
                  </div>
                  </div>
                  <QuoteStatusSelect quote={q} onChange={(s) => props.onSetStatus(q.id, s)} />
                  <div className="flex items-center gap-1">
                    {isJob && props.onOpenProject && (
                      <button type="button" className="btn btn-secondary px-2.5 text-emerald-700" onClick={() => props.onOpenProject?.(q.id)} title="פתיחה בעבודות ביצוע">
                        <Factory className="w-4 h-4" aria-hidden />
                        <span className="hidden sm:inline">לעבודה</span>
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost px-2" onClick={() => props.onDuplicateQuote(q.id)} aria-label="שכפול" title="שכפול לאותו לקוח">
                      <Copy className="w-4 h-4" aria-hidden />
                    </button>
                    <button type="button" className="btn btn-ghost px-2 text-rose-600 hover:bg-rose-50" onClick={() => props.onDeleteQuote(q.id)} aria-label="מחיקה" title="מחיקה">
                      <Trash2 className="w-4 h-4" aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function EmptyJobs({ onNewQuote }: { onNewQuote: () => void }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center grid gap-3 justify-items-center">
      <div className="text-slate-600">ללקוח זה עדיין אין הצעת מחיר.</div>
      <button type="button" className="btn btn-primary" onClick={onNewQuote}>
        <FilePlus2 className="w-4 h-4" aria-hidden />
        הצעת מחיר חדשה
      </button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 min-w-0">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="font-bold tabular-nums truncate">{value}</div>
    </div>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }: { icon: typeof Copy; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex w-full items-center gap-2 px-3 py-2.5 text-sm text-start ${danger ? "text-rose-600 hover:bg-rose-50" : "text-slate-700 hover:bg-slate-50"}`}>
      <Icon className="w-4 h-4 shrink-0" aria-hidden />
      {label}
    </button>
  );
}
