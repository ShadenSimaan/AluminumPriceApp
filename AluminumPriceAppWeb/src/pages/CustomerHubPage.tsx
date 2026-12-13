// כרטיס לקוח — everything about one customer in one place: contact details, a new quotation, every document, and for
// each job (saved quotation) its production / costing and every order (glass, profiles, hardware, motors, pre-frames,
// cutting). The app opens on the customers list; choosing a customer leads here.
import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  Copy,
  Factory,
  FilePlus2,
  FileText,
  FolderOpen,
  Hammer,
  Layers,
  Mail,
  MoreVertical,
  Package,
  Pencil,
  Phone,
  Scissors,
  SquareDashed,
  Trash2,
  Zap,
} from "lucide-react";
import type { AppState, Quote } from "../types";
import { documentTypeLabel } from "../types";
import { quoteDisplayNumber, quoteStatus, type QuoteStatus } from "../quote/status";
import QuoteStatusSelect from "./QuoteStatusSelect";
import { effectiveCatalog, newProject } from "../production/catalog";
import { computeProject, quoteLike } from "../production/compute";
import { profileOrderRows } from "../production/profileOrder";
import { motorOrderRows } from "../production/motorOrder";
import { preframeOrderSummary } from "../production/preframeOrder";
import { GLASS_ORDER_STATUS_LABELS, orderNumberText } from "../production/glassOrders";
import type { OrderKind } from "../production/ProductionPage";
import { customerInitials, waLink } from "./customerUi";
import { EKLIEN_HIDDEN_ORDER_PAGES, isEklienJob } from "../quote/manufacturers";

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
  onOpenProduction: (quoteId: string) => void;
  onOpenOrders: (kind: OrderKind, quoteId: string) => void;
  onDuplicateCustomer: () => void;
  onDeleteCustomer: () => void;
  onOpenPdfFolder?: () => void;
};

export default function CustomerHubPage(props: CustomerHubProps) {
  const { state, customerId } = props;
  const customer = state.customers.find((c) => c.id === customerId);
  const docs = useMemo(() => state.quotes.filter((q) => q.customerId === customerId).sort((a, b) => b.date - a.date), [state.quotes, customerId]);
  const jobs = useMemo(
    () =>
      docs
        .filter((q) => q.documentType !== "payment_request")
        .sort((a, b) => Number(quoteStatus(b) === "approved") - Number(quoteStatus(a) === "approved") || b.date - a.date),
    [docs]
  );
  const [jobId, setJobId] = useState<string | null>(null);
  const job = jobs.find((q) => q.id === jobId) ?? jobs[0];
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
          <span className="inline-flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-700 text-white text-lg sm:text-xl font-bold shrink-0" aria-hidden>
            {customerInitials(customer.name)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-slate-500">כרטיס לקוח</div>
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

        {/* Contact + primary action */}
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
          <span className="flex-1" />
          <button type="button" className="btn btn-primary w-full sm:w-auto justify-center py-2.5" onClick={props.onNewQuote}>
            <FilePlus2 className="w-4 h-4" aria-hidden />
            הצעת מחיר חדשה
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Stat label="מסמכים" value={String(docs.length)} />
          <Stat label="אושרו" value={String(approved.length)} />
          <Stat label="סכום מאושר" value={approvedSum ? money.format(approvedSum) : "—"} />
        </div>
      </section>

      {/* Jobs and their orders */}
      <section className="card p-4 sm:p-5 grid gap-3">
        <div>
          <h2 className="text-lg font-bold">עבודות והזמנות</h2>
          <p className="text-sm text-slate-500">בוחרים הצעה, ומכאן פותחים את המסמך, הייצור והעלויות וכל ההזמנות לספקים.</p>
        </div>
        {jobs.length === 0 ? (
          <EmptyJobs onNewQuote={props.onNewQuote} />
        ) : (
          <>
            {jobs.length > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1 snap-x" role="tablist" aria-label="בחירת עבודה">
                {jobs.map((q) => {
                  const active = q.id === job?.id;
                  const st = quoteStatus(q);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setJobId(q.id)}
                      className={`snap-start shrink-0 rounded-xl border px-3 py-2 text-start text-sm transition-colors ${
                        active ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500" : "border-slate-200 bg-white hover:border-sky-300"
                      }`}
                    >
                      <div className="font-semibold tabular-nums">
                        {documentTypeLabel(q.documentType)} {quoteDisplayNumber(q)}
                        {st === "approved" && <span className="ms-1.5 text-emerald-600">✓</span>}
                      </div>
                      <div className="text-xs text-slate-500">
                        {dateFmt.format(new Date(q.date))} · {money.format(q.totals?.grand ?? 0)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            {job && <JobPanel key={job.id} {...props} job={job} />}
          </>
        )}
      </section>

      {/* Every document */}
      <section className="card p-4 sm:p-5 grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">מסמכים</h2>
          <span className="text-sm text-slate-500">{docs.length ? `${docs.length} מסמכים` : ""}</span>
        </div>
        {docs.length === 0 ? (
          <div className="text-sm text-slate-500 text-center py-4">אין עדיין מסמכים ללקוח זה.</div>
        ) : (
          <ul className="grid gap-2">
            {docs.map((q) => (
              <li key={q.id} className="rounded-xl border border-slate-200 bg-white p-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <button type="button" className="min-w-0 flex-1 text-start" onClick={() => props.onOpenQuote(q.id)}>
                  <div className="font-semibold">
                    {documentTypeLabel(q.documentType)} <span className="tabular-nums">{quoteDisplayNumber(q)}</span>
                    {q.id === state.current.quoteId && <span className="ms-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">פתוח כעת</span>}
                  </div>
                  <div className="text-xs text-slate-500">
                    {dateFmt.format(new Date(q.date))} · {(q.items?.length ?? 0) + (q.freeFormAdditions?.length ?? 0)} פריטים · <span className="tabular-nums">{money.format(q.totals?.grand ?? 0)}</span>
                  </div>
                </button>
                <QuoteStatusSelect quote={q} onChange={(s) => props.onSetStatus(q.id, s)} />
                <div className="flex items-center gap-1">
                  <button type="button" className="btn btn-primary px-3" onClick={() => props.onOpenQuote(q.id)}>
                    <FileText className="w-4 h-4" aria-hidden />
                    פתח
                  </button>
                  <button type="button" className="btn btn-ghost px-2" onClick={() => props.onDuplicateQuote(q.id)} aria-label="שכפול" title="שכפול לאותו לקוח">
                    <Copy className="w-4 h-4" aria-hidden />
                  </button>
                  <button type="button" className="btn btn-ghost px-2 text-rose-600 hover:bg-rose-50" onClick={() => props.onDeleteQuote(q.id)} aria-label="מחיקה" title="מחיקה">
                    <Trash2 className="w-4 h-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function JobPanel({ state, job, onOpenQuote, onSetStatus, onOpenProduction, onOpenOrders }: CustomerHubProps & { job: Quote }) {
  const settings = state.production.settings;
  const project = state.production.projects[job.id] ?? newProject(job.id, settings);
  const costing = useMemo(
    () => computeProject(quoteLike(job), project, settings, effectiveCatalog(settings), state.profiles, state.shutterMotors),
    [job, project, settings, state.profiles, state.shutterMotors]
  );
  const glassOrders = state.production.glassOrders.filter((o) => o.quoteId === job.id);
  const glassUnits = costing.glassRows.reduce((s, r) => s + r.qty, 0);
  const profiles = profileOrderRows(costing, project);
  const motors = motorOrderRows(job.items, state.shutterMotors, project.motorEdits).reduce((s, r) => s + r.qty, 0);
  const pf = preframeOrderSummary(project.preframes);
  const cutBars = costing.groups.reduce((s, g) => s + g.plan.bars.length, 0);
  /** EKLIEN-only job: products come ready-made — no glass, profile, hardware or cutting orders. */
  const eklienOnly = isEklienJob(job, state.quotes, state.profiles, state.manufacturers);

  const tiles: { key: string; label: string; icon: typeof Layers; detail: string; extra?: string; onClick: () => void; tone?: string }[] = [
    { key: "production", label: "ייצור ועלויות", icon: Factory, detail: "תבניות, עלויות ורווחיות", onClick: () => onOpenProduction(job.id), tone: "violet" },
    {
      key: "glass",
      label: "זכוכית",
      icon: Layers,
      detail: `${glassUnits} יחידות`,
      extra: glassOrders.length ? glassOrders.map((o) => `${orderNumberText(o)} · ${GLASS_ORDER_STATUS_LABELS[o.status]}`).join(" | ") : "אין הזמנה עדיין",
      onClick: () => onOpenOrders("glass", job.id),
    },
    { key: "profiles", label: "פרופילים", icon: Package, detail: `${profiles.length} מק״טים · ${profiles.reduce((s, r) => s + r.bars, 0)} מוטות`, onClick: () => onOpenOrders("profiles", job.id) },
    { key: "hardware", label: "פרזול ואביזרים", icon: Hammer, detail: `${costing.hardware.length} פריטים`, onClick: () => onOpenOrders("hardware", job.id) },
    { key: "motors", label: "מנועים", icon: Zap, detail: motors ? `${motors} מנועים` : "אין מנועים", onClick: () => onOpenOrders("motors", job.id) },
    { key: "preframes", label: "פריקסטים ומשקופי עיוור", icon: SquareDashed, detail: pf.pieces ? pf.text : "הזנת מידות", onClick: () => onOpenOrders("preframes", job.id) },
    { key: "cutting", label: "חיתוך", icon: Scissors, detail: cutBars ? `${cutBars} מוטות` : "אין חלקים", onClick: () => onOpenOrders("cutting", job.id) },
  ].filter((t) => !eklienOnly || !(EKLIEN_HIDDEN_ORDER_PAGES as readonly string[]).includes(t.key));

  return (
    <div className="grid gap-3">
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">
            {documentTypeLabel(job.documentType)} <span className="tabular-nums">{quoteDisplayNumber(job)}</span>
            {job.title?.trim() && job.title.trim() !== documentTypeLabel(job.documentType) && <span className="text-slate-500 font-normal"> · {job.title.trim()}</span>}
          </div>
          <div className="text-xs text-slate-500">
            {dateFmt.format(new Date(job.date))} · {job.items.length} פריטים · <span className="tabular-nums">{money.format(job.totals?.grand ?? 0)}</span>
          </div>
        </div>
        <QuoteStatusSelect quote={job} onChange={(s) => onSetStatus(job.id, s)} />
        <button type="button" className="btn btn-primary" onClick={() => onOpenQuote(job.id)}>
          <FileText className="w-4 h-4" aria-hidden />
          פתיחת המסמך
        </button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {tiles.map(({ key, label, icon: Icon, detail, extra, onClick, tone }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="group flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-start hover:border-sky-400 hover:shadow-sm active:scale-[0.99] transition min-h-[6.5rem]"
          >
            <span className="flex items-center justify-between">
              <span className={`inline-flex items-center justify-center w-9 h-9 rounded-lg ${tone === "violet" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700"}`}>
                <Icon className="w-5 h-5" aria-hidden />
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-300 group-hover:text-sky-600" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold leading-tight">{label}</span>
              <span className="block text-xs text-slate-500 tabular-nums mt-0.5">{detail}</span>
              {extra && <span className="block text-[11px] text-slate-400 truncate">{extra}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function EmptyJobs({ onNewQuote }: { onNewQuote: () => void }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center grid gap-3 justify-items-center">
      <div className="text-slate-600">ללקוח זה עדיין אין הצעת מחיר שמורה. ההזמנות (זכוכית, פרופילים, פריקסטים…) נבנות מתוך הצעה.</div>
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
