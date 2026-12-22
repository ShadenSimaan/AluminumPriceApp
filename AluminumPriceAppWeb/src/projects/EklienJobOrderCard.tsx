// "שליחת כל העבודה ל-EKLIEN" — on the supplier-request section of a confirmed EKLIEN job: every window as agreed
// with the customer, the amount we pay EKLIEN (supplier prices, never the customer's), one PDF to save or send.
import { useMemo, useState } from "react";
import { FileDown, RefreshCw, Send } from "lucide-react";
import type { AppState, Quote } from "../types";
import type { SupplierRequest } from "../rfq/types";
import { DEFAULT_EKLIEN_DEFAULTS } from "../quote/eklienPricing";
import { customerName, quoteDisplayNumber } from "../quote/status";
import { formatRfqNumber } from "../rfq/rfqState";
import { supplierOrderMessage } from "../production/supplierContacts";
import { DEFAULT_COMPANY_NAME, normalizeWhatsappPhone, sendPdfOnWhatsapp, whatsappSentMessage } from "../share/whatsapp";
import { eklienPaymentRows, eklienPaymentTotals, refreshedEklienRequest } from "./eklienOrder";
import { projectRequests } from "./projects";

const usd = (n: number | null) => (n == null ? "—" : `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`);
const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

export default function EklienJobOrderCard({
  state,
  quote,
  pdfSaveFolder,
  onSaveRequest,
  showToast,
}: {
  state: AppState;
  quote: Quote;
  pdfSaveFolder?: string;
  /** Saves the job's request (new or replacing the one with the same id). */
  onSaveRequest: (req: SupplierRequest) => void;
  showToast: (message: string, variant?: "success" | "error" | "info") => void;
}) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(true);
  const rate = (state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS).usdToIls;
  const rows = useMemo(() => eklienPaymentRows(quote, state), [quote, state]);
  const totals = eklienPaymentTotals(rows, rate);
  const existing = projectRequests(state, quote)[0];
  const lang = state.rfqSettings.pdfLanguage;
  const customer = customerName(state.customers, quote.customerId);
  const draftDirty = Boolean(state.rfqDraft && existing && state.rfqDraft.id === existing.id && state.rfqDraft.updatedAt !== existing.updatedAt);

  /** The request as saved; prepared from the quote when the job has none yet. */
  const requestToSend = (): SupplierRequest => {
    if (existing) return existing;
    const fresh = { ...refreshedEklienRequest(state, quote, undefined), number: state.nextSupplierRequestNumber };
    onSaveRequest(fresh);
    return fresh;
  };

  const build = async (req: SupplierRequest) => (await import("./eklienOrderPdf")).buildEklienJobPdf(req, rows, totals, lang);
  const filename = (req: SupplierRequest) => `${[formatRfqNumber(req.number) || "RFQ", "EKLIEN", customer, `הצעה ${quoteDisplayNumber(quote)}`].filter(Boolean).join(" ")}.pdf`.replace(/[\\/:*?"<>|]/g, "_");

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const refresh = () =>
    run(async () => {
      const req = refreshedEklienRequest(state, quote, existing);
      onSaveRequest(existing ? req : { ...req, number: state.nextSupplierRequestNumber });
      showToast(`הבקשה עודכנה מההצעה שאושרה — ${req.items.length} פריטים`, "success");
    });

  const savePdf = () =>
    run(async () => {
      const req = requestToSend();
      const { savePdfBytes } = await import("../pdfExporter");
      const bytes = await build(req);
      const res = await savePdfBytes(bytes.slice().buffer as ArrayBuffer, {
        filename: filename(req),
        year: new Date().getFullYear(),
        pdfSaveFolder,
        documentType: "supplier_rfq",
      });
      if (res.success) showToast("ה-PDF ל-EKLIEN נשמר", "success");
      else showToast(res.error, "error");
    });

  const send = () =>
    run(async () => {
      const req = requestToSend();
      const phone = normalizeWhatsappPhone(req.supplier?.phone);
      const message = supplierOrderMessage({
        greet: req.supplier?.contactPerson || req.supplier?.name || "EKLIEN",
        orderLabel: "הזמנת העבודה המלאה",
        customerName: customer,
        quoteLabel: `הצעה ${quoteDisplayNumber(quote)}`,
        summary: `${rows.length} פריטים, ${totals.units} יחידות, סה״כ לתשלום ${usd(totals.usd)}`,
        companyName: state.rfqSettings?.companyDefaults?.name || DEFAULT_COMPANY_NAME,
      });
      const res = await sendPdfOnWhatsapp({ bytes: await build(req), filename: filename(req), phone, message });
      if (res.success) showToast((phone ? "" : "אין טלפון ל-EKLIEN בפרטי הספק — ") + whatsappSentMessage(res), "success");
      else showToast(res.error, "error");
    });

  return (
    <section className="card p-4 grid gap-3 border-2 border-sky-200" data-testid="eklien-job-order" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">📨 שליחת כל העבודה ל-EKLIEN</h2>
          <p className="text-sm text-slate-600">
            כל מה שסוכם עם הלקוח — מידות, כמויות, מיקום, שרטוט הפתיחה, זכוכית, גוון, פרזול, רשתות וצילונים — בקובץ אחד. בסופו דף{" "}
            <b>״סכום לתשלום ל-EKLIEN״</b> לפי מחירי הספק שחישבנו (לא המחיר ללקוח).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={refresh}>
            <RefreshCw className="w-4 h-4" aria-hidden />
            {existing ? "עדכון מההצעה שאושרה" : "הכנת הבקשה מההצעה"}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy || !rows.length} onClick={savePdf}>
            <FileDown className="w-4 h-4" aria-hidden />
            PDF ל-EKLIEN
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !rows.length} onClick={send}>
            <Send className="w-4 h-4" aria-hidden />
            שליחה בוואטסאפ
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label="פריטים" value={String(rows.length)} />
        <Stat label="יחידות" value={String(totals.units)} />
        <Stat label="לתשלום ל-EKLIEN" value={usd(totals.usd)} strong />
        <Stat label={`בשקלים (שער ${rate})`} value={ils.format(totals.ils)} />
      </div>
      {(totals.missing > 0 || totals.unconfirmed > 0) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {totals.missing > 0 && <div>{totals.missing} פריטים בלי מחיר ספק — יופיעו בקובץ כ״מחיר לאישור״.</div>}
          {totals.unconfirmed > 0 && <div>{totals.unconfirmed} פריטים עם בחירה שמחירה לא אושר כמחירון ספק — מסומנים ״לאישור״ בקובץ.</div>}
        </div>
      )}
      {draftDirty && <div className="text-xs text-amber-700">יש שינויים בבקשה הפתוחה שלא נשמרו — הקובץ נבנה מהגרסה השמורה. שמרו את הבקשה קודם.</div>}
      {existing && (
        <div className="text-xs text-slate-500">
          בקשה {formatRfqNumber(existing.number) || "—"} · {existing.items.length} פריטים · ספק: {existing.supplier?.name || "לא נבחר"}
          {existing.supplier?.phone ? ` · ${existing.supplier.phone}` : " · אין טלפון (מוסיפים בפרטי הספק בבקשה)"}
        </div>
      )}

      <button type="button" className="text-sm text-sky-700 hover:underline justify-self-start" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? "הסתרת הפירוט" : "הצגת הפירוט לפי חלון"}
      </button>
      {open && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-xs text-slate-500 border-b">
                <th className="text-start py-1.5 px-1.5">חלון</th>
                <th className="text-start py-1.5 px-1.5">המפרט שאושר</th>
                <th className="text-start py-1.5 px-1.5">מידה (ס״מ)</th>
                <th className="text-end py-1.5 px-1.5">כמות</th>
                <th className="text-end py-1.5 px-1.5">ליח׳</th>
                <th className="text-end py-1.5 px-1.5">סה״כ</th>
                <th className="text-start py-1.5 px-1.5">מקור המחיר</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.lineId} className="border-b border-slate-100 align-top">
                  <td className="py-1.5 px-1.5">
                    <div className="font-semibold">{r.reference}</div>
                    {r.location && <div className="text-xs text-slate-500">{r.location}</div>}
                  </td>
                  <td className="py-1.5 px-1.5 text-xs max-w-[22rem]" dir="ltr">
                    <div className="text-left">{r.spec}</div>
                    {r.confirm.map((c) => (
                      <div key={c} className="text-amber-700 text-right" dir="rtl">⚠ {c}</div>
                    ))}
                  </td>
                  <td className="py-1.5 px-1.5 tabular-nums" dir="ltr">{r.size}</td>
                  <td className="py-1.5 px-1.5 text-end tabular-nums">{r.units}</td>
                  <td className="py-1.5 px-1.5 text-end tabular-nums" dir="ltr">{usd(r.unitUsd)}</td>
                  <td className="py-1.5 px-1.5 text-end tabular-nums font-semibold" dir="ltr">{usd(r.totalUsd)}</td>
                  <td className="py-1.5 px-1.5 text-xs">{r.source === "quoted" ? "הצעת הספק" : r.source === "list" ? "רשימת התצורה" : <span className="text-amber-700">חסר</span>}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-1.5 px-1.5" colSpan={3}>סה״כ לתשלום ל-EKLIEN</td>
                <td className="py-1.5 px-1.5 text-end tabular-nums">{totals.units}</td>
                <td />
                <td className="py-1.5 px-1.5 text-end tabular-nums text-sky-800" dir="ltr">{usd(totals.usd)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${strong ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-white"}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`tabular-nums ${strong ? "text-lg font-bold text-sky-800" : "font-semibold"}`} dir="ltr">
        {value}
      </div>
    </div>
  );
}
