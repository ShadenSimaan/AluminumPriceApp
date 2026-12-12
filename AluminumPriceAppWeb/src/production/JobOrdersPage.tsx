// הזמנת פרופילים / פרזול ואביזרים / מנועים, and חיתוך פרופילים — job pages apart from the costing page. Choose a
// customer, open a job, edit and export (PDF / Excel); "הגדרות" holds the prices and data each page uses
// (aluminium per kg and every makat / hardware rules and accessory prices / the motor price list / cutting settings).
import { useMemo, useState } from "react";
import { ArrowRight, ChevronLeft, Factory, Hammer, Package, Scissors, Settings2, SquareDashed, Zap } from "lucide-react";
import type { AppState, Quote } from "../types";
import { customerName, quoteDisplayNumber, quoteStatus, statusLabel, STATUS_STYLES } from "../quote/status";
import { effectiveCatalog, newProject } from "./catalog";
import { computeProject, quoteLike, type ProjectCosting } from "./compute";
import { CustomerPicker } from "./CustomerPicker";
import { jobsFor, useCustomerJobs } from "./customerJobs";
import { CuttingSettingsFields, HardwareRules, KgPrices } from "./CostCatalogPage";
import { AccessoriesManager } from "./AccessoriesManager";
import { ProfilesManager } from "./ProfilesManager";
import { CuttingView } from "./CuttingView";
import { MotorOrderTab } from "./MotorOrderTab";
import { motorOrderRows, motorOrderTotal } from "./motorOrder";
import ShutterMotorPanel from "../quote/ShutterMotorPanel";
import type { ShutterMotorSettings } from "../quote/shutterMotors";
import { HardwareOrderTab } from "./HardwareOrderTab";
import { ProfileOrderTab } from "./ProfileOrderTab";
import { PreframeOrderTab } from "./PreframeOrderTab";
import { preframeOrderSummary } from "./preframeOrder";
import { DEFAULT_COMPANY_NAME, normalizeWhatsappPhone, sendPdfOnWhatsapp, whatsappSentMessage } from "../share/whatsapp";
import { profileOrderRows, rowKg } from "./profileOrder";
import { jobFolderName, productionFilename, saveCsv, saveProductionPdf } from "./exports";
import { ils, num1 } from "./format";
import type { CostingSettings, ProductionState, ProjectRecord, SupplierKind } from "./types";
import type { ProjectDocContext } from "./pdf/productionPdfs";
import type { OrderKind } from "./ProductionPage";
import { JOB_SWITCHES } from "./jobSwitches";
import { Collapsible, VerifyBadge } from "./ui";
import { SupplierContactsEditor } from "./SupplierContactsEditor";
import { findSupplier, missingSupplierNames, newOrderSupplier, supplierOrderMessage, suppliersOf } from "./supplierContacts";

export type JobOrderKind = "profiles" | "hardware" | "motors" | "preframes" | "cutting";

export type JobOrdersPageProps = {
  kind: JobOrderKind;
  state: AppState;
  quoteId?: string;
  onSelectQuote: (id: string | undefined) => void;
  settingsOpen: boolean;
  onSettingsOpen: (open: boolean) => void;
  onUpdateProduction: (fn: (p: ProductionState) => ProductionState) => void;
  onUpdateMotors: (m: ShutterMotorSettings) => void;
  onOpenProduction: (quoteId: string) => void;
  /** Opens the same job on another order page. */
  onOpenOrders: (kind: OrderKind, quoteId: string) => void;
  showToast: (message: string, variant?: "success" | "error" | "info") => void;
  /** Customer chosen on their card: their jobs are listed first. */
  initialCustomerId?: string;
};

const TEXT: Record<JobOrderKind, { title: string; intro: string; settings: string; icon: typeof Package }> = {
  profiles: {
    title: "הזמנת פרופילים",
    intro: "בוחרים לקוח ופותחים עבודה: מוטות שלמים לכל מק״ט לפי מיטוב החיתוך, מחולקים לפי ספק (קליל / אלומיל), עם שרטוט כל פרופיל. אפשר לערוך כמויות ולהפיק PDF לכל ספק.",
    settings: "הגדרות פרופילים",
    icon: Package,
  },
  hardware: {
    title: "הזמנת פרזול ואביזרים",
    intro: "בוחרים לקוח ופותחים עבודה: הפרזול והאביזרים לפי כללי הסדרה וסוג הפתיחה של כל פריט, מסודרים לפי ספק וקבוצה עם תמונות. אפשר לערוך כמויות ומחירים ולהפיק PDF.",
    settings: "הגדרות פרזול",
    icon: Hammer,
  },
  motors: {
    title: "הזמנת מנועים",
    intro: "בוחרים לקוח ופותחים עבודה: מנוע לכל תריס חשמלי לפי משקלו (רוחב × גובה × ק״ג למ״ר), עם צד יציאת הכבל ושליטה. מפיקים PDF להזמנה מהמפעל (Open Art).",
    settings: "מחירון מנועים",
    icon: Zap,
  },
  preframes: {
    title: "הזמנת פריקסטים ומשקופי עיוור",
    intro: "בוחרים לקוח ופותחים עבודה: פריקסטים (רוחב, גובה וסף תחתון, או ייבוא מ-Excel) ומשקופי עיוור (חלון וארגז, מחובר, סף, עוגן — עם שרטוט וחתכי פרופיל). מפיקים PDF לספק ושולחים לו בוואטסאפ.",
    settings: "ספקים",
    icon: SquareDashed,
  },
  cutting: {
    title: "חיתוך פרופילים",
    intro: "בוחרים לקוח ופותחים עבודה: תכנית חיתוך לכל מק״ט עם שרטוט הפרופיל, מוטות מצוירים בקנה מידה עם אורך ומספר פריט לכל חלק, ושאריות. מפיקים רשימת חיתוך PDF לסדנה.",
    settings: "הגדרות חיתוך",
    icon: Scissors,
  },
};

export default function JobOrdersPage(props: JobOrdersPageProps) {
  const { kind, state, quoteId, onSelectQuote, settingsOpen, onSettingsOpen, onUpdateProduction } = props;
  const quote = state.quotes.find((q) => q.id === quoteId);
  // Kept here so the chosen customer stays chosen after opening one of their jobs and coming back.
  const [customerId, setCustomerId] = useState<string | null>(props.initialCustomerId ?? null);

  if (settingsOpen) return <OrderSettings kind={kind} state={state} onUpdateProduction={onUpdateProduction} onUpdateMotors={props.onUpdateMotors} onBack={() => onSettingsOpen(false)} />;
  if (quote) return <JobView {...props} quote={quote} onBack={() => onSelectQuote(undefined)} />;
  return <JobsHome kind={kind} state={state} customerId={customerId} onCustomer={setCustomerId} onOpen={(id) => onSelectQuote(id)} onOpenSettings={() => onSettingsOpen(true)} />;
}

/** The job's costing (as on the production page) and an updater for its project record. */
function useJob(state: AppState, quote: Quote, onUpdateProduction: JobOrdersPageProps["onUpdateProduction"]) {
  const settings = state.production.settings;
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const project: ProjectRecord = state.production.projects[quote.id] ?? newProject(quote.id, settings);
  const costing = useMemo(
    () => computeProject(quoteLike(quote), project, settings, catalog, state.profiles, state.shutterMotors),
    [quote, project, settings, catalog, state.profiles, state.shutterMotors]
  );
  const updateProject = (fn: (p: ProjectRecord) => ProjectRecord) =>
    onUpdateProduction((prod) => {
      const existing = prod.projects[quote.id] ?? newProject(quote.id, prod.settings);
      return { ...prod, projects: { ...prod.projects, [quote.id]: { ...fn(existing), updatedAt: Date.now() } } };
    });
  return { settings, project, costing, updateProject };
}

function jobSummary(kind: JobOrderKind, costing: ProjectCosting, project: ProjectRecord, quote: Quote, motors: ShutterMotorSettings): { text: string; empty: boolean } {
  if (kind === "motors") {
    const rows = motorOrderRows(quote.items, motors, project.motorEdits);
    const qty = rows.reduce((s, r) => s + r.qty, 0);
    const over = rows.filter((r) => r.overLimit).length;
    return { text: `${qty} מנועים · ${ils.format(motorOrderTotal(rows))}${over ? ` · ${over} לתמחור ידני` : ""}`, empty: !rows.length };
  }
  if (kind === "preframes") {
    const t = preframeOrderSummary(project.preframes);
    return { text: t.text, empty: !t.pieces };
  }
  if (kind === "cutting") {
    const bars = costing.groups.reduce((s, g) => s + g.plan.bars.length, 0);
    const purchased = costing.groups.reduce((s, g) => s + g.plan.purchasedMm, 0);
    const net = costing.groups.reduce((s, g) => s + g.plan.netMm, 0);
    return { text: `${costing.groups.length} מק״טים · ${bars} מוטות · ניצולת ${purchased ? num1.format((net / purchased) * 100) : "—"}%`, empty: !costing.groups.length };
  }
  if (kind === "profiles") {
    const rows = profileOrderRows(costing, project);
    const bars = rows.reduce((s, r) => s + r.bars, 0);
    const kg = rows.reduce((s, r) => s + rowKg(r), 0);
    return { text: `${rows.length} מק״טים · ${bars} מוטות · ${num1.format(kg)} ק״ג`, empty: !rows.length };
  }
  const total = costing.hardware.reduce((s, h) => s + h.qty * h.unitPrice, 0);
  return { text: `${costing.hardware.length} פריטים · ${ils.format(total)}`, empty: !costing.hardware.length };
}

// ---------------------------------------------------------------- Home: customers → jobs

function JobsHome({
  kind,
  state,
  customerId,
  onCustomer,
  onOpen,
  onOpenSettings,
}: {
  kind: JobOrderKind;
  state: AppState;
  customerId: string | null;
  onCustomer: (id: string | null) => void;
  onOpen: (quoteId: string) => void;
  onOpenSettings: () => void;
}) {
  const t = TEXT[kind];
  const customers = useCustomerJobs(state);
  const selected = customers.find((c) => c.id === customerId);
  const jobs = jobsFor(state, selected);
  return (
    <section className="card p-4 sm:p-5 grid gap-3 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">{t.title}</h2>
          <p className="text-sm text-slate-500">{t.intro}</p>
        </div>
        {t.settings && (
          <button type="button" className="btn btn-secondary" onClick={onOpenSettings}>
            <Settings2 className="w-4 h-4" aria-hidden />
            {t.settings}
          </button>
        )}
      </div>
      <CustomerPicker customers={customers} selectedId={customerId} onSelect={onCustomer} />
      <h3 className="font-semibold">{selected ? `העבודות של ${selected.name}` : "עבודות שאושרו"}</h3>
      {jobs.length === 0 ? (
        <div className="text-sm text-slate-500 py-4 text-center">
          {selected ? "ללקוח זה אין הצעות שמורות." : "אין עבודות שאושרו. בחרו לקוח למעלה כדי לראות את כל ההצעות שלו, או סמנו הצעה כ״אושרה״."}
        </div>
      ) : (
        <ul className="grid gap-1.5">
          {jobs.map((q) => (
            <JobRow key={q.id} kind={kind} q={q} state={state} onOpen={() => onOpen(q.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function JobRow({ kind, q, state, onOpen }: { kind: JobOrderKind; q: Quote; state: AppState; onOpen: () => void }) {
  const settings = state.production.settings;
  const summary = useMemo(() => {
    const project = state.production.projects[q.id] ?? newProject(q.id, settings);
    return jobSummary(kind, computeProject(quoteLike(q), project, settings, effectiveCatalog(settings), state.profiles, state.shutterMotors), project, q, state.shutterMotors);
  }, [kind, q, state.production.projects, settings, state.profiles, state.shutterMotors]);
  const st = quoteStatus(q);
  return (
    <li>
      <button type="button" onClick={onOpen} className="w-full rounded-lg border border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/50 px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-start">
        <span className="font-semibold tabular-nums">{quoteDisplayNumber(q)}</span>
        <span className="font-medium">{customerName(state.customers, q.customerId)}</span>
        <span className={`text-xs border rounded-full px-2 whitespace-nowrap ${STATUS_STYLES[st]}`}>{statusLabel(st, q.documentType)}</span>
        <span className={`text-xs ${summary.empty ? "text-slate-400" : "text-slate-500"}`}>
          {summary.empty ? (kind === "motors" ? "אין מנועים (לא סומנה תוספת מנוע)" : kind === "preframes" ? "עדיין לא הוזנו פריקסטים או משקופי עיוור" : kind === "cutting" ? "אין חלקים לחיתוך (חסרות תבניות או מידות)" : "אין פריטים להזמנה (חסרות תבניות או מידות)") : summary.text}
        </span>
        <span className="flex-1" />
        <span className="text-sm text-sky-700 inline-flex items-center gap-1">
          {kind === "cutting" ? "פתיחת תכנית החיתוך" : "פתיחת ההזמנה"}
          <ChevronLeft className="w-4 h-4" aria-hidden />
        </span>
      </button>
    </li>
  );
}

// ---------------------------------------------------------------- One job's order

function JobView({ kind, state, quote, onBack, onUpdateProduction, onOpenProduction, onOpenOrders, onSettingsOpen, showToast }: JobOrdersPageProps & { quote: Quote; onBack: () => void }) {
  const { settings, project, costing, updateProject } = useJob(state, quote, onUpdateProduction);
  const customer = customerName(state.customers, quote.customerId);
  const quoteLabel = `הצעה מס׳ ${quoteDisplayNumber(quote)}`;
  const docCtx = (supplierName?: string): ProjectDocContext => ({ customerName: customer, quoteLabel, dateMs: Date.now(), supplierName });

  /** `supplier` names the folder for supplier orders; without one the file goes to the job's folder. */
  async function savePdf(bytes: Uint8Array, docKind: "profile_order" | "hardware_order" | "motor_order" | "preframe_order" | "cutting_list", name: string, supplier?: string) {
    const group = supplier?.trim() || jobFolderName(quoteDisplayNumber(quote), customer);
    const res = await saveProductionPdf(bytes, docKind, name, state.pdfSaveFolder, group);
    if (res.success) showToast(`נשמר: ${res.savedPath}`, "success");
    else showToast(`שגיאה בשמירה: ${res.error}`, "error");
  }
  const fail = (e: unknown) => {
    console.error(e);
    showToast(`שגיאה ביצירת המסמך: ${e instanceof Error ? e.message : String(e)}`, "error");
  };

  async function exportProfileOrder(supplier: string, withPrices: boolean) {
    try {
      const m = await import("./pdf/productionPdfs");
      const rows = profileOrderRows(costing, project, settings.kgPriceBySeries).filter((r) => r.supplier === supplier);
      const bytes = await m.buildProfileOrderPdf(rows, { ...docCtx(supplier), notes: project.profileNotes, color: project.profileColor }, { withPrices });
      const name = productionFilename("profile_order", `${supplier} ${customer}`, quoteDisplayNumber(quote), "pdf");
      await savePdf(bytes, "profile_order", withPrices ? name.replace(".pdf", " (עם מחירים).pdf") : name, supplier);
    } catch (e) {
      fail(e);
    }
  }
  async function exportProfileCsv(supplier: string | null) {
    const m = await import("./pdf/productionPdfs");
    const rows = profileOrderRows(costing, project, settings.kgPriceBySeries).filter((r) => !supplier || r.supplier === supplier);
    if (await saveCsv(m.profileOrderCsv(rows, true), productionFilename("profile_order", `${supplier ?? ""} ${customer}`.trim(), quoteDisplayNumber(quote), "csv")))
      showToast("קובץ Excel (CSV) נשמר", "success");
  }
  async function exportHardwarePdf(withPrices: boolean) {
    try {
      const m = await import("./pdf/productionPdfs");
      const bytes = await m.buildHardwareOrderPdf(costing.hardware, docCtx(project.hardwareSupplier), { withPrices });
      const name = productionFilename("hardware_order", customer, quoteDisplayNumber(quote), "pdf");
      await savePdf(bytes, "hardware_order", withPrices ? name.replace(".pdf", " (עם מחירים).pdf") : name, project.hardwareSupplier);
    } catch (e) {
      fail(e);
    }
  }
  async function exportHardwareCsv(withPrices: boolean) {
    const m = await import("./pdf/productionPdfs");
    if (await saveCsv(m.hardwareOrderCsv(costing.hardware, withPrices), productionFilename("hardware_order", customer, quoteDisplayNumber(quote), "csv")))
      showToast("קובץ Excel (CSV) נשמר", "success");
  }

  async function exportMotorPdf(withPrices: boolean) {
    try {
      const m = await import("./pdf/productionPdfs");
      const motors = state.shutterMotors;
      const rows = motorOrderRows(quote.items, motors, project.motorEdits);
      const bytes = await m.buildMotorOrderPdf(rows, { ...docCtx(motors.supplier), notes: project.motorNotes }, {
        withPrices,
        kgPerM2: motors.kgPerM2,
        supplierPhone: motors.supplierPhone,
        supplierEmail: motors.supplierEmail,
      });
      const name = productionFilename("motor_order", customer, quoteDisplayNumber(quote), "pdf");
      await savePdf(bytes, "motor_order", withPrices ? name.replace(".pdf", " (עם מחירים).pdf") : name, motors.supplier);
    } catch (e) {
      fail(e);
    }
  }
  async function exportMotorCsv(withPrices: boolean) {
    const m = await import("./pdf/productionPdfs");
    const rows = motorOrderRows(quote.items, state.shutterMotors, project.motorEdits);
    if (await saveCsv(m.motorOrderCsv(rows, withPrices), productionFilename("motor_order", customer, quoteDisplayNumber(quote), "csv"))) showToast("קובץ Excel (CSV) נשמר", "success");
  }
  async function exportPreframePdf(withPrices: boolean) {
    try {
      const m = await import("./pdf/productionPdfs");
      const bytes = await m.buildPreframeOrderPdf(project.preframes, docCtx(project.preframes.supplier), { withPrices });
      const name = productionFilename("preframe_order", customer, quoteDisplayNumber(quote), "pdf");
      await savePdf(bytes, "preframe_order", withPrices ? name.replace(".pdf", " (עם מחירים).pdf") : name, project.preframes.supplier || undefined);
    } catch (e) {
      fail(e);
    }
  }
  async function printPreframePdf() {
    try {
      const m = await import("./pdf/productionPdfs");
      const { printPdfBytes } = await import("../pdfExporter");
      const bytes = await m.buildPreframeOrderPdf(project.preframes, docCtx(project.preframes.supplier), { withPrices: false });
      const res = await printPdfBytes(bytes.slice().buffer, productionFilename("preframe_order", customer, quoteDisplayNumber(quote), "pdf"));
      if (!res.success) showToast(`שגיאה בהדפסה: ${res.error}`, "error");
    } catch (e) {
      fail(e);
    }
  }
  const companyName = state.rfqSettings?.companyDefaults?.name || DEFAULT_COMPANY_NAME;

  /** Builds the supplier PDF and opens WhatsApp to the supplier's phone with the order message; with no phone, shares the PDF. */
  async function sendToSupplier(args: {
    orderLabel: string;
    supplierName: string;
    phone: string | undefined;
    contact?: string;
    /** Where the phone is set, for the "no phone" message. */
    whereToSet: string;
    summary: string;
    filename: string;
    build: () => Promise<Uint8Array>;
  }) {
    const phone = normalizeWhatsappPhone(args.phone);
    const badPhone = !phone && !!args.phone?.trim();
    try {
      const bytes = await args.build();
      const message = supplierOrderMessage({ greet: args.contact || args.supplierName, orderLabel: args.orderLabel, customerName: customer, quoteLabel, summary: args.summary, companyName });
      const res = await sendPdfOnWhatsapp({ bytes, filename: args.filename, phone, message });
      if (res.success) showToast((badPhone ? `מספר הטלפון לא תקין (תקנו ב${args.whereToSet}) — ` : "") + whatsappSentMessage(res), "success");
      else showToast(res.error, "error");
    } catch (e) {
      fail(e);
    }
  }

  async function sendProfilesWhatsapp(supplier: string) {
    const rows = profileOrderRows(costing, project, settings.kgPriceBySeries).filter((r) => r.supplier === supplier);
    const contact = findSupplier(state.production.orderSuppliers, "profiles", supplier);
    const bars = rows.reduce((s, r) => s + r.bars, 0);
    const kg = rows.reduce((s, r) => s + rowKg(r), 0);
    await sendToSupplier({
      orderLabel: "הזמנת פרופילים",
      supplierName: supplier,
      phone: contact?.phone,
      contact: contact?.contact,
      whereToSet: "הגדרות פרופילים ← ספקים",
      summary: `${rows.length} מק״טים, ${bars} מוטות, ${num1.format(kg)} ק״ג${project.profileColor.trim() ? `, צבע ${project.profileColor.trim()}` : ""}`,
      filename: productionFilename("profile_order", `${supplier} ${customer}`, quoteDisplayNumber(quote), "pdf"),
      build: async () => (await import("./pdf/productionPdfs")).buildProfileOrderPdf(rows, { ...docCtx(supplier), notes: project.profileNotes, color: project.profileColor }, { withPrices: false }),
    });
  }

  async function sendHardwareWhatsapp() {
    const contact = findSupplier(state.production.orderSuppliers, "hardware", project.hardwareSupplier);
    const name = project.hardwareSupplier.trim() || contact?.name || "";
    await sendToSupplier({
      orderLabel: "הזמנת פרזול ואביזרים",
      supplierName: name,
      phone: contact?.phone,
      contact: contact?.contact,
      whereToSet: "הגדרות פרזול ← ספקים",
      summary: `${costing.hardware.length} פריטים`,
      filename: productionFilename("hardware_order", customer, quoteDisplayNumber(quote), "pdf"),
      build: async () => (await import("./pdf/productionPdfs")).buildHardwareOrderPdf(costing.hardware, docCtx(name), { withPrices: false }),
    });
  }

  async function sendMotorsWhatsapp() {
    const motors = state.shutterMotors;
    const rows = motorOrderRows(quote.items, motors, project.motorEdits);
    await sendToSupplier({
      orderLabel: "הזמנת מנועים",
      supplierName: motors.supplier,
      phone: motors.supplierPhone,
      whereToSet: "מחירון מנועים (טלפון הספק)",
      summary: `${rows.reduce((s, r) => s + r.qty, 0)} מנועים`,
      filename: productionFilename("motor_order", customer, quoteDisplayNumber(quote), "pdf"),
      build: async () =>
        (await import("./pdf/productionPdfs")).buildMotorOrderPdf(rows, { ...docCtx(motors.supplier), notes: project.motorNotes }, {
          withPrices: false,
          kgPerM2: motors.kgPerM2,
          supplierPhone: motors.supplierPhone,
          supplierEmail: motors.supplierEmail,
        }),
    });
  }

  async function sendPreframeWhatsapp() {
    const order = project.preframes;
    const contact = findSupplier(state.production.orderSuppliers, "preframes", order.supplier);
    const t = preframeOrderSummary(order);
    const { preframeOrderTitle } = await import("./pdf/productionPdfs");
    await sendToSupplier({
      orderLabel: preframeOrderTitle(order),
      supplierName: order.supplier.trim() || contact?.name || "",
      // orders made before the supplier list kept the phone on the order
      phone: contact?.phone || order.supplierPhone,
      contact: contact?.contact,
      whereToSet: "ספקים",
      summary: `${t.text}${order.material.trim() ? `, ${order.material.trim()}` : ""}`,
      filename: productionFilename("preframe_order", customer, quoteDisplayNumber(quote), "pdf"),
      build: async () => (await import("./pdf/productionPdfs")).buildPreframeOrderPdf(order, docCtx(order.supplier || contact?.name), { withPrices: false }),
    });
  }
  async function exportPreframeCsv(withPrices: boolean) {
    const m = await import("./pdf/productionPdfs");
    if (await saveCsv(m.preframeOrderCsv(project.preframes, withPrices), productionFilename("preframe_order", customer, quoteDisplayNumber(quote), "csv"))) showToast("קובץ Excel (CSV) נשמר", "success");
  }
  async function exportCuttingPdf() {
    try {
      const m = await import("./pdf/productionPdfs");
      const bytes = await m.buildCuttingPdf(costing, docCtx(), settings.cutting);
      await savePdf(bytes, "cutting_list", productionFilename("cutting_list", customer, quoteDisplayNumber(quote), "pdf"));
    } catch (e) {
      fail(e);
    }
  }


  return (
    <div className="grid gap-4 w-full min-w-0">
      <div className="quote-toolbar lg:sticky lg:top-0 z-30 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="btn btn-ghost px-2" onClick={onBack} aria-label="חזרה לרשימת העבודות">
          <ArrowRight className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1 basis-[12rem]">
          <div className="text-xs text-slate-500">{TEXT[kind].title}</div>
          <div className="text-lg font-semibold leading-snug break-words">
            {quoteDisplayNumber(quote)} · {customer}
          </div>
        </div>
        <nav className="order-last basis-full min-w-0 max-w-full xl:order-none xl:basis-auto flex rounded-lg border border-slate-200 overflow-x-auto no-scrollbar text-sm" aria-label="הזמנות לעבודה זו">
          {JOB_SWITCHES.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-current={key === kind ? "page" : undefined}
              onClick={() => key !== kind && onOpenOrders(key, quote.id)}
              className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 ${key === kind ? "bg-sky-600 text-white" : "bg-white hover:bg-sky-50 text-slate-700"}`}
            >
              <Icon className="w-4 h-4" aria-hidden />
              {label}
            </button>
          ))}
        </nav>
        <button type="button" className="btn btn-ghost" onClick={() => onOpenProduction(quote.id)} title="ייצור ועלויות של העבודה">
          <Factory className="w-4 h-4" aria-hidden />
          ייצור ועלויות
        </button>
        {TEXT[kind].settings && (
          <button type="button" className="btn btn-secondary" onClick={() => onSettingsOpen(true)} title={TEXT[kind].settings}>
            <Settings2 className="w-4 h-4" aria-hidden />
            {TEXT[kind].settings}
          </button>
        )}
      </div>

      {kind === "profiles" ? (
        <ProfileOrderTab costing={costing} project={project} settings={settings} updateProject={updateProject} onExportPdf={exportProfileOrder} onExportCsv={exportProfileCsv} onSendWhatsapp={sendProfilesWhatsapp} phoneFor={(name) => findSupplier(state.production.orderSuppliers, "profiles", name)?.phone} />
      ) : kind === "motors" ? (
        <MotorOrderTab
          quote={quote}
          project={project}
          motors={state.shutterMotors}
          updateProject={updateProject}
          onExportPdf={exportMotorPdf}
          onExportCsv={exportMotorCsv}
          onSendWhatsapp={sendMotorsWhatsapp}
          onOpenSettings={() => onSettingsOpen(true)}
        />
      ) : kind === "preframes" ? (
        <PreframeOrderTab
          items={quote.items}
          project={project}
          unit={state.dimensionUnit ?? "cm"}
          updateProject={updateProject}
          onExportPdf={exportPreframePdf}
          onPrintPdf={printPreframePdf}
          onExportCsv={exportPreframeCsv}
          onSendWhatsapp={sendPreframeWhatsapp}
          suppliers={suppliersOf(state.production.orderSuppliers, "preframes")}
          onOpenSettings={() => onSettingsOpen(true)}
        />
      ) : kind === "cutting" ? (
        <CuttingView costing={costing} settings={settings} onExport={exportCuttingPdf} onOpenSettings={() => onSettingsOpen(true)} />
      ) : (
        <HardwareOrderTab
          costing={costing}
          project={project}
          updateProject={updateProject}
          onExportPdf={exportHardwarePdf}
          onExportCsv={exportHardwareCsv}
          onSendWhatsapp={sendHardwareWhatsapp}
          supplierNames={suppliersOf(state.production.orderSuppliers, "hardware").map((x) => x.name).filter((n) => n.trim())}
          supplierPhone={findSupplier(state.production.orderSuppliers, "hardware", project.hardwareSupplier)?.phone}
          onOpenSettings={() => onSettingsOpen(true)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Settings

function OrderSettings({
  kind,
  state,
  onUpdateProduction,
  onUpdateMotors,
  onBack,
}: {
  kind: JobOrderKind;
  state: AppState;
  onUpdateProduction: JobOrdersPageProps["onUpdateProduction"];
  onUpdateMotors: JobOrdersPageProps["onUpdateMotors"];
  onBack: () => void;
}) {
  const s = state.production.settings;
  const set = (fn: (s: CostingSettings) => CostingSettings) => onUpdateProduction((p) => ({ ...p, settings: fn(p.settings) }));
  const catalog = useMemo(() => effectiveCatalog(s), [s]);
  const t = TEXT[kind];
  const missingKg = catalog.series.filter((x) => s.kgPriceBySeries[x] == null);
  const prod = state.production;
  const supplierKind: SupplierKind | null = kind === "profiles" || kind === "hardware" || kind === "preframes" ? kind : null;
  const projects = Object.values(prod.projects);
  const usedNames =
    kind === "profiles"
      ? [...catalog.profiles.values()].map((p) => p.supplier)
      : kind === "hardware"
      ? [...projects.map((p) => p.hardwareSupplier), ...catalog.accessories.map((a) => a.supplier)]
      : projects.map((p) => p.preframes.supplier);
  const suppliersSection = supplierKind && (
    <Collapsible
      title="ספקים ואנשי קשר"
      subtitle="לאן נשלחת ההזמנה: שם הספק, טלפון לוואטסאפ, איש קשר ודוא״ל. ההזמנה מוצאת את הספק לפי השם."
      defaultOpen
    >
      <SupplierContactsEditor
        suppliers={suppliersOf(prod.orderSuppliers, supplierKind)}
        onChange={(list) => onUpdateProduction((p) => ({ ...p, orderSuppliers: [...p.orderSuppliers.filter((x) => x.kind !== supplierKind), ...list] }))}
        makeNew={(name) => ({
          ...newOrderSupplier(supplierKind, name),
          // a phone typed on a pre-frame order before suppliers moved here
          phone: (supplierKind === "preframes" && name && projects.find((p) => p.preframes.supplier.trim() === name && p.preframes.supplierPhone.trim())?.preframes.supplierPhone) || "",
        })}
        addLabel="ספק חדש"
        suggestions={missingSupplierNames(prod.orderSuppliers, supplierKind, usedNames)}
      />
    </Collapsible>
  );
  return (
    <div className="grid gap-3 w-full min-w-0">
      <div className="quote-toolbar lg:sticky lg:top-0 z-30 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="btn btn-ghost px-2" onClick={onBack} aria-label="חזרה">
          <ArrowRight className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">{t.title}</div>
          <div className="text-lg font-semibold">{t.settings}</div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          {kind === "cutting" ? "חזרה לעבודות" : "חזרה להזמנות"}
        </button>
      </div>
      <p className="text-sm text-slate-500 px-1">
        {kind === "profiles"
          ? "מחירי הקנייה של האלומיניום (לק״ג, לפני מע״מ) ונתוני כל מק״ט — משקל למטר, אורך מוט ושרטוט. ההזמנה והעלויות מחושבות מכאן. פנימי בלבד."
          : kind === "motors"
          ? "מחירון המנועים של הספק לפי כושר הרמה (לפני מע״מ), משקל התריס לכל מ״ר, התוספת למנוע במחיר ללקוח, והוספת מנוע אוטומטית לפריט עם תריס. תוספות המנוע בהצעה, העלויות וההזמנה מחושבות מכאן."
          : kind === "preframes"
          ? "ספקי הפריקסטים: שם, טלפון לוואטסאפ ואיש קשר. בהזמנה בוחרים ספק, וה-PDF נשלח אליו בלחיצה."
          : kind === "cutting"
          ? "הגדרות מיטוב החיתוך: אורך המוט, עובי המסור, חיתוך הקצוות והשארית הקצרה ביותר שנשמרת לשימוש."
          : "איזה פרזול ואביזרים נדרשים לכל סדרה וסוג פתיחה ובאיזו כמות, ומחיר הקנייה של כל מק״ט (לפני מע״מ). ההזמנה והעלויות מחושבות מכאן. פנימי בלבד."}
      </p>
      {kind === "motors" ? (
        <ShutterMotorPanel value={state.shutterMotors} onChange={onUpdateMotors} />
      ) : kind === "preframes" ? (
        suppliersSection
      ) : kind === "cutting" ? (
        <Collapsible title="הגדרות חיתוך" subtitle="אורך מוט, עובי מסור, חיתוך קצוות ושאריות" defaultOpen>
          <CuttingSettingsFields s={s} set={set} />
        </Collapsible>
      ) : kind === "profiles" ? (
        <>
          {suppliersSection}
          <Collapsible title="אלומיניום — מחיר לק״ג לפי סדרה" subtitle="מחיר רכישה לק״ג לפני מע״מ" defaultOpen badge={missingKg.length ? <VerifyBadge>{missingKg.length} סדרות ללא מחיר</VerifyBadge> : undefined}>
            <KgPrices s={s} set={set} series={catalog.series} />
          </Collapsible>
          <Collapsible title="פרופילים (מק״טים)" subtitle={`${catalog.profiles.size} פרופילים ב-${catalog.series.length} סדרות — לפי סדרה וחלון/דלת, עם תמונה, משקל, אורך מוט והערות`} defaultOpen>
            <ProfilesManager s={s} set={set} catalog={catalog} />
          </Collapsible>
        </>
      ) : (
        <>
          {suppliersSection}
          <Collapsible
            title="כללי פרזול ואביזרים לפי סדרה"
            subtitle="לכל סדרה וסוג פתיחה: איזה מק״ט, כמה לכנף / לפריט / למטר"
            defaultOpen
            badge={s.hardwareRules.some((r) => !r.verified) ? <VerifyBadge>כמויות לאימות</VerifyBadge> : undefined}
          >
            <HardwareRules s={s} set={set} accessories={catalog.accessories} series={catalog.series} />
          </Collapsible>
          <Collapsible title="מחירון אביזרים" subtitle={`${catalog.accessories.length} פריטים — לפי סדרה וסוג חלון/דלת, עם תמונה, מחיר, יחידה וכללי פרזול`} defaultOpen>
            <AccessoriesManager s={s} set={set} catalog={catalog} />
          </Collapsible>
        </>
      )}
    </div>
  );
}
