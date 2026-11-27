// פרויקט — ייצור ועלויות: per-quotation costing, profitability, glass order, hardware order and
// profile cutting optimisation. Internal only; nothing here reaches customer documents.
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronLeft,
  FileDown,
  FileSpreadsheet,
  Hammer,
  Layers,
  PanelsTopLeft,
  Plus,
  RotateCcw,
  Scissors,
  Settings2,
  Trash2,
} from "lucide-react";
import type { AppState, Quote } from "../types";
import { customerName, quoteDisplayNumber, quoteStatus, statusLabel, STATUS_STYLES, type QuoteStatus } from "../quote/status";
import QuoteStatusSelect from "../pages/QuoteStatusSelect";
import { effectiveCatalog, newProject } from "./catalog";
import { barPatterns, computeProject, OPENING_KIND_LABELS, quoteLike, type ProjectCosting } from "./compute";
import { templateKind } from "./matching";
import type { ProductionState, ProjectRecord, TemplateDef } from "./types";
import { NumberField, Section, TextField, VerifyBadge } from "./ui";
import { ils, ils2, num1, num2 } from "./format";
import { productionFilename, saveCsv, saveProductionPdf } from "./exports";
import type { ProjectDocContext } from "./pdf/productionPdfs";

type Tab = "items" | "costs" | "glass" | "hardware" | "cutting";
const TABS: { key: Tab; label: string; icon: typeof Calculator }[] = [
  { key: "items", label: "פריטים ותבניות", icon: PanelsTopLeft },
  { key: "costs", label: "עלויות ורווחיות", icon: Calculator },
  { key: "glass", label: "הזמנת זכוכית", icon: Layers },
  { key: "hardware", label: "פרזול ואביזרים", icon: Hammer },
  { key: "cutting", label: "חיתוך פרופילים", icon: Scissors },
];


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
  showToast: (message: string, variant?: "success" | "error" | "info") => void;
};

export default function ProductionPage(props: ProductionPageProps) {
  const { state, quoteId, onSelectQuote } = props;
  const quote = state.quotes.find((q) => q.id === quoteId);
  const offers = useMemo(
    () =>
      [...state.quotes]
        .filter((q) => q.documentType !== "payment_request" || q.id === quoteId)
        .sort((a, b) => {
          const rank = (q: Quote) => (quoteStatus(q) === "approved" ? 0 : quoteStatus(q) === "sent" ? 1 : 2);
          return rank(a) - rank(b) || b.date - a.date;
        }),
    [state.quotes, quoteId]
  );

  if (!quote) {
    const approved = offers.filter((q) => quoteStatus(q) === "approved");
    return (
      <section className="card p-5 grid gap-4">
        <div>
          <h2 className="text-xl font-semibold">ייצור ועלויות</h2>
          <p className="text-sm text-slate-500">
            בחרו הצעת מחיר שמורה כדי לחשב עלויות ורווחיות, להפיק הזמנת זכוכית והזמנת פרזול, ולקבל רשימת חיתוך ממוטבת לכל מק״ט.
          </p>
        </div>
        {offers.length === 0 ? (
          <div className="text-slate-500 text-sm py-6 text-center">אין הצעות שמורות. שמרו הצעה (עם שם לקוח) ואז חזרו לכאן.</div>
        ) : (
          <div className="grid gap-4">
            {approved.length > 0 && <QuoteList title="הצעות שאושרו — מוכנות לייצור" quotes={approved} state={state} onPick={onSelectQuote} />}
            <QuoteList title="כל ההצעות" quotes={offers.filter((q) => quoteStatus(q) !== "approved")} state={state} onPick={onSelectQuote} />
          </div>
        )}
      </section>
    );
  }
  return <ProjectView {...props} quote={quote} offers={offers} />;
}

function QuoteList({ title, quotes, state, onPick }: { title: string; quotes: Quote[]; state: AppState; onPick: (id: string) => void }) {
  if (!quotes.length) return null;
  return (
    <div>
      <div className="text-sm font-semibold text-slate-600 mb-1.5">{title}</div>
      <ul className="grid gap-1">
        {quotes.map((q) => {
          const s = quoteStatus(q);
          return (
            <li key={q.id}>
              <button type="button" onClick={() => onPick(q.id)} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-start">
                <span className="font-semibold tabular-nums">{quoteDisplayNumber(q)}</span>
                <span className="flex-1 min-w-0 truncate">{customerName(state.customers, q.customerId)}</span>
                <span className="text-xs text-slate-500">{q.items.length} פריטים</span>
                <span className={`text-xs border rounded-full px-2 ${STATUS_STYLES[s]}`}>{statusLabel(s, q.documentType)}</span>
                <span className="tabular-nums text-sm" dir="ltr">{ils.format(q.totals?.grand ?? 0)}</span>
                <ChevronLeft className="w-4 h-4 text-slate-400" />
              </button>
            </li>
          );
        })}
      </ul>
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
  showToast,
}: ProductionPageProps & { quote: Quote; offers: Quote[] }) {
  const [tab, setTab] = useState<Tab>(initialTab ?? "items");
  const settings = state.production.settings;
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const project: ProjectRecord = state.production.projects[quote.id] ?? newProject(quote.id, settings);
  const costing = useMemo(() => computeProject(quoteLike(quote), project, settings, catalog), [quote, project, settings, catalog]);
  const customer = customerName(state.customers, quote.customerId);
  const quoteLabel = `הצעה מס׳ ${quoteDisplayNumber(quote)}`;

  const updateProject = (fn: (p: ProjectRecord) => ProjectRecord) =>
    onUpdateProduction((prod) => {
      const existing = prod.projects[quote.id] ?? newProject(quote.id, prod.settings);
      return { ...prod, projects: { ...prod.projects, [quote.id]: { ...fn(existing), updatedAt: Date.now() } } };
    });

  const docCtx = (supplierName?: string): ProjectDocContext => ({ customerName: customer, quoteLabel, dateMs: Date.now(), supplierName });

  async function exportPdf(kind: "glass_order" | "hardware_order" | "cutting_list" | "cost_report", opts: { withPrices?: boolean } = {}) {
    try {
      const m = await import("./pdf/productionPdfs");
      const bytes =
        kind === "glass_order"
          ? await m.buildGlassOrderPdf(costing.glassRows, { ...docCtx(project.glassSupplier), notes: project.notes })
          : kind === "hardware_order"
          ? await m.buildHardwareOrderPdf(costing.hardware, docCtx(project.hardwareSupplier), { withPrices: !!opts.withPrices })
          : kind === "cutting_list"
          ? await m.buildCuttingPdf(costing, docCtx(), settings.cutting)
          : await m.buildCostReportPdf(costing, docCtx());
      const res = await saveProductionPdf(bytes, kind, productionFilename(kind, customer, quoteDisplayNumber(quote), "pdf"), state.pdfSaveFolder);
      if (res.success) showToast(`נשמר: ${res.savedPath}`, "success");
      else showToast(`שגיאה בשמירה: ${res.error}`, "error");
    } catch (e) {
      console.error(e);
      showToast(`שגיאה ביצירת המסמך: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  }

  async function exportCsv(kind: "glass_order" | "hardware_order", withPrices = false) {
    const m = await import("./pdf/productionPdfs");
    const csv = kind === "glass_order" ? m.glassOrderCsv(costing.glassRows) : m.hardwareOrderCsv(costing.hardware, withPrices);
    const ok = await saveCsv(csv, productionFilename(kind, customer, quoteDisplayNumber(quote), "csv"));
    if (ok) showToast("קובץ Excel (CSV) נשמר", "success");
  }

  const status = quoteStatus(quote);
  const errors = costing.lines.reduce((s, l) => s + l.issues.filter((i) => i.level === "error").length, 0);

  return (
    <div className="grid gap-4 w-full min-w-0">
      {/* Header */}
      <div className="quote-toolbar lg:sticky lg:top-0 z-30 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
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
        <button type="button" className="btn btn-ghost" onClick={onGoToCatalog} title="מחירון ייצור: מחירי קנייה, זכוכית, פרזול ותבניות">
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
        <Kpi label="סה״כ עלויות" value={ils.format(costing.costs.total)} />
        <Kpi label="רווח צפוי" value={ils.format(costing.profit)} tone={costing.profit < 0 ? "bad" : "good"} />
        <Kpi label="שיעור רווח" value={costing.margin == null ? "—" : `${num1.format(costing.margin * 100)}%`} tone={costing.margin != null && costing.margin < 0.15 ? "warn" : "good"} />
      </div>

      {(costing.missing.length > 0 || errors > 0) && <MissingPanel costing={costing} errors={errors} onGoToCatalog={onGoToCatalog} />}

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
      {tab === "glass" && (
        <GlassTab
          costing={costing}
          project={project}
          settings={settings}
          updateProject={updateProject}
          onExportPdf={() => exportPdf("glass_order")}
          onExportCsv={() => exportCsv("glass_order")}
        />
      )}
      {tab === "hardware" && (
        <HardwareTab
          costing={costing}
          project={project}
          updateProject={updateProject}
          onExportPdf={(withPrices) => exportPdf("hardware_order", { withPrices })}
          onExportCsv={(withPrices) => exportCsv("hardware_order", withPrices)}
          onGoToCatalog={onGoToCatalog}
        />
      )}
      {tab === "cutting" && <CuttingTab costing={costing} settings={settings} onExport={() => exportPdf("cutting_list")} onGoToCatalog={onGoToCatalog} />}
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" | "warn" }) {
  const color = tone === "bad" ? "text-rose-700" : tone === "warn" ? "text-amber-700" : tone === "good" ? "text-emerald-700" : "";
  return (
    <div className="card p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-xl font-bold tabular-nums mt-0.5 ${color}`} dir="ltr" style={{ textAlign: "right" }}>
        {value}
      </div>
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
          החישוב חלקי: {costing.missing.length > 0 && `${costing.missing.length} נתונים חסרים או לאימות`}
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
                    <li key={k} className={i.level === "error" ? "text-rose-700" : "text-amber-700"}>
                      {i.level === "error" ? "✖" : "⚠"} {i.text}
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
                          <th className="text-end py-1 px-1.5">ק״ג</th>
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
                          </tr>
                        ))}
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
  const rows: [string, number][] = [
    ["אלומיניום (כולל פחת חיתוך)", c.aluminum],
    ["זכוכית", c.glass],
    ["פרזול ואביזרים", c.hardware],
    ["תריסים", c.shutters],
    ["רשתות", c.screens],
    ["ייצור והתקנה", c.labor],
    ["הובלה והוצאות נוספות", c.extras],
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
          {rows.map(([label, v]) => (
            <div key={label} className="grid grid-cols-[minmax(9rem,14rem)_1fr_7rem_3.5rem] items-center gap-2 text-sm">
              <span>{label}</span>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-sky-500 rounded-full" style={{ width: `${(v / max) * 100}%` }} />
              </div>
              <span className="tabular-nums text-end" dir="ltr">{ils.format(v)}</span>
              <span className="tabular-nums text-end text-xs text-slate-500">{c.total ? `${num1.format((v / c.total) * 100)}%` : "—"}</span>
            </div>
          ))}
          <div className="grid grid-cols-[minmax(9rem,14rem)_1fr_7rem_3.5rem] items-center gap-2 text-sm font-semibold border-t pt-1.5 mt-1">
            <span>סה״כ עלויות</span>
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
                    <Money v={l.aluminumCost} />
                    <Money v={l.glassCost} />
                    <Money v={l.hardwareCost} />
                    <Money v={l.shutterCost} />
                    <Money v={l.screenCost} />
                    <td className="py-1.5 px-1.5 text-end">
                      <NumberField
                        className="w-24"
                        value={project.lines[l.lineId]?.laborOverride ?? null}
                        placeholder={String(Math.round(l.laborCost))}
                        onCommit={(v) =>
                          updateProject((p) => ({ ...p, lines: { ...p.lines, [l.lineId]: { ...p.lines[l.lineId], laborOverride: v ?? undefined } } }))
                        }
                      />
                    </td>
                    <Money v={l.totalCost} bold />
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

function Money({ v, bold }: { v: number; bold?: boolean }) {
  return (
    <td className={`py-1.5 px-1.5 text-end tabular-nums ${bold ? "font-semibold" : ""}`} dir="ltr">
      {v ? ils.format(v) : <span className="text-slate-300">—</span>}
    </td>
  );
}

// ---------------------------------------------------------------- Glass

function GlassTab({
  costing,
  project,
  settings,
  updateProject,
  onExportPdf,
  onExportCsv,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  settings: AppState["production"]["settings"];
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: () => void;
  onExportCsv: () => void;
}) {
  const edit = (key: string, patch: Partial<ProjectRecord["glassEdits"][string]>) =>
    updateProject((p) => {
      if (key.startsWith("manual:")) {
        const id = key.slice(7);
        return {
          ...p,
          manualGlass: p.manualGlass.map((m) =>
            m.id === id
              ? {
                  ...m,
                  ...(patch.widthMm !== undefined ? { widthMm: patch.widthMm ?? 0 } : {}),
                  ...(patch.heightMm !== undefined ? { heightMm: patch.heightMm ?? 0 } : {}),
                  ...(patch.qty !== undefined ? { qty: patch.qty ?? 1 } : {}),
                  ...(patch.glassTypeId ? { glassTypeId: patch.glassTypeId } : {}),
                  ...(patch.config !== undefined ? { config: patch.config ?? "" } : {}),
                  ...(patch.notes !== undefined ? { notes: patch.notes ?? "" } : {}),
                }
              : m
          ),
        };
      }
      return { ...p, glassEdits: { ...p.glassEdits, [key]: { ...p.glassEdits[key], ...patch } } };
    });
  const removeRow = (key: string) =>
    updateProject((p) =>
      key.startsWith("manual:")
        ? { ...p, manualGlass: p.manualGlass.filter((m) => m.id !== key.slice(7)) }
        : { ...p, glassEdits: { ...p.glassEdits, [key]: { ...p.glassEdits[key], removed: true } } }
    );
  const removedCount = Object.values(project.glassEdits).filter((e) => e.removed).length;
  const totalArea = costing.glassRows.reduce((s, r) => s + r.areaM2, 0);
  const review = costing.glassRows.filter((r) => r.needsReview).length;
  return (
    <Section
      title="הזמנת זכוכית"
      subtitle="מידות חיתוך זכוכית בפועל לפי נוסחאות התבנית (מ״מ, מעוגל כלפי מטה). אפשר לערוך כל ערך לפני הייצוא."
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={onExportCsv}>
            <FileSpreadsheet className="w-4 h-4" aria-hidden />
            Excel
          </button>
          <button type="button" className="btn btn-primary" onClick={onExportPdf}>
            <FileDown className="w-4 h-4" aria-hidden />
            הזמנת זכוכית PDF
          </button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          ספק זכוכית
          <TextField value={project.glassSupplier} onCommit={(v) => updateProject((p) => ({ ...p, glassSupplier: v }))} placeholder="שם הספק" />
        </label>
        <span className="text-slate-500">
          {costing.glassRows.reduce((s, r) => s + r.qty, 0)} יחידות · {num2.format(totalArea)} מ״ר
        </span>
        {review > 0 && <VerifyBadge>{review} שורות לאימות</VerifyBadge>}
        {removedCount > 0 && (
          <button type="button" className="btn btn-ghost py-1 text-xs" onClick={() => updateProject((p) => ({ ...p, glassEdits: Object.fromEntries(Object.entries(p.glassEdits).map(([k, v]) => [k, { ...v, removed: false }])) }))}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />
            החזרת {removedCount} שורות שהוסרו
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[1100px]">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1.5 px-1">מספר פריט</th>
              <th className="text-start py-1.5 px-1">מיקום</th>
              <th className="text-start py-1.5 px-1">סדרה</th>
              <th className="text-start py-1.5 px-1">סוג פתיחה</th>
              <th className="text-start py-1.5 px-1">סוג זכוכית</th>
              <th className="text-end py-1.5 px-1">רוחב (מ״מ)</th>
              <th className="text-end py-1.5 px-1">גובה (מ״מ)</th>
              <th className="text-start py-1.5 px-1">הרכב</th>
              <th className="text-end py-1.5 px-1">כמות</th>
              <th className="text-end py-1.5 px-1">מ״ר</th>
              <th className="text-start py-1.5 px-1">הערות ומפרט נוסף</th>
              <th className="py-1.5 px-1" />
            </tr>
          </thead>
          <tbody>
            {costing.glassRows.map((r) => (
              <tr key={r.key} className={`border-b border-slate-100 ${r.needsReview ? "bg-amber-50/60" : ""}`}>
                <td className="py-1 px-1 font-medium">
                  {r.manual ? (
                    <TextField className="w-20" value={r.reference} onCommit={(v) => updateProject((p) => ({ ...p, manualGlass: p.manualGlass.map((m) => (`manual:${m.id}` === r.key ? { ...m, reference: v } : m)) }))} />
                  ) : (
                    r.reference
                  )}
                </td>
                <td className="py-1 px-1">
                  {r.manual ? (
                    <TextField className="w-24" value={r.location} onCommit={(v) => updateProject((p) => ({ ...p, manualGlass: p.manualGlass.map((m) => (`manual:${m.id}` === r.key ? { ...m, location: v } : m)) }))} />
                  ) : (
                    r.location
                  )}
                </td>
                <td className="py-1 px-1">{r.series}</td>
                <td className="py-1 px-1 text-xs max-w-[11rem]">{r.openingLabel}</td>
                <td className="py-1 px-1">
                  <select className="rounded-md border border-slate-300 bg-white px-1 py-1 text-sm" value={r.glassTypeId} onChange={(e) => edit(r.key, { glassTypeId: e.target.value })}>
                    {settings.glassTypes.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-1 px-1 text-end">
                  <NumberField className="w-20" value={r.widthMm} onCommit={(v) => edit(r.key, { widthMm: v ?? undefined })} />
                </td>
                <td className="py-1 px-1 text-end">
                  <NumberField className="w-20" value={r.heightMm} onCommit={(v) => edit(r.key, { heightMm: v ?? undefined })} />
                </td>
                <td className="py-1 px-1">
                  <TextField className="w-20" dir="ltr" value={r.config} onCommit={(v) => edit(r.key, { config: v })} />
                </td>
                <td className="py-1 px-1 text-end">
                  <NumberField className="w-14" value={r.qty} allowEmpty={false} onCommit={(v) => edit(r.key, { qty: v ?? 1 })} />
                </td>
                <td className="py-1 px-1 text-end tabular-nums">{r.areaM2 ? num2.format(r.areaM2) : "—"}</td>
                <td className="py-1 px-1">
                  <TextField className="w-full min-w-[12rem]" value={r.notes} onCommit={(v) => edit(r.key, { notes: v })} />
                </td>
                <td className="py-1 px-1 whitespace-nowrap">
                  {r.edited && !r.manual && (
                    <button
                      type="button"
                      className="btn btn-ghost px-1.5"
                      title="החזרת החישוב המקורי"
                      aria-label="איפוס"
                      onClick={() => updateProject((p) => {
                        const glassEdits = { ...p.glassEdits };
                        delete glassEdits[r.key];
                        return { ...p, glassEdits };
                      })}
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="הסרה" onClick={() => removeRow(r.key)}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2 items-start">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            updateProject((p) => ({
              ...p,
              manualGlass: [
                ...p.manualGlass,
                { id: crypto.randomUUID(), reference: "נוסף", location: "", widthMm: 0, heightMm: 0, qty: 1, glassTypeId: settings.defaultGlassTypeId, config: "", notes: "" },
              ],
            }))
          }
        >
          <Plus className="w-4 h-4" aria-hidden />
          הוספת שורת זכוכית
        </button>
        <label className="grid gap-1 flex-1 min-w-[16rem] text-sm">
          הערות להזמנה
          <textarea
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm min-h-[60px]"
            defaultValue={project.notes}
            onBlur={(e) => e.target.value !== project.notes && updateProject((p) => ({ ...p, notes: e.target.value }))}
          />
        </label>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- Hardware

function HardwareTab({
  costing,
  project,
  updateProject,
  onExportPdf,
  onExportCsv,
  onGoToCatalog,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (withPrices: boolean) => void;
  onExportCsv: (withPrices: boolean) => void;
  onGoToCatalog: () => void;
}) {
  const setEdit = (key: string, patch: { qty?: number; price?: number; removed?: boolean }) =>
    updateProject((p) => ({ ...p, hardwareEdits: { ...p.hardwareEdits, [key]: { ...p.hardwareEdits[key], ...patch } } }));
  const removed = Object.values(project.hardwareEdits).filter((e) => e.removed).length;
  const total = costing.hardware.reduce((s, h) => s + h.qty * h.unitPrice, 0);
  return (
    <Section
      title="הזמנת פרזול ואביזרים מרוכזת"
      subtitle="מחושב לפי כללי הפרזול (סדרה + סוג פתיחה) ומספר הכנפיים בכל פריט. כמויות ומחירים ניתנים לעריכה."
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => onExportCsv(false)}>
            <FileSpreadsheet className="w-4 h-4" aria-hidden />
            Excel
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onExportPdf(true)} title="כולל מחירי קנייה — לשימוש פנימי">
            PDF פנימי עם מחירים
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onExportPdf(false)}>
            <FileDown className="w-4 h-4" aria-hidden />
            הזמנה לספק PDF
          </button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          ספק פרזול
          <TextField value={project.hardwareSupplier} onCommit={(v) => updateProject((p) => ({ ...p, hardwareSupplier: v }))} placeholder="קליל / גרציאני / …" />
        </label>
        {removed > 0 && (
          <button type="button" className="btn btn-ghost py-1 text-xs" onClick={() => updateProject((p) => ({ ...p, hardwareEdits: Object.fromEntries(Object.entries(p.hardwareEdits).map(([k, v]) => [k, { ...v, removed: false }])) }))}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />
            החזרת {removed} שורות
          </button>
        )}
        <button type="button" className="btn btn-ghost py-1 text-xs" onClick={onGoToCatalog}>
          עריכת כללי פרזול ומחירים
        </button>
      </div>
      {costing.hardware.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
          אין כללי פרזול שמתאימים לפריטי ההצעה. במאגר של Alumin-Packer נמצאו מק״טים של קליל לסדרות 1700, 4300 ו-7300 בלבד; לסדרות אחרות יש להוסיף כללים
          במחירון הייצור (מק״ט, כמות לכנף/לפריט, מחיר).
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead>
              <tr className="text-xs text-slate-500 border-b">
                <th className="text-start py-1.5 px-1.5">מק״ט</th>
                <th className="text-start py-1.5 px-1.5">תיאור</th>
                <th className="text-start py-1.5 px-1.5">סדרה</th>
                <th className="text-start py-1.5 px-1.5">ספק</th>
                <th className="text-end py-1.5 px-1.5">כמות</th>
                <th className="text-end py-1.5 px-1.5">מחיר יח׳ (₪)</th>
                <th className="text-end py-1.5 px-1.5">סה״כ</th>
                <th className="py-1.5 px-1.5" />
              </tr>
            </thead>
            <tbody>
              {costing.hardware.map((h) => (
                <tr key={h.key} className="border-b border-slate-100">
                  <td className="py-1 px-1.5 tabular-nums">{h.makat}</td>
                  <td className="py-1 px-1.5">
                    {h.name} {!h.verified && <VerifyBadge>כמות לאימות</VerifyBadge>}
                  </td>
                  <td className="py-1 px-1.5">{h.series}</td>
                  <td className="py-1 px-1.5">{h.supplier}</td>
                  <td className="py-1 px-1.5 text-end">
                    <NumberField className="w-16" value={h.qty} onCommit={(v) => setEdit(h.key, { qty: v ?? undefined })} />
                  </td>
                  <td className="py-1 px-1.5 text-end">
                    <NumberField className="w-20" value={h.unitPrice || null} placeholder="חסר" onCommit={(v) => setEdit(h.key, { price: v ?? undefined })} />
                  </td>
                  <td className="py-1 px-1.5 text-end tabular-nums" dir="ltr">{h.unitPrice ? ils2.format(h.qty * h.unitPrice) : "—"}</td>
                  <td className="py-1 px-1.5">
                    <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="הסרה" onClick={() => setEdit(h.key, { removed: true })}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td colSpan={6} className="py-1.5 px-1.5">סה״כ פרזול (לפני מע״מ)</td>
                <td className="py-1.5 px-1.5 text-end tabular-nums" dir="ltr">{ils2.format(total)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="text-xs text-slate-500">
        מחיר שנערך כאן חל על הפרויקט הזה בלבד. מחיר קבוע לכל הפרויקטים מגדירים במחירון הייצור. ההזמנה לספק לא כוללת מחירים.
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- Cutting

function CuttingTab({
  costing,
  settings,
  onExport,
  onGoToCatalog,
}: {
  costing: ProjectCosting;
  settings: AppState["production"]["settings"];
  onExport: () => void;
  onGoToCatalog: () => void;
}) {
  const groups = costing.groups;
  const bars = groups.reduce((s, g) => s + g.plan.bars.length, 0);
  const kg = groups.reduce((s, g) => s + g.purchasedKg, 0);
  const wasteKg = groups.reduce((s, g) => s + (g.plan.wasteMm * g.weightGm) / 1e6, 0);
  const reusableKg = groups.reduce((s, g) => s + (g.plan.reusableMm * g.weightGm) / 1e6, 0);
  const [open, setOpen] = useState<string | null>(groups[0]?.key ?? null);
  return (
    <Section
      title="מיטוב חיתוך פרופילים"
      subtitle={`מוטות ${settings.cutting.stockLengthMm} מ״מ · מסור ${settings.cutting.kerfMm} מ״מ · חיתוך קצוות ${settings.cutting.trimMm} מ״מ מכל צד · שארית לשימוש מ-${settings.cutting.minReusableMm} מ״מ`}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onGoToCatalog}>
            הגדרות חיתוך
          </button>
          <button type="button" className="btn btn-primary" onClick={onExport} disabled={!groups.length}>
            <FileDown className="w-4 h-4" aria-hidden />
            רשימת חיתוך PDF
          </button>
        </>
      }
    >
      {groups.length === 0 ? (
        <div className="text-sm text-slate-500">אין חלקי פרופיל לחיתוך. בחרו תבניות ייצור בלשונית &quot;פריטים ותבניות&quot; וודאו שלפריטים יש מידות.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            <Kpi label="מק״טים" value={String(groups.length)} />
            <Kpi label="מוטות להזמנה" value={String(bars)} />
            <Kpi label="ק״ג לרכישה" value={num1.format(kg)} />
            <Kpi
              label={`פחת (שאריות לשימוש: ${num1.format(reusableKg)} ק״ג)`}
              value={kg ? `${num1.format((wasteKg / kg) * 100)}%` : "—"}
            />
          </div>
          <div className="grid gap-2">
            {groups.map((g) => {
              const isOpen = open === g.key;
              return (
                <div key={g.key} className="rounded-lg border border-slate-200">
                  <button type="button" className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-start" onClick={() => setOpen(isOpen ? null : g.key)} aria-expanded={isOpen}>
                    <span className="font-semibold tabular-nums w-14">{g.makat}</span>
                    <span className="flex-1 min-w-[10rem]">{g.name}</span>
                    <span className="text-xs text-slate-500">סדרה {g.series}</span>
                    <span className="text-sm tabular-nums">{g.plan.bars.length} מוטות</span>
                    <span className="text-sm tabular-nums">{num1.format(g.purchasedKg)} ק״ג</span>
                    <span className={`text-xs tabular-nums ${g.plan.wasteRatio > 0.15 ? "text-amber-700" : "text-slate-500"}`}>פחת {num1.format(g.plan.wasteRatio * 100)}%</span>
                    {g.kgPrice == null ? <VerifyBadge>אין מחיר לק״ג</VerifyBadge> : <span className="text-sm tabular-nums" dir="ltr">{ils.format(g.cost)}</span>}
                    {g.plan.oversize.length > 0 && <VerifyBadge>{g.plan.oversize.length} חלקים ארוכים מהמוט</VerifyBadge>}
                    <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  {isOpen && (
                    <div className="border-t border-slate-100 px-3 py-2 grid gap-1.5">
                      {barPatterns(g.plan).map((pat, i) => (
                        <BarDiagram key={i} count={pat.count} bar={pat.bar} kerf={settings.cutting.kerfMm} trim={settings.cutting.trimMm} />
                      ))}
                      {g.plan.oversize.length > 0 && (
                        <div className="text-xs text-rose-700">
                          ארוכים מהמוט: {g.plan.oversize.map((p) => `${num1.format(p.lengthMm)} (${p.label})`).join(", ")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </Section>
  );
}

function BarDiagram({ count, bar, kerf, trim }: { count: number; bar: ProjectCosting["groups"][number]["plan"]["bars"][number]; kerf: number; trim: number }) {
  const pct = (mm: number) => `${(mm / bar.stockMm) * 100}%`;
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 text-sm font-semibold text-sky-700 tabular-nums">×{count}</span>
      <div className="flex-1 flex h-7 rounded border border-slate-300 bg-slate-50 overflow-hidden" title={`שארית ${Math.round(bar.offcutMm)} מ״מ`}>
        <div className="bg-slate-300 shrink-0" style={{ width: pct(trim) }} />
        {bar.cuts.map((c, i) => (
          <div key={i} className="flex shrink-0" style={{ width: pct(c.lengthMm + kerf) }}>
            <div
              className={`flex-1 min-w-0 border-x border-sky-600 text-[11px] leading-7 text-center overflow-hidden whitespace-nowrap tabular-nums ${i % 2 ? "bg-sky-100" : "bg-sky-200"}`}
              title={`${c.lengthMm} מ״מ — ${c.label}`}
            >
              {Math.round(c.lengthMm)}
            </div>
            <div className="shrink-0 bg-slate-500" style={{ width: `${(kerf / (c.lengthMm + kerf)) * 100}%` }} />
          </div>
        ))}
        <div className="flex-1 text-[11px] leading-7 text-center text-slate-500 whitespace-nowrap overflow-hidden">{bar.offcutMm >= 1 ? Math.round(bar.offcutMm) : ""}</div>
      </div>
    </div>
  );
}
