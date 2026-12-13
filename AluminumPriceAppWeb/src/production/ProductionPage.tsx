// פרויקט — ייצור ועלויות: per-quotation costing, profitability, glass order, hardware order and
// profile cutting optimisation. Internal only; nothing here reaches customer documents.
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  ChevronDown,
  ChevronLeft,
  FileDown,
  Hammer,
  Layers,
  PanelsTopLeft,
  Plus,
  Scissors,
  Send,
  Zap,
  Package,
  Users,
  Settings2,
  Trash2,
  SquareDashed,
  ReceiptText,
} from "lucide-react";
import type { AppState, Quote } from "../types";
import { customerName, quoteDisplayNumber, quoteStatus, statusLabel, STATUS_STYLES, type QuoteStatus } from "../quote/status";
import QuoteStatusSelect from "../pages/QuoteStatusSelect";
import { effectiveCatalog, newProject } from "./catalog";
import { computeProject, OPENING_KIND_LABELS, quoteLike, type ProjectCosting } from "./compute";
import { COST_CATEGORY_LABELS, CONFIDENCE_LABELS, type CostCategory } from "./estimates";
import { templateKind } from "./matching";
import type { ProductionState, ProjectRecord, TemplateDef } from "./types";
import { GLASS_ORDER_STATUS_LABELS, orderNumberText } from "./glassOrders";
import { Kpi, NumberField, Section, TextField } from "./ui";
import { ils, num1, num2 } from "./format";
import { jobFolderName, productionFilename, saveProductionPdf } from "./exports";
import type { ProjectDocContext } from "./pdf/productionPdfs";
import { profileOrderRows } from "./profileOrder";
import { motorOrderRows } from "./motorOrder";
import { preframeOrderSummary } from "./preframeOrder";
import { CustomerTable } from "./CustomerPicker";
import { useCustomerJobs, type CustomerJobs } from "./customerJobs";
import { EKLIEN_HIDDEN_ORDER_PAGES, isEklienJob } from "../quote/manufacturers";

// Production keeps the costing playground (items, costs). Ordering from suppliers (glass, profiles, hardware,
// motors) and the cutting list live on their own pages; this page links to them for the job.
type Tab = "items" | "costs";
const TABS: { key: Tab; label: string; icon: typeof Calculator }[] = [
  { key: "items", label: "פריטים ותבניות", icon: PanelsTopLeft },
  { key: "costs", label: "עלויות ורווחיות", icon: Calculator },
];

/** Pages that open a job: the supplier orders and the cutting list. */
export type OrderKind = "glass" | "profiles" | "hardware" | "motors" | "preframes" | "cutting";


export type ProductionPageProps = {
  state: AppState;
  quoteId?: string;
  initialTab?: Tab;
  unsavedForQuote: boolean;
  onSelectQuote: (id: string) => void;
  onUpdateProduction: (fn: (p: ProductionState) => ProductionState) => void;
  onOpenQuote: (id: string) => void;
  onSetStatus: (id: string, status: QuoteStatus) => void;
  onGoToCatalog: () => void;
  /** Opens the job on one of the order pages (glass, profiles, hardware). */
  onOpenOrders?: (kind: OrderKind, quoteId: string) => void;
  showToast: (message: string, variant?: "success" | "error" | "info") => void;
  /** Customer chosen on their card: their quotations are listed. */
  initialCustomerId?: string;
};

export default function ProductionPage(props: ProductionPageProps) {
  const { state, quoteId, onSelectQuote } = props;
  const quote = state.quotes.find((q) => q.id === quoteId);
  const offers = useMemo(
    () =>
      [...state.quotes]
        // Only this customer's quotations: the customer was chosen first.
        .filter((q) => q.id === quoteId || (q.documentType !== "payment_request" && q.customerId === quote?.customerId))
        .sort((a, b) => {
          const rank = (q: Quote) => (quoteStatus(q) === "approved" ? 0 : quoteStatus(q) === "sent" ? 1 : 2);
          return rank(a) - rank(b) || b.date - a.date;
        }),
    [state.quotes, quoteId, quote?.customerId]
  );
  const customers = useCustomerJobs(state);
  // The customer whose quotations are listed; kept when a job is opened so "back" returns to their list.
  const [customerId, setCustomerId] = useState<string | null>(props.initialCustomerId ?? null);
  const selected = customers.find((c) => c.id === customerId);

  if (quote)
    return (
      <ProjectView
        {...props}
        quote={quote}
        offers={offers}
        onBack={() => {
          setCustomerId(quote.customerId);
          onSelectQuote("");
        }}
      />
    );
  if (selected) return <CustomerQuotes customer={selected} onBack={() => setCustomerId(null)} onSelectQuote={onSelectQuote} />;
  return (
    <section className="card p-4 sm:p-5 grid gap-4 min-w-0">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-[16rem]">
          <h2 className="text-xl font-semibold">ייצור ועלויות</h2>
          <p className="text-sm text-slate-500">בוחרים לקוח מהרשימה, ואז את ההצעה שלו — ונפתח הייצור והעלויות שלה: פריטים ותבניות, עלויות ורווחיות, וקישורים להזמנות ולחיתוך.</p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={props.onGoToCatalog}
          title="עלויות עבודה, תריסים ורשתות, תבניות ייצור ובדיקת התאמה — ומשם גם מחירוני הזמנות"
        >
          <ReceiptText className="w-4 h-4" aria-hidden />
          מחירון ייצור
        </button>
      </div>
      {customers.length === 0 ? (
        <div className="text-slate-500 text-sm py-6 text-center">אין לקוחות. שמרו הצעה (עם שם לקוח) ואז חזרו לכאן.</div>
      ) : (
        <CustomerTable customers={customers} onSelect={(id) => setCustomerId(id)} actionLabel="פתיחה" />
      )}
    </section>
  );
}

const shortDate = new Intl.DateTimeFormat("he-IL", { day: "2-digit", month: "2-digit", year: "2-digit" });

/** One customer's saved quotations; a click opens that quotation's production and costing. */
function CustomerQuotes({ customer, onBack, onSelectQuote }: { customer: CustomerJobs; onBack: () => void; onSelectQuote: (id: string) => void }) {
  const quotes = [...customer.quotes].sort((a, b) => b.date - a.date);
  return (
    <div className="grid gap-4 w-full min-w-0">
      <div className="quote-toolbar px-3 sm:px-4 py-2.5 bg-white/95 border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="btn btn-ghost px-2" onClick={onBack} aria-label="חזרה לרשימת הלקוחות" title="חזרה לרשימת הלקוחות">
          <ArrowRight className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">ייצור ועלויות · לקוח</div>
          <div className="text-lg font-semibold break-words">{customer.name}</div>
        </div>
        {customer.phone && (
          <span className="text-sm text-slate-500 tabular-nums" dir="ltr">
            {customer.phone}
          </span>
        )}
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          <Users className="w-4 h-4" aria-hidden />
          כל הלקוחות
        </button>
      </div>
      <section className="card p-4 sm:p-5 grid gap-3 min-w-0">
        <h3 className="font-semibold">ההצעות של {customer.name}</h3>
        {quotes.length === 0 ? (
          <div className="text-sm text-slate-500 py-4 text-center">ללקוח זה אין הצעות שמורות.</div>
        ) : (
          <ul className="grid gap-1.5">
            {quotes.map((q) => {
              const st = quoteStatus(q);
              return (
                <li key={q.id}>
                  <button
                    type="button"
                    onClick={() => onSelectQuote(q.id)}
                    className="w-full rounded-lg border border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/50 px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-start"
                  >
                    <span className="font-semibold tabular-nums">{quoteDisplayNumber(q)}</span>
                    <span className={`text-xs border rounded-full px-2 whitespace-nowrap ${STATUS_STYLES[st]}`}>{statusLabel(st, q.documentType)}</span>
                    <span className="text-xs text-slate-500 whitespace-nowrap">{q.items.length} פריטים</span>
                    <span className="text-xs text-slate-400 tabular-nums">{shortDate.format(q.date)}</span>
                    <span className="flex-1" />
                    <span className="tabular-nums" dir="ltr">
                      {ils.format(q.totals?.grand ?? 0)}
                    </span>
                    <span className="text-sm text-sky-700 inline-flex items-center gap-1">
                      ייצור ועלויות
                      <ChevronLeft className="w-4 h-4" aria-hidden />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function ProjectView({
  state,
  quote,
  offers,
  initialTab,
  unsavedForQuote,
  onSelectQuote,
  onUpdateProduction,
  onOpenQuote,
  onSetStatus,
  onGoToCatalog,
  onOpenOrders,
  showToast,
  onBack,
}: ProductionPageProps & { quote: Quote; offers: Quote[]; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>(initialTab ?? "items");
  const settings = state.production.settings;
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const project: ProjectRecord = state.production.projects[quote.id] ?? newProject(quote.id, settings);
  const costing = useMemo(() => computeProject(quoteLike(quote), project, settings, catalog, state.profiles, state.shutterMotors), [quote, project, settings, catalog, state.profiles, state.shutterMotors]);
  const customer = customerName(state.customers, quote.customerId);
  const quoteLabel = `הצעה מס׳ ${quoteDisplayNumber(quote)}`;

  const updateProject = (fn: (p: ProjectRecord) => ProjectRecord) =>
    onUpdateProduction((prod) => {
      const existing = prod.projects[quote.id] ?? newProject(quote.id, prod.settings);
      return { ...prod, projects: { ...prod.projects, [quote.id]: { ...fn(existing), updatedAt: Date.now() } } };
    });

  const docCtx = (supplierName?: string): ProjectDocContext => ({ customerName: customer, quoteLabel, dateMs: Date.now(), supplierName });

  async function exportPdf(kind: "cost_report") {
    try {
      const m = await import("./pdf/productionPdfs");
      const bytes = await m.buildCostReportPdf(costing, docCtx());
      const res = await saveProductionPdf(bytes, kind, productionFilename(kind, customer, quoteDisplayNumber(quote), "pdf"), state.pdfSaveFolder, jobFolderName(quoteDisplayNumber(quote), customer));
      if (res.success) showToast(`נשמר: ${res.savedPath}`, "success");
      else showToast(`שגיאה בשמירה: ${res.error}`, "error");
    } catch (e) {
      console.error(e);
      showToast(`שגיאה ביצירת המסמך: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  }

  const status = quoteStatus(quote);
  const errors = costing.lines.reduce((s, l) => s + l.issues.filter((i) => i.level === "error").length, 0);

  return (
    <div className="grid gap-4 w-full min-w-0">
      {/* Header */}
      <div className="quote-toolbar lg:sticky lg:top-0 z-30 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="btn btn-ghost px-2" onClick={onBack} aria-label="חזרה להצעות הלקוח" title="חזרה להצעות הלקוח">
          <ArrowRight className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
          <div className="text-xs text-slate-500">פרויקט · ייצור ועלויות (פנימי)</div>
          <div className="flex items-center gap-2 min-w-0">
            <select
              aria-label="בחירת הצעה"
              className="text-lg font-semibold bg-transparent border-0 p-0 max-w-full truncate cursor-pointer focus:ring-0"
              value={quote.id}
              onChange={(e) => onSelectQuote(e.target.value)}
            >
              {offers.map((q) => (
                <option key={q.id} value={q.id}>
                  {quoteDisplayNumber(q)} · {customerName(state.customers, q.customerId)}
                  {quoteStatus(q) === "approved" ? " ✓" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
        <QuoteStatusSelect quote={quote} onChange={(s) => onSetStatus(quote.id, s)} />
        <button type="button" className="btn btn-secondary" onClick={() => onOpenQuote(quote.id)}>
          פתיחת ההצעה
        </button>
        <button type="button" className="btn btn-ghost" onClick={onGoToCatalog} title="מחירון ייצור: עלויות עבודה, חיתוך ותבניות (מחירי זכוכית, פרופילים ופרזול — בדפי ההזמנות)">
          <Settings2 className="w-4 h-4" aria-hidden />
          מחירון ייצור
        </button>
      </div>

      {unsavedForQuote && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          בהצעה הפתוחה יש שינויים שלא נשמרו — החישוב כאן מבוסס על הגרסה השמורה. שמרו את ההצעה כדי לעדכן.
        </div>
      )}
      {status !== "approved" && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 flex flex-wrap items-center gap-2">
          <span>ההצעה עדיין לא סומנה כמאושרת. אפשר לחשב עלויות כבר עכשיו; הזמנות לספקים וחיתוך מומלץ להפיק אחרי אישור הלקוח.</span>
          <button type="button" className="btn btn-secondary py-1" onClick={() => onSetStatus(quote.id, "approved")}>
            סימון כאושרה
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="הכנסה (לפני מע״מ)" value={ils.format(costing.revenue)} />
        <Kpi
          label="סה״כ עלויות"
          value={ils.format(costing.costs.total)}
          note={costing.costs.estimatedTotal > 0 ? `מתוכם הערכה: ${ils.format(costing.costs.estimatedTotal)}` : undefined}
        />
        <Kpi label="רווח צפוי" value={ils.format(costing.profit)} tone={costing.profit < 0 ? "bad" : "good"} />
        <Kpi label="שיעור רווח" value={costing.margin == null ? "—" : `${num1.format(costing.margin * 100)}%`} tone={costing.margin != null && costing.margin < 0.15 ? "warn" : "good"} />
      </div>

      {costing.estimates.length > 0 && <EstimatesPanel costing={costing} onGoToCatalog={onGoToCatalog} />}
      {(costing.missing.length > 0 || errors > 0) && <MissingPanel costing={costing} errors={errors} onGoToCatalog={onGoToCatalog} />}

      {onOpenOrders && <OrdersStrip state={state} quote={quote} costing={costing} project={project} onOpen={(kind) => onOpenOrders(kind, quote.id)} />}

      <nav className="flex gap-1 border-b border-slate-200 overflow-x-auto" aria-label="חלקי הפרויקט">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-current={tab === key ? "page" : undefined}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${
              tab === key ? "border-sky-600 text-sky-700" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Icon className="w-4 h-4" aria-hidden />
            {label}
          </button>
        ))}
      </nav>

      {tab === "items" && <ItemsTab costing={costing} project={project} catalog={catalog.templates} settings={settings} updateProject={updateProject} />}
      {tab === "costs" && <CostsTab costing={costing} project={project} updateProject={updateProject} onExport={() => exportPdf("cost_report")} />}
    </div>
  );
}


/** Every estimated value, so the total is never missing a cost and it is clear what is uncertain. */
function EstimatesPanel({ costing, onGoToCatalog }: { costing: ProjectCosting; onGoToCatalog: () => void }) {
  const [open, setOpen] = useState(false);
  const c = costing.costs;
  const share = c.total > 0 ? c.estimatedTotal / c.total : 0;
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm text-amber-950">
      <button type="button" className="w-full flex items-center gap-2 text-start" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
        <span className="flex-1">
          <b>~{ils.format(c.estimatedTotal)}</b> מתוך העלויות ({num1.format(share * 100)}%) הם <b>הערכה</b> — חסרו מחירים או מידות, ובמקום ₪0 נלקח מחיר משוער.{" "}
          <span className="text-xs">
            {(Object.entries(c.estimatedBy) as [CostCategory, number][])
              .filter(([, v]) => v > 0)
              .map(([k, v]) => `${COST_CATEGORY_LABELS[k]} ~${ils.format(v)}`)
              .join(" · ")}
          </span>
        </span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="mt-2 grid gap-2">
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[640px]">
              <thead>
                <tr className="text-amber-800 border-b border-amber-200">
                  <th className="text-start py-1 px-1">פריט</th>
                  <th className="text-start py-1 px-1">תחום</th>
                  <th className="text-start py-1 px-1">מה לא ודאי</th>
                  <th className="text-start py-1 px-1">על מה מבוססת ההערכה</th>
                  <th className="text-start py-1 px-1">ודאות</th>
                  <th className="text-end py-1 px-1">סכום משוער</th>
                </tr>
              </thead>
              <tbody>
                {costing.estimates.map((e, i) => (
                  <tr key={i} className="border-b border-amber-100 align-top">
                    <td className="py-1 px-1 whitespace-nowrap">{e.reference ?? "כל הפרויקט"}</td>
                    <td className="py-1 px-1 whitespace-nowrap">{COST_CATEGORY_LABELS[e.category]}</td>
                    <td className="py-1 px-1">{e.what}</td>
                    <td className="py-1 px-1 text-amber-900/80">{e.basis}</td>
                    <td className={`py-1 px-1 whitespace-nowrap ${e.confidence === "low" ? "text-rose-700" : "text-amber-800"}`}>{CONFIDENCE_LABELS[e.confidence]}</td>
                    <td className="py-1 px-1 text-end tabular-nums whitespace-nowrap" dir="ltr">~{ils.format(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-xs">
            להחלפת הערכה במחיר אמיתי — הזינו את המחיר במחירון הייצור; החישוב מתעדכן מיד והשורה יורדת מהרשימה.
            <button type="button" className="btn btn-secondary py-1 ms-2" onClick={onGoToCatalog}>
              מחירון ייצור
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MissingPanel({ costing, errors, onGoToCatalog }: { costing: ProjectCosting; errors: number; onGoToCatalog: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <button type="button" className="w-full flex items-center gap-2 text-start" onClick={() => setOpen((o) => !o)}>
        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
        <span className="flex-1">
          להשלמה במחירון: {costing.missing.length > 0 && `${costing.missing.length} נתונים חסרים (בינתיים מחושבים לפי הערכה)`}
          {costing.missing.length > 0 && errors > 0 && " · "}
          {errors > 0 && `${errors} בעיות בפריטים`}
        </span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="mt-2 grid gap-1">
          <ul className="list-disc ps-5 grid gap-0.5">
            {costing.missing.slice(0, 40).map((m) => (
              <li key={m}>{m}</li>
            ))}
            {costing.missing.length > 40 && <li>ועוד {costing.missing.length - 40}…</li>}
          </ul>
          {errors > 0 && <div>בעיות בפריטים מופיעות בלשונית &quot;פריטים ותבניות&quot;.</div>}
          <div>
            <button type="button" className="btn btn-secondary py-1 mt-1" onClick={onGoToCatalog}>
              השלמת מחירים במחירון הייצור
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Items

function TemplateSelect({ value, series, templates, onChange }: { value: string; series?: string; templates: TemplateDef[]; onChange: (id: string) => void }) {
  const bySeries = useMemo(() => {
    const m = new Map<string, TemplateDef[]>();
    for (const t of templates) m.set(t.series, [...(m.get(t.series) ?? []), t]);
    return [...m.entries()].sort(([a], [b]) => (a === series ? -1 : b === series ? 1 : a.localeCompare(b, "he", { numeric: true })));
  }, [templates, series]);
  return (
    <select className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm w-full" value={value} onChange={(e) => onChange(e.target.value)} aria-label="תבנית ייצור">
      <option value="">— ללא תבנית (תמחור ידני) —</option>
      {bySeries.map(([s, list]) => (
        <optgroup key={s} label={`סדרה ${s}`}>
          {list.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.custom ? " (מותאם)" : ""}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function ItemsTab({
  costing,
  project,
  catalog,
  settings,
  updateProject,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  catalog: TemplateDef[];
  settings: AppState["production"]["settings"];
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const setLine = (lineId: string, patch: Partial<ProjectRecord["lines"][string]>) =>
    updateProject((p) => ({ ...p, lines: { ...p.lines, [lineId]: { ...p.lines[lineId], ...patch } } }));

  if (!costing.lines.length) return <Section title="פריטים">אין פריטים בהצעה.</Section>;
  return (
    <Section
      title="פריטי ההצעה ותבניות ייצור"
      subtitle="לכל פריט נבחרת תבנית קליל (חיתוך פרופילים ונוסחאות זכוכית). התבנית מוצעת אוטומטית לפי הסדרה וסוג הפתיחה — יש לאשר או לשנות."
    >
      <div className="grid gap-2">
        {costing.lines.map((l) => {
          const pl = project.lines[l.lineId] ?? {};
          const errors = l.issues.filter((i) => i.level === "error");
          const isOpen = open === l.lineId;
          return (
            <div key={l.lineId} className={`rounded-lg border ${errors.length ? "border-rose-200" : "border-slate-200"} bg-white`}>
              <div className="grid gap-2 p-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_auto] items-start">
                <div className="min-w-0">
                  <div className="font-semibold">
                    {l.reference}
                    {l.location && <span className="text-slate-500 font-normal"> · {l.location}</span>}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{l.description || "—"}</div>
                  <div className="text-xs text-slate-600 tabular-nums mt-0.5">
                    <span dir="ltr">{l.widthMm}×{l.heightMm}</span> מ״מ · כמות {l.units}
                    {l.series && ` · סדרה ${l.series}`}
                  </div>
                </div>
                <div className="grid gap-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <TemplateSelect
                      value={l.template?.id ?? ""}
                      series={l.series}
                      templates={catalog}
                      onChange={(id) => setLine(l.lineId, { templateId: id })}
                    />
                    {l.templateSuggested && (
                      <button type="button" className="btn btn-secondary py-1 whitespace-nowrap" title="אישור התבנית שהוצעה" onClick={() => setLine(l.lineId, { templateId: l.template!.id })}>
                        אישור
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                    <span className="text-slate-500">{l.kind ? OPENING_KIND_LABELS[l.kind] : "סוג פתיחה לא ידוע"}</span>
                    <label className="flex items-center gap-1">
                      כנפיים
                      <NumberField className="w-12" value={pl.sashCount ?? l.sashCount} onCommit={(v) => setLine(l.lineId, { sashCount: v ?? undefined })} ariaLabel="מספר כנפיים" />
                    </label>
                    <label className="flex items-center gap-1">
                      זכוכית
                      <select
                        className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-sm"
                        value={l.glassType?.id ?? ""}
                        onChange={(e) => setLine(l.lineId, { glassTypeId: e.target.value })}
                      >
                        {settings.glassTypes.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={l.shutter} onChange={(e) => setLine(l.lineId, { shutter: e.target.checked })} />
                      תריס
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={l.screen} onChange={(e) => setLine(l.lineId, { screen: e.target.checked })} />
                      רשת
                    </label>
                  </div>
                  {l.requiredVars.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-slate-500">מידות משנה (מ״מ):</span>
                      {l.requiredVars.map((v) => (
                        <label key={v} className="flex items-center gap-1">
                          <span dir="ltr">{v}</span>
                          <NumberField
                            className="w-20"
                            value={l.vars[v as keyof typeof l.vars] ?? null}
                            onCommit={(n) => {
                              const vars = { ...(pl.vars ?? {}) };
                              if (n == null) delete vars[v];
                              else vars[v] = n;
                              setLine(l.lineId, { vars });
                            }}
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex md:flex-col items-end gap-1 text-sm">
                  <div className="tabular-nums font-semibold" dir="ltr">{ils.format(l.totalCost)}</div>
                  <div className="text-xs text-slate-500">עלות</div>
                  <button type="button" className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setOpen(isOpen ? null : l.lineId)} aria-expanded={isOpen}>
                    {isOpen ? "הסתר פירוט" : "פירוט חיתוך"}
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                </div>
              </div>
              {l.issues.length > 0 && (
                <ul className="px-3 pb-2 grid gap-0.5 text-xs">
                  {l.issues.slice(0, isOpen ? 50 : 3).map((i, k) => (
                    <li key={k} className={i.level === "error" ? "text-rose-700" : i.level === "info" ? "text-slate-500" : "text-amber-700"}>
                      {i.level === "error" ? "✖" : i.level === "info" ? "ℹ" : "⚠"} {i.text}
                    </li>
                  ))}
                  {!isOpen && l.issues.length > 3 && <li className="text-slate-500">ועוד {l.issues.length - 3}…</li>}
                </ul>
              )}
              {isOpen && (
                <div className="border-t border-slate-100 p-3 overflow-x-auto">
                  {l.pieces.length === 0 ? (
                    <div className="text-sm text-slate-500">אין חלקי פרופיל לחישוב.</div>
                  ) : (
                    <table className="w-full text-sm min-w-[520px]">
                      <thead>
                        <tr className="text-xs text-slate-500 border-b">
                          <th className="text-start py-1 px-1.5">מק״ט</th>
                          <th className="text-start py-1 px-1.5">תיאור</th>
                          <th className="text-end py-1 px-1.5">אורך (מ״מ)</th>
                          <th className="text-end py-1 px-1.5">כמות</th>
                          <th className="text-end py-1 px-1.5">ק״ג נטו</th>
                          <th className="text-end py-1 px-1.5" title="חלק הפריט במוטות השלמים שנקנים למק״ט (כולל פחת)">חלק ממוטות</th>
                          <th className="text-end py-1 px-1.5">ק״ג לרכישה</th>
                          <th className="text-end py-1 px-1.5">עלות</th>
                        </tr>
                      </thead>
                      <tbody>
                        {l.pieces.map((p, k) => (
                          <tr key={k} className="border-b border-slate-50">
                            <td className="py-1 px-1.5 tabular-nums">{p.makat}</td>
                            <td className="py-1 px-1.5">{p.partLabel}</td>
                            <td className="py-1 px-1.5 text-end tabular-nums">{num1.format(p.lengthMm)}</td>
                            <td className="py-1 px-1.5 text-end tabular-nums">{p.count}</td>
                            <td className="py-1 px-1.5 text-end tabular-nums">{num2.format((p.lengthMm / 1000) * (p.weightGm / 1000) * p.count)}</td>
                            <td className="py-1 px-1.5 text-end tabular-nums">{p.barShare != null ? num2.format(p.barShare) : "—"}</td>
                            <td className="py-1 px-1.5 text-end tabular-nums">{p.boughtKg != null ? num2.format(p.boughtKg) : "—"}</td>
                            <td className="py-1 px-1.5 text-end tabular-nums" dir="ltr">{p.boughtCost != null ? ils.format(p.boughtCost) : "—"}</td>
                          </tr>
                        ))}
                        <tr className="font-semibold">
                          <td colSpan={4} className="py-1 px-1.5">
                            סה״כ לפריט — אלומיניום נקנה במוטות שלמים של {num1.format(settings.cutting.stockLengthMm / 1000)} מ׳; הפחת של כל מק״ט מתחלק בין הפריטים לפי האורך שנחתך
                          </td>
                          <td className="py-1 px-1.5 text-end tabular-nums">{num2.format(l.aluminumNetKg)}</td>
                          <td className="py-1 px-1.5 text-end tabular-nums">{num2.format(l.aluminumBars)}</td>
                          <td className="py-1 px-1.5 text-end tabular-nums">{num2.format(l.aluminumBoughtKg)}</td>
                          <td className="py-1 px-1.5 text-end tabular-nums" dir="ltr">{ils.format(l.aluminumCost)}</td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                  {l.template && (
                    <div className="text-xs text-slate-500 mt-2">
                      תבנית: {l.template.name} ({templateKind(l.template) && OPENING_KIND_LABELS[templateKind(l.template)]}) · {l.template.notes || ""}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- Costs

function CostsTab({
  costing,
  project,
  updateProject,
  onExport,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExport: () => void;
}) {
  const c = costing.costs;
  const rows: [string, number, number][] = [
    ["אלומיניום (כולל פחת חיתוך)", c.aluminum, c.estimatedBy.aluminum ?? 0],
    ["זכוכית", c.glass, c.estimatedBy.glass ?? 0],
    ["פרזול ואביזרים", c.hardware, c.estimatedBy.hardware ?? 0],
    ["תריסים", c.shutters, c.estimatedBy.shutters ?? 0],
    ["רשתות", c.screens, c.estimatedBy.screens ?? 0],
    ["ייצור והתקנה", c.labor, c.estimatedBy.labor ?? 0],
    ["הובלה והוצאות נוספות", c.extras, 0],
  ];
  const max = Math.max(1, ...rows.map(([, v]) => v));
  return (
    <div className="grid gap-4">
      <Section
        title="חישוב עלויות ורווחיות"
        subtitle="מחירי קנייה לפני מע״מ. ההכנסה היא סכום ההצעה אחרי הנחה ולפני מע״מ."
        actions={
          <button type="button" className="btn btn-primary" onClick={onExport}>
            <FileDown className="w-4 h-4" aria-hidden />
            דוח עלויות PDF
          </button>
        }
      >
        <div className="grid gap-1.5">
          {rows.map(([label, v, est]) => (
            <div key={label} className="grid grid-cols-[minmax(9rem,14rem)_1fr_7rem_3.5rem] items-center gap-2 text-sm">
              <span>
                {label}
                {est > 0 && (
                  <span className="block text-[11px] text-amber-700">{est >= v - 0.5 ? "הערכה" : `מתוכם הערכה ~${ils.format(est)}`}</span>
                )}
              </span>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                <div className="h-full bg-sky-500" style={{ width: `${(Math.max(0, v - est) / max) * 100}%` }} />
                <div className="h-full bg-amber-400" style={{ width: `${(est / max) * 100}%` }} title="הערכה" />
              </div>
              <span className={`tabular-nums text-end ${est > 0 ? "text-amber-800" : ""}`} dir="ltr">
                {est > 0 ? "~" : ""}
                {ils.format(v)}
              </span>
              <span className="tabular-nums text-end text-xs text-slate-500">{c.total ? `${num1.format((v / c.total) * 100)}%` : "—"}</span>
            </div>
          ))}
          <div className="grid grid-cols-[minmax(9rem,14rem)_1fr_7rem_3.5rem] items-center gap-2 text-sm font-semibold border-t pt-1.5 mt-1">
            <span>
              סה״כ עלויות
              {c.estimatedTotal > 0 && <span className="block text-[11px] font-normal text-amber-700">כולל הערכה ~{ils.format(c.estimatedTotal)}</span>}
            </span>
            <span />
            <span className="tabular-nums text-end" dir="ltr">{ils.format(c.total)}</span>
            <span />
          </div>
          <div className="grid grid-cols-[minmax(9rem,14rem)_1fr_7rem_3.5rem] items-center gap-2 text-sm">
            <span>הכנסה (לפני מע״מ)</span>
            <span />
            <span className="tabular-nums text-end" dir="ltr">{ils.format(costing.revenue)}</span>
            <span />
          </div>
          <div className={`grid grid-cols-[minmax(9rem,14rem)_1fr_7rem_3.5rem] items-center gap-2 text-sm font-semibold ${costing.profit < 0 ? "text-rose-700" : "text-emerald-700"}`}>
            <span>רווח צפוי</span>
            <span />
            <span className="tabular-nums text-end" dir="ltr">{ils.format(costing.profit)}</span>
            <span className="tabular-nums text-end text-xs">{costing.margin == null ? "—" : `${num1.format(costing.margin * 100)}%`}</span>
          </div>
        </div>
      </Section>

      <Section title="הובלה והוצאות נוספות" subtitle="הוצאות ברמת הפרויקט (הובלה, מנוף, חומרי עזר, קבלן משנה…)">
        <div className="grid gap-1.5">
          {project.extraCosts.map((x) => (
            <div key={x.id} className="flex items-center gap-2">
              <TextField
                className="flex-1"
                value={x.name}
                ariaLabel="שם ההוצאה"
                onCommit={(name) => updateProject((p) => ({ ...p, extraCosts: p.extraCosts.map((e) => (e.id === x.id ? { ...e, name } : e)) }))}
              />
              <NumberField
                className="w-28"
                value={x.amount}
                allowEmpty={false}
                ariaLabel="סכום"
                onCommit={(amount) => updateProject((p) => ({ ...p, extraCosts: p.extraCosts.map((e) => (e.id === x.id ? { ...e, amount: amount ?? 0 } : e)) }))}
              />
              <span className="text-sm text-slate-500">₪</span>
              <button
                type="button"
                className="btn btn-ghost px-2 text-rose-600"
                aria-label="מחיקה"
                onClick={() => updateProject((p) => ({ ...p, extraCosts: p.extraCosts.filter((e) => e.id !== x.id) }))}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => updateProject((p) => ({ ...p, extraCosts: [...p.extraCosts, { id: crypto.randomUUID(), name: "הוצאה נוספת", amount: 0 }] }))}
            >
              <Plus className="w-4 h-4" aria-hidden />
              הוספת הוצאה
            </button>
          </div>
        </div>
      </Section>

      <Section title="עלות ורווח לפי פריט" subtitle="עלות עבודה ניתנת לעריכה ידנית לכל פריט (ריק = לפי המחירון)">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="text-xs text-slate-500 border-b">
                <th className="text-start py-1.5 px-1.5">פריט</th>
                <th className="text-start py-1.5 px-1.5">תבנית</th>
                <th className="text-end py-1.5 px-1.5">כמות</th>
                <th className="text-end py-1.5 px-1.5">אלומיניום</th>
                <th className="text-end py-1.5 px-1.5">זכוכית</th>
                <th className="text-end py-1.5 px-1.5">פרזול</th>
                <th className="text-end py-1.5 px-1.5">תריס</th>
                <th className="text-end py-1.5 px-1.5">רשת</th>
                <th className="text-end py-1.5 px-1.5">ייצור+התקנה</th>
                <th className="text-end py-1.5 px-1.5">עלות</th>
                <th className="text-end py-1.5 px-1.5">הכנסה</th>
                <th className="text-end py-1.5 px-1.5">רווח</th>
              </tr>
            </thead>
            <tbody>
              {costing.lines.map((l) => {
                const profit = l.revenue - l.totalCost;
                return (
                  <tr key={l.lineId} className="border-b border-slate-100">
                    <td className="py-1.5 px-1.5">
                      <div className="font-medium">{l.reference}</div>
                      <div className="text-xs text-slate-500">{l.location}</div>
                    </td>
                    <td className="py-1.5 px-1.5 text-xs max-w-[14rem]">{l.template?.name ?? <span className="text-amber-700">ללא תבנית</span>}</td>
                    <td className="py-1.5 px-1.5 text-end tabular-nums">{l.units}</td>
                    <Money v={l.aluminumCost} est={l.estimated.aluminum} />
                    <Money v={l.glassCost} est={l.estimated.glass} />
                    <Money v={l.hardwareCost} est={l.estimated.hardware} />
                    <Money v={l.shutterCost} est={l.estimated.shutters} />
                    <Money v={l.screenCost} est={l.estimated.screens} />
                    <td className="py-1.5 px-1.5 text-end">
                      <NumberField
                        className="w-24"
                        value={project.lines[l.lineId]?.laborOverride ?? null}
                        placeholder={`${l.estimated.labor ? "~" : ""}${Math.round(l.laborCost)}`}
                        onCommit={(v) =>
                          updateProject((p) => ({ ...p, lines: { ...p.lines, [l.lineId]: { ...p.lines[l.lineId], laborOverride: v ?? undefined } } }))
                        }
                      />
                    </td>
                    <Money v={l.totalCost} bold est={Object.values(l.estimated).reduce((a, b) => a + (b ?? 0), 0)} />
                    <Money v={l.revenue} />
                    <td className={`py-1.5 px-1.5 text-end tabular-nums font-semibold ${profit < 0 ? "text-rose-700" : "text-emerald-700"}`} dir="ltr">
                      {ils.format(profit)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

/** A cost cell; "~" in amber when part of the amount is an estimate. */
function Money({ v, bold, est }: { v: number; bold?: boolean; est?: number }) {
  const estimated = (est ?? 0) > 0;
  return (
    <td
      className={`py-1.5 px-1.5 text-end tabular-nums ${bold ? "font-semibold" : ""} ${estimated ? "text-amber-800" : ""}`}
      dir="ltr"
      title={estimated ? `כולל הערכה ~${ils.format(est ?? 0)} — פירוט ברשימת ההערכות` : undefined}
    >
      {v ? `${estimated ? "~" : ""}${ils.format(v)}` : <span className="text-slate-300">—</span>}
    </td>
  );
}

// ---------------------------------------------------------------- Orders (links to the order pages)

/** What the job needs from each supplier, with a button to its order page. */
function OrdersStrip({
  state,
  quote,
  costing,
  project,
  onOpen,
}: {
  state: AppState;
  quote: Quote;
  costing: ProjectCosting;
  project: ProjectRecord;
  onOpen: (kind: OrderKind) => void;
}) {
  const glassUnits = costing.glassRows.reduce((s, r) => s + r.qty, 0);
  const glassArea = costing.glassRows.reduce((s, r) => s + r.areaM2, 0);
  const glassOrders = state.production.glassOrders.filter((o) => o.quoteId === quote.id);
  const profiles = profileOrderRows(costing, project);
  const bars = profiles.reduce((s, r) => s + r.bars, 0);
  const motors = motorOrderRows(quote.items, state.shutterMotors, project.motorEdits).reduce((s, r) => s + r.qty, 0);
  type Card = { kind: OrderKind; label: string; icon: typeof Layers; detail: string; extra?: string };
  const cards: Card[] = ([
    {
      kind: "glass",
      label: "הזמנת זכוכית",
      icon: Layers,
      detail: `${glassUnits} יחידות · ${num2.format(glassArea)} מ״ר`,
      extra: glassOrders.length ? glassOrders.map((o) => `${orderNumberText(o)} ${GLASS_ORDER_STATUS_LABELS[o.status]}`).join(" · ") : "עדיין אין הזמנה",
    },
    { kind: "profiles", label: "הזמנת פרופילים", icon: Package, detail: `${profiles.length} מק״טים · ${bars} מוטות` },
    { kind: "hardware", label: "הזמנת פרזול ואביזרים", icon: Hammer, detail: `${costing.hardware.length} פריטים` },
    { kind: "motors", label: "הזמנת מנועים", icon: Zap, detail: `${motors} מנועים` },
    { kind: "preframes", label: "הזמנת פריקסטים ומשקופי עיוור", icon: SquareDashed, detail: preframeOrderSummary(project.preframes).text || "אין עדיין" },
    { kind: "cutting", label: "חיתוך פרופילים", icon: Scissors, detail: `${costing.groups.reduce((s, g) => s + g.plan.bars.length, 0)} מוטות לחיתוך` },
  ] as Card[]).filter((c) => !isEklienJob(quote, state.quotes, state.profiles, state.manufacturers) || !(EKLIEN_HIDDEN_ORDER_PAGES as readonly string[]).includes(c.kind));
  return (
    <section className="card p-3 grid gap-2" aria-label="הזמנות לספקים">
      <div className="flex items-center gap-2 text-sm">
        <Send className="w-4 h-4 text-sky-700" aria-hidden />
        <span className="font-semibold">הזמנות וחיתוך לעבודה זו</span>
        <span className="text-xs text-slate-500">— מכינים ושולחים בדפי ההזמנות</span>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {cards.map(({ kind, label, icon: Icon, detail, extra }) => (
          <button key={kind} type="button" onClick={() => onOpen(kind)} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/50 px-3 py-2 text-start">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-sky-50 text-sky-700 shrink-0">
              <Icon className="w-5 h-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{label}</span>
              <span className="block text-xs text-slate-500 tabular-nums">{detail}</span>
              {extra && <span className="block text-[11px] text-slate-400 truncate">{extra}</span>}
            </span>
            <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
          </button>
        ))}
      </div>
    </section>
  );
}

