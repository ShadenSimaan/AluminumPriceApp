// הזמנת זכוכית — once the customer has approved a job, the glass it needs is sent to the glass factory from
// here: one order per job (or a stand-alone order), with the factory's details, the supply date, the finished
// glass sizes and build-ups from the production calculation, prices for checking the factory's quote, and the
// order as PDF / Excel / WhatsApp. Internal only.
import { useMemo, useState } from "react";
import { ArrowRight, Check, ClipboardCopy, FileDown, FileSpreadsheet, MessageCircle, Plus, RefreshCw, Settings2, Trash2, Truck } from "lucide-react";
import { CustomerPicker } from "./CustomerPicker";
import type { OrderKind } from "./ProductionPage";
import { jobsFor, useCustomerJobs } from "./customerJobs";
import type { AppState, Quote } from "../types";
import { customerName, quoteDisplayNumber, quoteStatus, statusLabel, STATUS_STYLES } from "../quote/status";
import { confirmDestructive } from "../confirmDialog";
import { DEFAULT_COMPANY_NAME, normalizeWhatsappPhone, sendPdfOnWhatsapp, whatsappSentMessage } from "../share/whatsapp";
import { GlassBuildEditor } from "./GlassBuildEditor";
import { buildCode, buildText, buildThicknessMm, glazingIssue } from "./glassRules";
import {
  GLASS_ORDER_STATUS_LABELS,
  GLASS_ORDER_STATUS_STYLES,
  createGlassOrder,
  jobGlassRows,
  lineAreaM2,
  linePrice,
  linesFromRows,
  orderByBuild,
  orderJobLabel,
  orderMessage,
  orderNumberText,
  orderTotals,
} from "./glassOrders";
import { productionFilename, saveCsv, saveProductionPdf } from "./exports";
import { ils, num2 } from "./format";
import type { CostingSettings, GlassOrder, GlassOrderLine, GlassOrderStatus, GlassSupplierContact, ProductionState } from "./types";
import { effectiveCatalog, newProject } from "./catalog";
import { computeProject, quoteLike } from "./compute";
import { applyMissing, glassOrderNeeds, supplierNeed } from "./missingData";
import { useMissingData } from "./useMissingData";
import { GlassPriceListEditor, GlassTypesEditor, ProfileGlassLinks, SeriesGlassConfigs } from "./SeriesGlassPanels";
import { Collapsible, NumberField, Section, TextField, VerifyBadge } from "./ui";

export type GlassOrdersPageProps = {
  state: AppState;
  orderId?: string;
  /** Customer chosen on their card: their orders are listed first. */
  initialCustomerId?: string;
  onSelectOrder: (id: string | undefined) => void;
  onUpdateProduction: (fn: (p: ProductionState) => ProductionState) => void;
  onOpenProduction: (quoteId: string) => void;
  /** Opens the quotation itself (window sizes). */
  onOpenQuote: (quoteId: string) => void;
  /** Opens the same job on the profile / hardware order pages. */
  onOpenOrders?: (kind: OrderKind, quoteId: string) => void;
  /** The glass settings view (types, build-ups per series, price list, factories). */
  settingsOpen?: boolean;
  onSettingsOpen: (open: boolean) => void;
  showToast: (message: string, variant?: "success" | "error" | "info") => void;
  /** Shown as a section of an approved job (עבודות ביצוע): the job's header and sections are above the page. */
  embedded?: boolean;
};

const shortDate = new Intl.DateTimeFormat("he-IL", { day: "2-digit", month: "2-digit", year: "2-digit" });
const toDateInput = (ms?: number) => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "");
const newId = () => crypto.randomUUID();

export default function GlassOrdersPage(props: GlassOrdersPageProps) {
  const { state, orderId, onSelectOrder, onUpdateProduction, showToast, settingsOpen, onSettingsOpen } = props;
  const prod = state.production;
  const order = prod.glassOrders.find((o) => o.id === orderId);
  // Kept here so the chosen customer stays chosen after opening one of their orders and coming back.
  const [customerId, setCustomerId] = useState<string | null>(props.initialCustomerId ?? null);

  const create = (quoteId?: string) => {
    const id = newId();
    onUpdateProduction((p) => createGlassOrder({ ...state, production: p }, quoteId, id).production);
    onSelectOrder(id);
    showToast("נוצרה הזמנת זכוכית חדשה (טיוטה)", "success");
  };

  if (settingsOpen) return <GlassSettings state={state} onUpdateProduction={onUpdateProduction} onBack={() => onSettingsOpen(false)} />;
  if (order) return <OrderEditor {...props} order={order} onBack={() => onSelectOrder(undefined)} />;
  return <OrdersHome state={state} customerId={customerId} onCustomer={setCustomerId} onCreate={create} onOpen={onSelectOrder} onOpenSettings={() => onSettingsOpen(true)} />;
}

// ---------------------------------------------------------------- Home: customers → jobs → orders

function OrdersHome({
  state,
  customerId,
  onCustomer: setCustomerId,
  onCreate,
  onOpen,
  onOpenSettings,
}: {
  state: AppState;
  customerId: string | null;
  onCustomer: (id: string | null) => void;
  onCreate: (quoteId?: string) => void;
  onOpen: (id: string) => void;
  onOpenSettings: () => void;
}) {
  const prod = state.production;

  const ordersByQuote = useMemo(() => {
    const m = new Map<string, GlassOrder[]>();
    for (const o of prod.glassOrders) if (o.quoteId) m.set(o.quoteId, [...(m.get(o.quoteId) ?? []), o]);
    return m;
  }, [prod.glassOrders]);

  const customers = useCustomerJobs(state);
  const selected = customers.find((c) => c.id === customerId);
  const jobs = jobsFor(state, selected);
  const orders = [...prod.glassOrders]
    .filter((o) => !selected || selected.quotes.some((q) => q.id === o.quoteId))
    .sort((a, b) => b.number - a.number);

  return (
    <div className="grid gap-4 w-full min-w-0">
      <section className="card p-4 sm:p-5 grid gap-3 min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">הזמנת זכוכית</h2>
            <p className="text-sm text-slate-500">בוחרים לקוח, ויוצרים הזמנה למפעל הזכוכית מהעבודה שלו. המידות, ההרכבים והכמויות נלקחים מחישוב הייצור, ואפשר לערוך כל שורה לפני השליחה.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" onClick={onOpenSettings} title="סוגי זכוכית, הרכבים לפי סדרה, מחירון זכוכית ומפעלי זכוכית">
              <Settings2 className="w-4 h-4" aria-hidden />
              הגדרות זכוכית
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onCreate()}>
              <Plus className="w-4 h-4" aria-hidden />
              הזמנה ללא עבודה
            </button>
          </div>
        </div>

        <CustomerPicker
          customers={customers}
          selectedId={customerId}
          onSelect={setCustomerId}
          badge={(c) => ({ count: c.quotes.reduce((n, q) => n + (ordersByQuote.get(q.id)?.length ?? 0), 0), title: "הזמנות זכוכית" })}
        />

        <h3 className="font-semibold">{selected ? `העבודות של ${selected.name}` : "עבודות שאושרו"}</h3>
        {jobs.length === 0 ? (
          <div className="text-sm text-slate-500 py-4 text-center">
            {selected ? "ללקוח זה אין הצעות שמורות." : "אין עבודות שאושרו. בחרו לקוח למעלה כדי לראות את כל ההצעות שלו, או סמנו הצעה כ״אושרה״."}
          </div>
        ) : (
          <ul className="grid gap-1.5">
            {jobs.map((q) => (
              <JobRow key={q.id} q={q} state={state} orders={ordersByQuote.get(q.id) ?? []} onCreate={onCreate} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </section>

      <Section title={selected ? `הזמנות זכוכית — ${selected.name}` : "הזמנות זכוכית"} subtitle={`${orders.length} הזמנות`}>
        {orders.length === 0 ? (
          <div className="text-sm text-slate-500 py-4 text-center">עדיין אין הזמנות.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-xs text-slate-500 border-b">
                  <th className="text-start py-1.5 px-1">מס׳</th>
                  <th className="text-start py-1.5 px-1">עבודה</th>
                  <th className="text-start py-1.5 px-1">מפעל זכוכית</th>
                  <th className="text-start py-1.5 px-1">סטטוס</th>
                  <th className="text-end py-1.5 px-1">יחידות</th>
                  <th className="text-end py-1.5 px-1">מ״ר</th>
                  <th className="text-end py-1.5 px-1">עלות משוערת</th>
                  <th className="text-start py-1.5 px-1">נדרש עד</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const t = orderTotals(o, prod.settings);
                  return (
                    <tr key={o.id} className="border-b border-slate-100 hover:bg-sky-50 cursor-pointer" onClick={() => onOpen(o.id)}>
                      <td className="py-1.5 px-1 font-semibold tabular-nums whitespace-nowrap">{orderNumberText(o)}</td>
                      <td className="py-1.5 px-1">{orderJobLabel(o, state.quotes)}</td>
                      <td className="py-1.5 px-1">{o.supplierName || <span className="text-slate-400">—</span>}</td>
                      <td className="py-1.5 px-1">
                        <span className={`text-xs border rounded-full px-2 whitespace-nowrap ${GLASS_ORDER_STATUS_STYLES[o.status]}`}>{GLASS_ORDER_STATUS_LABELS[o.status]}</span>
                        {t.review > 0 && o.status === "draft" && <VerifyBadge>{t.review} לאימות</VerifyBadge>}
                      </td>
                      <td className="py-1.5 px-1 text-end tabular-nums">{t.units}</td>
                      <td className="py-1.5 px-1 text-end tabular-nums">{num2.format(t.area)}</td>
                      <td className="py-1.5 px-1 text-end tabular-nums">{ils.format(t.cost)}</td>
                      <td className="py-1.5 px-1 tabular-nums">{o.requiredBy ? shortDate.format(o.requiredBy) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

function JobRow({ q, state, orders, onCreate, onOpen }: { q: Quote; state: AppState; orders: GlassOrder[]; onCreate: (id: string) => void; onOpen: (id: string) => void }) {
  const rows = useMemo(() => jobGlassRows(state, q), [state, q]);
  const units = rows.reduce((s, r) => s + r.qty, 0);
  const area = rows.reduce((s, r) => s + r.areaM2, 0);
  const review = rows.filter((r) => r.needsReview).length;
  const st = quoteStatus(q);
  return (
    <li className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="font-semibold tabular-nums">{quoteDisplayNumber(q)}</span>
      <span className="font-medium">{customerName(state.customers, q.customerId)}</span>
      <span className={`text-xs border rounded-full px-2 whitespace-nowrap ${STATUS_STYLES[st]}`}>{statusLabel(st, q.documentType)}</span>
      <span className="text-xs text-slate-500">
        {units} יחידות זכוכית · {num2.format(area)} מ״ר
      </span>
      {review > 0 && <VerifyBadge>{review} מידות לאימות</VerifyBadge>}
      <span className="flex-1" />
      {orders.map((o) => (
        <button key={o.id} type="button" className={`text-xs border rounded-full px-2 ${GLASS_ORDER_STATUS_STYLES[o.status]}`} onClick={() => onOpen(o.id)} title="פתיחת ההזמנה">
          {orderNumberText(o)} · {GLASS_ORDER_STATUS_LABELS[o.status]}
        </button>
      ))}
      <button type="button" className={`btn ${orders.length ? "btn-secondary" : "btn-primary"} py-1`} onClick={() => onCreate(q.id)} disabled={!rows.length} title={rows.length ? "" : "אין זכוכית בחישוב הייצור של ההצעה"}>
        <Plus className="w-4 h-4" aria-hidden />
        {orders.length ? "הזמנה נוספת" : "יצירת הזמנת זכוכית"}
      </button>
    </li>
  );
}

// ---------------------------------------------------------------- Glass settings (everything about glass in one place)

function GlassSettings({ state, onUpdateProduction, onBack }: { state: AppState; onUpdateProduction: GlassOrdersPageProps["onUpdateProduction"]; onBack: () => void }) {
  const prod = state.production;
  const s = prod.settings;
  const set = (fn: (s: CostingSettings) => CostingSettings) => onUpdateProduction((p) => ({ ...p, settings: fn(p.settings) }));
  const catalog = useMemo(() => effectiveCatalog(s), [s]);
  const toVerify = s.glassConfigs.filter((g) => g.verified === false).length;
  return (
    <div className="grid gap-3 w-full min-w-0">
      <div className="quote-toolbar lg:sticky lg:top-0 z-30 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="btn btn-ghost px-2" onClick={onBack} aria-label="חזרה להזמנות הזכוכית">
          <ArrowRight className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">הזמנת זכוכית</div>
          <div className="text-lg font-semibold">הגדרות זכוכית</div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          חזרה להזמנות
        </button>
      </div>
      <p className="text-sm text-slate-500 px-1">כל נתוני הזכוכית במקום אחד: מפעלי הזכוכית, סוגי הזכוכית, ההרכב של כל סדרה ומחירי הקנייה (לפני מע״מ). פנימי בלבד — לא מופיע בהצעות ללקוח.</p>

      <Collapsible title="מפעלי זכוכית" subtitle="פרטי הספקים שמקבלים את ההזמנות (טלפון לוואטסאפ)" defaultOpen>
        <Suppliers suppliers={prod.glassSuppliers} onChange={(glassSuppliers) => onUpdateProduction((p) => ({ ...p, glassSuppliers }))} />
      </Collapsible>

      <Collapsible title="סוגי זכוכית" subtitle="מחיר רכישה למ״ר, והתיאור שמופיע ללקוח בסעיף &quot;אפשרויות זכוכית&quot;">
        <GlassTypesEditor s={s} set={set} />
      </Collapsible>

      <Collapsible
        title="הרכב זכוכית (מרווח אוויר) לפי סדרה"
        subtitle="זכוכית חוץ – מרווח – זכוכית פנים, במ״מ · טווח זיגוג, נוסחאות זכוכית ומחיר למ״ר לכל סדרה"
        badge={toVerify ? <VerifyBadge>{toVerify} לאימות</VerifyBadge> : undefined}
      >
        <SeriesGlassConfigs s={s} set={set} catalog={catalog} manufacturers={state.manufacturers} profiles={state.profiles} />
      </Collapsible>

      <Collapsible title="מחירון זכוכית לפי עובי" subtitle="מחיר קנייה למ״ר לכל עובי זכוכית, הרכבת בידודית, חיסום וארגון" badge={!s.glassPrices.verified ? <VerifyBadge>מחירי הערכה</VerifyBadge> : undefined}>
        <GlassPriceListEditor s={s} set={set} />
      </Collapsible>

      {state.profiles.length > 0 && (
        <Collapsible title="פרופילים במחירון — סדרה, קישור וזכוכית" subtitle="לכל פרופיל: חברה, סדרה, תבניות ייצור והרכב הזכוכית שיוזמן">
          <ProfileGlassLinks s={s} catalog={catalog} profiles={state.profiles} manufacturers={state.manufacturers} />
        </Collapsible>
      )}
    </div>
  );
}

function Suppliers({ suppliers, onChange }: { suppliers: GlassSupplierContact[]; onChange: (s: GlassSupplierContact[]) => void }) {
  const update = (id: string, patch: Partial<GlassSupplierContact>) => onChange(suppliers.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  return (
    <>
      {suppliers.length === 0 && <div className="text-sm text-slate-500">עדיין לא הוגדר מפעל זכוכית.</div>}
      <div className="grid gap-2">
        {suppliers.map((s) => (
          <div key={s.id} className="grid grid-cols-2 md:grid-cols-[1.2fr_1fr_1fr_1.2fr_1.4fr_auto] gap-2 items-end rounded-lg border border-slate-200 p-2">
            <label className="grid gap-0.5 text-xs">
              שם המפעל
              <TextField className="w-full min-w-0" value={s.name} onCommit={(name) => update(s.id, { name })} />
            </label>
            <label className="grid gap-0.5 text-xs">
              איש קשר
              <TextField className="w-full min-w-0" value={s.contact} onCommit={(contact) => update(s.id, { contact })} />
            </label>
            <label className="grid gap-0.5 text-xs">
              טלפון / וואטסאפ
              <TextField className="w-full min-w-0" value={s.phone} onCommit={(phone) => update(s.id, { phone })} />
            </label>
            <label className="grid gap-0.5 text-xs">
              דוא״ל
              <TextField className="w-full min-w-0" value={s.email} onCommit={(email) => update(s.id, { email })} />
            </label>
            <label className="grid gap-0.5 text-xs">
              כתובת / הערות
              <TextField className="w-full min-w-0" value={s.address} onCommit={(address) => update(s.id, { address })} />
            </label>
            <button type="button" className="btn btn-ghost px-2 text-rose-600" aria-label="מחיקת ספק" onClick={() => onChange(suppliers.filter((x) => x.id !== s.id))}>
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => onChange([...suppliers, { id: newId(), name: "", contact: "", phone: "", email: "", address: "", notes: "" }])}>
          <Plus className="w-4 h-4" aria-hidden />
          מפעל זכוכית חדש
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Order editor

function OrderEditor({ state, order, onBack, onUpdateProduction, onSettingsOpen, onOpenQuote, showToast, embedded, onSelectOrder }: GlassOrdersPageProps & { order: GlassOrder; onBack: () => void }) {
  const prod = state.production;
  const settings = prod.settings;
  const types = useMemo(() => new Map(settings.glassTypes.map((t) => [t.id, t])), [settings.glassTypes]);
  const [openBuild, setOpenBuild] = useState<string | null>(null);
  const [bulk, setBulk] = useState<GlassOrderLine["build"] | null>(null);
  const supplier = prod.glassSuppliers.find((s) => s.id === order.supplierId) ?? prod.glassSuppliers.find((s) => s.name === order.supplierName);
  const quote = order.quoteId ? state.quotes.find((q) => q.id === order.quoteId) : undefined;
  const totals = orderTotals(order, settings);
  const needs = useMemo(() => {
    const project = quote && (prod.projects[quote.id] ?? newProject(quote.id, settings));
    const costing = quote && project && computeProject(quoteLike(quote), project, settings, effectiveCatalog(settings), state.profiles, state.shutterMotors);
    const contact = supplierNeed(prod, "glass", supplier?.name ?? order.supplierName, order.id);
    return [...glassOrderNeeds(order, costing, settings), ...(contact ? [contact] : [])];
  }, [order, quote, prod, settings, supplier?.name, state.profiles, state.shutterMotors]);
  const missing = useMissingData({
    scope: `glass:${order.id}`,
    needs,
    settings,
    onOpenQuote: quote ? () => onOpenQuote(quote.id) : undefined,
    onSave: (list, answers) => {
      onUpdateProduction((p) => applyMissing(p, list, answers, { quote, profiles: state.profiles, shutterMotors: state.shutterMotors, orderId: order.id }));
      showToast("הנתונים נשמרו", "success");
    },
  });
  const locked = order.status !== "draft";

  const patch = (fn: (o: GlassOrder) => GlassOrder) =>
    onUpdateProduction((p) => ({ ...p, glassOrders: p.glassOrders.map((o) => (o.id === order.id ? { ...fn(o), updatedAt: Date.now() } : o)) }));
  const set = (fields: Partial<GlassOrder>) => patch((o) => ({ ...o, ...fields }));
  const setLine = (id: string, fields: Partial<GlassOrderLine>) => patch((o) => ({ ...o, lines: o.lines.map((l) => (l.id === id ? { ...l, ...fields } : l)) }));

  const setStatus = (status: GlassOrderStatus) => set({ status, ...(status === "sent" && !order.sentAt ? { sentAt: Date.now() } : {}) });

  async function refreshFromJob() {
    if (!quote) return;
    if (!(await confirmDestructive(`לטעון מחדש את שורות הזכוכית מחישוב הייצור של הצעה ${quoteDisplayNumber(quote)}? השינויים שנעשו בשורות ההזמנה יוחלפו.`))) return;
    set({ lines: linesFromRows(jobGlassRows(state, quote), settings.defaultGlassTypeId) });
    showToast("שורות ההזמנה עודכנו מחישוב הייצור", "success");
  }

  async function remove() {
    if (!(await confirmDestructive(`למחוק את הזמנת הזכוכית ${orderNumberText(order)}?`))) return;
    onUpdateProduction((p) => ({ ...p, glassOrders: p.glassOrders.filter((o) => o.id !== order.id) }));
    onBack();
  }

  const filename = (ext: "pdf" | "csv") => productionFilename("glass_order", order.customerName || order.supplierName, orderNumberText(order), ext);
  const buildPdf = async (withPrices = false) => {
    const m = await import("./pdf/productionPdfs");
    return m.buildGlassFactoryOrderPdf(order, settings, { supplier, withPrices, jobLabel: quote ? `הצעה ${quoteDisplayNumber(quote)}` : undefined });
  };

  async function exportPdf(withPrices = false) {
    try {
      const bytes = await buildPdf(withPrices);
      const res = await saveProductionPdf(bytes, "glass_order", withPrices ? filename("pdf").replace(".pdf", " (עם מחירים).pdf") : filename("pdf"), state.pdfSaveFolder, order.supplierName || supplier?.name);
      if (res.success) showToast(`נשמר: ${res.savedPath}`, "success");
      else showToast(`שגיאה בשמירה: ${res.error}`, "error");
      return res.success ? res.savedPath : undefined;
    } catch (e) {
      console.error(e);
      showToast(`שגיאה ביצירת המסמך: ${e instanceof Error ? e.message : String(e)}`, "error");
      return undefined;
    }
  }

  async function exportCsv() {
    const m = await import("./pdf/productionPdfs");
    if (await saveCsv(m.glassFactoryOrderCsv(order, settings), filename("csv"))) showToast("קובץ Excel (CSV) נשמר", "success");
  }

  const message = orderMessage(order, settings, DEFAULT_COMPANY_NAME);
  async function sendWhatsapp() {
    // no phone in מפעלי זכוכית → the PDF is shared instead
    const phone = normalizeWhatsappPhone(supplier?.phone);
    try {
      const bytes = await buildPdf(false);
      const res = await sendPdfOnWhatsapp({ bytes, filename: filename("pdf"), phone, message });
      if (res.success) {
        showToast(whatsappSentMessage(res), "success");
        if (order.status === "draft") setStatus("sent");
      } else showToast(`שליחה נכשלה: ${"error" in res ? res.error : ""}`, "error");
    } catch (e) {
      showToast(`שליחה נכשלה: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      showToast("נוסח ההזמנה הועתק", "success");
    } catch {
      showToast("ההעתקה נכשלה", "error");
    }
  }

  const byBuild = orderByBuild(order, types);
  const supplierOptions = prod.glassSuppliers.filter((s) => s.name.trim());

  return (
    <div className="grid gap-4 w-full min-w-0">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 -mb-2">
          {(() => {
            const jobOrders = prod.glassOrders.filter((o) => o.quoteId && o.quoteId === order.quoteId).sort((a, b) => b.number - a.number);
            return jobOrders.length > 1 ? (
              <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" value={order.id} onChange={(e) => onSelectOrder(e.target.value)} aria-label="בחירת הזמנת זכוכית">
                {jobOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {orderNumberText(o)} · {GLASS_ORDER_STATUS_LABELS[o.status]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-sm text-slate-500">הזמנה {orderNumberText(order)}</span>
            );
          })()}
          <button type="button" className="btn btn-ghost text-sm" onClick={() => onSettingsOpen(true)} title="סוגי זכוכית, הרכבים לפי סדרה, מחירון ומפעלים">
            <Settings2 className="w-4 h-4" aria-hidden />
            הגדרות זכוכית
          </button>
        </div>
      ) : (
      <div className="quote-toolbar lg:sticky lg:top-0 z-30 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="btn btn-ghost px-2" onClick={onBack} aria-label="חזרה לרשימת ההזמנות">
          <ArrowRight className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1 basis-[12rem]">
          <div className="text-xs text-slate-500">הזמנת זכוכית למפעל</div>
          <div className="text-lg font-semibold leading-snug break-words">
            {quote ? `${quoteDisplayNumber(quote)} · ${customerName(state.customers, quote.customerId) || order.customerName}` : orderJobLabel(order, state.quotes)}
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => onSettingsOpen(true)} title="סוגי זכוכית, הרכבים לפי סדרה, מחירון ומפעלים">
          <Settings2 className="w-4 h-4" aria-hidden />
          הגדרות זכוכית
        </button>
      </div>
      )}

      {missing.bar}
      {missing.dialog}

      <Section
        title={`הזמנה ${orderNumberText(order)}`}
        subtitle="מידות הזכוכית לכל פריט לפי כללי הסדרה. שורות, כמויות ומחירים ניתנים לעריכה."
        actions={
          <>
            <select
              className={`text-sm border rounded-full px-2 py-1 ${GLASS_ORDER_STATUS_STYLES[order.status]}`}
              value={order.status}
              onChange={(e) => setStatus(e.target.value as GlassOrderStatus)}
              aria-label="סטטוס ההזמנה"
            >
              {(Object.keys(GLASS_ORDER_STATUS_LABELS) as GlassOrderStatus[]).map((s) => (
                <option key={s} value={s}>
                  {GLASS_ORDER_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-secondary" onClick={exportCsv}>
              <FileSpreadsheet className="w-4 h-4" aria-hidden />
              Excel
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => exportPdf(true)} title="עותק פנימי עם מחיר למ״ר לבדיקת הצעת המפעל">
              PDF פנימי עם מחירים
            </button>
            <button type="button" className="btn btn-primary" onClick={() => exportPdf(false)}>
              <FileDown className="w-4 h-4" aria-hidden />
              הזמנה למפעל PDF
            </button>
            <button type="button" className="btn btn-primary bg-emerald-600 hover:bg-emerald-700 border-emerald-600" onClick={sendWhatsapp} title={normalizeWhatsappPhone(supplier?.phone) ? `שליחת ההזמנה בוואטסאפ למפעל הזכוכית (${supplier?.phone})` : "שיתוף ה-PDF (וואטסאפ או כל אפליקציה). לשליחה ישר למפעל — מוסיפים טלפון בהגדרות זכוכית ← מפעלי זכוכית"}>
              <MessageCircle className="w-4 h-4" aria-hidden />
              וואטסאפ
            </button>
          </>
        }
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Kpi label="יחידות זכוכית" value={String(totals.units)} />
          <Kpi label="שטח" value={`${num2.format(totals.area)} מ״ר`} />
          <Kpi label="עלות משוערת (לפני מע״מ)" value={ils.format(totals.cost)} note="לפי מחירון הזכוכית / מחיר הספק לסדרה" />
          <Kpi label="שורות לאימות" value={String(totals.review)} tone={totals.review ? "warn" : undefined} />
        </div>
      </Section>

      {locked && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          ההזמנה כבר {GLASS_ORDER_STATUS_LABELS[order.status]}. שינויים בשורות לא נשלחים למפעל אוטומטית — שלחו PDF מעודכן אם משנים.
        </div>
      )}

      <Section title="פרטי ההזמנה">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <label className="grid gap-1">
            מפעל זכוכית
            <select
              className="rounded-md border border-slate-300 bg-white px-2 py-1"
              value={supplier?.id ?? ""}
              onChange={(e) => {
                const s = prod.glassSuppliers.find((x) => x.id === e.target.value);
                set(s ? { supplierId: s.id, supplierName: s.name } : { supplierId: undefined });
              }}
            >
              <option value="">{supplierOptions.length ? "בחירת מפעל…" : "אין מפעלים שמורים"}</option>
              {supplierOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {!supplier && <TextField className="w-full" value={order.supplierName} onCommit={(supplierName) => set({ supplierName })} placeholder="או שם המפעל" />}
          </label>
          <label className="grid gap-1">
            נדרש לאספקה עד
            <input
              type="date"
              className="rounded-md border border-slate-300 bg-white px-2 py-1"
              value={toDateInput(order.requiredBy)}
              onChange={(e) => set({ requiredBy: e.target.value ? new Date(`${e.target.value}T12:00:00`).getTime() : undefined })}
            />
          </label>
          <label className="grid gap-1">
            אספקה
            <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={order.delivery} onChange={(e) => set({ delivery: e.target.value as GlassOrder["delivery"] })}>
              <option value="delivery">הובלה לאתר / למפעל שלנו</option>
              <option value="pickup">איסוף עצמי</option>
            </select>
          </label>
          <label className="grid gap-1">
            כתובת לאספקה
            <TextField className="w-full" value={order.site} onCommit={(site) => set({ site })} placeholder="אתר / כתובת" />
          </label>
          <label className="grid gap-1">
            פרויקט / לקוח
            <TextField className="w-full" value={order.customerName} onCommit={(customerName) => set({ customerName })} />
          </label>
          <label className="grid gap-1">
            מספר הזמנה אצל המפעל
            <TextField className="w-full" value={order.supplierRef} onCommit={(supplierRef) => set({ supplierRef })} />
          </label>
          <label className="grid gap-1 sm:col-span-2">
            הערות למפעל
            <textarea
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm min-h-[38px]"
              defaultValue={order.notes}
              key={order.id}
              onBlur={(e) => e.target.value !== order.notes && set({ notes: e.target.value })}
            />
          </label>
        </div>
      </Section>

      <Section
        title="שורות הזכוכית"
        subtitle="מידות הזכוכית המוגמרת במ״מ (לא מידות החלון), הרכב מבחוץ פנימה. מחיר למ״ר: מחיר מוסכם בשורה, אחרת מחיר הספק להרכב הסדרה, אחרת מחירון הזכוכית."
        actions={
          <>
            {quote && (
              <button type="button" className="btn btn-ghost" onClick={refreshFromJob}>
                <RefreshCw className="w-4 h-4" aria-hidden />
                טעינה מחדש מהעבודה
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => setBulk((b) => (b ? null : order.lines[0]?.build ?? { outer: { thickness: "4", typeId: settings.defaultGlassTypeId } }))}>
              הרכב לכל השורות
            </button>
          </>
        }
      >
        {bulk && (
          <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 grid gap-2">
            <GlassBuildEditor value={bulk} types={settings.glassTypes} onChange={setBulk} />
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-primary py-1 text-xs"
                onClick={() => {
                  patch((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, build: bulk })) }));
                  setBulk(null);
                }}
              >
                <Check className="w-3.5 h-3.5" aria-hidden />
                החלה על כל {order.lines.length} השורות
              </button>
              <button type="button" className="btn btn-ghost py-1 text-xs" onClick={() => setBulk(null)}>
                ביטול
              </button>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1100px]">
            <thead>
              <tr className="text-xs text-slate-500 border-b">
                <th className="text-start py-1.5 px-1">פריט</th>
                <th className="text-start py-1.5 px-1">מיקום</th>
                <th className="text-start py-1.5 px-1">סדרה</th>
                <th className="text-end py-1.5 px-1">רוחב</th>
                <th className="text-end py-1.5 px-1">גובה</th>
                <th className="text-end py-1.5 px-1">כמות</th>
                <th className="text-start py-1.5 px-1">הרכב</th>
                <th className="text-end py-1.5 px-1">מ״ר</th>
                <th className="text-end py-1.5 px-1">₪/מ״ר</th>
                <th className="text-end py-1.5 px-1">סה״כ</th>
                <th className="text-start py-1.5 px-1">הערות</th>
                <th className="py-1.5 px-1" />
              </tr>
            </thead>
            <tbody>
              {order.lines.map((l) => {
                const area = lineAreaM2(l);
                const p = linePrice(l, settings);
                const issue = glazingIssue(l.series || undefined, l.build);
                const review = l.needsReview || !area;
                return [
                  <tr key={l.id} className={`border-b border-slate-100 ${review ? "bg-amber-50/60" : ""}`}>
                    <td className="py-1 px-1">
                      <TextField className="w-16" value={l.reference} onCommit={(reference) => setLine(l.id, { reference })} />
                    </td>
                    <td className="py-1 px-1">
                      <TextField className="w-24" value={l.location} onCommit={(location) => setLine(l.id, { location })} />
                    </td>
                    <td className="py-1 px-1">
                      <TextField className="w-16" value={l.series} onCommit={(series) => setLine(l.id, { series })} />
                    </td>
                    <td className="py-1 px-1 text-end">
                      <NumberField className="w-20" value={l.widthMm || null} onCommit={(v) => setLine(l.id, { widthMm: v ?? 0, needsReview: false })} ariaLabel="רוחב" />
                    </td>
                    <td className="py-1 px-1 text-end">
                      <NumberField className="w-20" value={l.heightMm || null} onCommit={(v) => setLine(l.id, { heightMm: v ?? 0, needsReview: false })} ariaLabel="גובה" />
                    </td>
                    <td className="py-1 px-1 text-end">
                      <NumberField className="w-14" value={l.qty} allowEmpty={false} onCommit={(v) => setLine(l.id, { qty: v ?? 1 })} ariaLabel="כמות" />
                    </td>
                    <td className="py-1 px-1">
                      <button
                        type="button"
                        className={`rounded border px-1.5 py-0.5 text-xs text-start max-w-[11rem] ${issue ? "border-rose-300 bg-rose-50" : "border-slate-300 bg-white hover:bg-slate-50"}`}
                        dir="ltr"
                        title={issue ?? buildText(l.build, types)}
                        aria-expanded={openBuild === l.id}
                        onClick={() => setOpenBuild((k) => (k === l.id ? null : l.id))}
                      >
                        {buildCode(l.build)}
                        <span className="text-slate-500">
                          {" "}
                          · {buildThicknessMm(l.build)} מ״מ
                          {[l.build.outer, l.build.inner].some((p) => p && p.typeId !== "clear") ? ` · ${types.get(l.build.outer.typeId)?.name ?? ""}` : ""}
                          {l.build.argon ? " · ארגון" : ""}
                        </span>
                      </button>
                    </td>
                    <td className="py-1 px-1 text-end tabular-nums">{area ? num2.format(area) : "—"}</td>
                    <td className="py-1 px-1 text-end">
                      <NumberField
                        className={`w-20 ${p.agreed ? "" : "text-slate-500"}`}
                        value={l.pricePerM2 ?? null}
                        placeholder={String(p.price)}
                        onCommit={(v) => setLine(l.id, { pricePerM2: v && v > 0 ? v : undefined })}
                        ariaLabel="מחיר למ״ר"
                      />
                    </td>
                    <td className="py-1 px-1 text-end tabular-nums" title={p.parts.join(" + ")}>
                      {area ? ils.format(area * p.price) : "—"}
                    </td>
                    <td className="py-1 px-1">
                      <TextField className="w-full min-w-[10rem]" value={l.notes} onCommit={(notes) => setLine(l.id, { notes })} />
                    </td>
                    <td className="py-1 px-1 whitespace-nowrap">
                      {!area ? (
                        <button type="button" className="btn btn-secondary py-0.5 px-2 text-xs" onClick={missing.open}>
                          השלמה
                        </button>
                      ) : (
                        review && <VerifyBadge />
                      )}
                      <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="הסרת שורה" onClick={() => patch((o) => ({ ...o, lines: o.lines.filter((x) => x.id !== l.id) }))}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>,
                  openBuild === l.id ? (
                    <tr key={`${l.id}-b`} className="border-b border-sky-100 bg-sky-50/40">
                      <td colSpan={12} className="px-2 py-2">
                        <GlassBuildEditor value={l.build} types={settings.glassTypes} onChange={(build) => setLine(l.id, { build })} />
                        <div className="text-xs text-slate-600 mt-1">{buildText(l.build, types)}</div>
                        {issue && <div className="text-xs text-rose-700 mt-0.5">{issue}</div>}
                        <div className="text-xs text-slate-500 mt-0.5">מחיר: {p.parts.join(" + ")}</div>
                      </td>
                    </tr>
                  ) : null,
                ];
              })}
            </tbody>
          </table>
        </div>
        <div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              patch((o) => ({
                ...o,
                lines: [
                  ...o.lines,
                  {
                    id: newId(),
                    reference: String(o.lines.length + 1),
                    location: "",
                    series: "",
                    openingLabel: "",
                    widthMm: 0,
                    heightMm: 0,
                    qty: 1,
                    build: o.lines[o.lines.length - 1]?.build ?? { outer: { thickness: "4", typeId: settings.defaultGlassTypeId } },
                    notes: "",
                  },
                ],
              }))
            }
          >
            <Plus className="w-4 h-4" aria-hidden />
            שורת זכוכית
          </button>
        </div>
      </Section>

      <Section title="סיכום לפי הרכב" subtitle="כך המפעל רואה כל סוג זכוכית פעם אחת">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1 px-1">הרכב</th>
              <th className="text-end py-1 px-1">עובי</th>
              <th className="text-end py-1 px-1">יחידות</th>
              <th className="text-end py-1 px-1">מ״ר</th>
            </tr>
          </thead>
          <tbody>
            {byBuild.map((b) => (
              <tr key={b.text} className="border-b border-slate-100">
                <td className="py-1 px-1">{b.text}</td>
                <td className="py-1 px-1 text-end tabular-nums">{b.thickness}</td>
                <td className="py-1 px-1 text-end tabular-nums">{b.units}</td>
                <td className="py-1 px-1 text-end tabular-nums">{num2.format(b.area)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section
        title="נוסח לשליחה"
        subtitle="נשלח עם ה-PDF בוואטסאפ; אפשר גם להעתיק לדוא״ל"
        actions={
          <button type="button" className="btn btn-secondary" onClick={copyMessage}>
            <ClipboardCopy className="w-4 h-4" aria-hidden />
            העתקה
          </button>
        }
      >
        <pre className="whitespace-pre-wrap text-sm bg-slate-50 rounded-lg border border-slate-200 p-3 font-sans">{message}</pre>
        <div className="flex flex-wrap gap-2">
          {order.status === "draft" && (
            <button type="button" className="btn btn-secondary" onClick={() => setStatus("sent")}>
              <Truck className="w-4 h-4" aria-hidden />
              סימון כנשלחה
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="btn btn-ghost text-rose-600" onClick={remove}>
            <Trash2 className="w-4 h-4" aria-hidden />
            מחיקת ההזמנה
          </button>
        </div>
      </Section>
    </div>
  );
}

function Kpi({ label, value, tone, note }: { label: string; value: string; tone?: "warn"; note?: string }) {
  return (
    <div className="card p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone === "warn" ? "text-amber-700" : ""}`}>{value}</div>
      {note && <div className="text-[11px] text-slate-400">{note}</div>}
    </div>
  );
}
