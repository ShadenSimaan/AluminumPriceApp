// הזמנת פרזול ואביזרים — the hardware a job needs (from the hardware rules: series + opening type, per sash /
// item / metre), grouped for the supplier, with photos; quantities and prices editable per job.
import { WhatsappButton } from "./WhatsappButton";
import { FileDown, FileSpreadsheet, RotateCcw, Settings2, Trash2 } from "lucide-react";
import type { ProjectCosting } from "./compute";
import type { ProjectRecord } from "./types";
import { Section, NumberField, TextField, VerifyBadge } from "./ui";
import { ils2 } from "./format";
import { makatImageUrl } from "./profileImages";

export function HardwareOrderTab({
  costing,
  project,
  updateProject,
  onExportPdf,
  onExportCsv,
  onSendWhatsapp,
  supplierNames,
  supplierPhone,
  onOpenSettings,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (withPrices: boolean) => void;
  onExportCsv: (withPrices: boolean) => void;
  onSendWhatsapp: () => void;
  /** Supplier names from הגדרות פרזול, offered while typing. */
  supplierNames: string[];
  /** The chosen supplier's phone (empty = not set). */
  supplierPhone?: string;
  onOpenSettings: () => void;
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
          <WhatsappButton onClick={onSendWhatsapp} phone={supplierPhone} setupHint="הגדרות פרזול ← ספקים" disabled={!costing.hardware.length} />
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          ספק פרזול
          <TextField value={project.hardwareSupplier} onCommit={(v) => updateProject((p) => ({ ...p, hardwareSupplier: v }))} placeholder="קליל / גרציאני / …" list="hardware-suppliers" />
          <datalist id="hardware-suppliers">
            {supplierNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <span className="text-xs text-slate-500" dir="auto">{supplierPhone?.trim() ? `וואטסאפ: ${supplierPhone}` : "אין טלפון לספק — בהגדרות פרזול ← ספקים"}</span>
        {removed > 0 && (
          <button type="button" className="btn btn-ghost py-1 text-xs" onClick={() => updateProject((p) => ({ ...p, hardwareEdits: Object.fromEntries(Object.entries(p.hardwareEdits).map(([k, v]) => [k, { ...v, removed: false }])) }))}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />
            החזרת {removed} שורות
          </button>
        )}
        <button type="button" className="btn btn-ghost py-1 text-xs" onClick={onOpenSettings}>
          <Settings2 className="w-3.5 h-3.5" aria-hidden />
          הגדרות פרזול ומחירים
        </button>
      </div>
      {costing.hardware.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
          אין כללי פרזול שמתאימים לפריטי ההצעה. כללי גרציאני מוגדרים לסדרות 1700, 4300, 4500, 4900, 5500, 7000, 7300 ו-9000/9200; לסדרות
          אחרות (5600, 7600, 2600, אלומיל) יש להוסיף כללים בהגדרות הפרזול (מק״ט, כמות לכנף/לפריט, מחיר).
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead>
              <tr className="text-xs text-slate-500 border-b">
                <th className="py-1.5 px-1.5">תמונה</th>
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
                  <td className="py-1 px-1.5">
                    {h.image || makatImageUrl(h.makat) ? (
                      <img src={h.image || makatImageUrl(h.makat)} alt="" loading="lazy" className="h-12 w-16 object-contain rounded bg-white border border-slate-100" />
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-1 px-1.5 tabular-nums">{h.makat}</td>
                  <td className="py-1 px-1.5">
                    {h.name} {!h.verified && <VerifyBadge>כמות לאימות</VerifyBadge>}
                    {h.uses?.length ? (
                      <div className="text-[11px] text-slate-500">עבור: {[...new Set(h.uses.map((u) => u.reference))].join(", ")}</div>
                    ) : null}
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
                <td colSpan={7} className="py-1.5 px-1.5">סה״כ פרזול (לפני מע״מ)</td>
                <td className="py-1.5 px-1.5 text-end tabular-nums" dir="ltr">{ils2.format(total)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="text-xs text-slate-500">
        מחיר שנערך כאן חל על הפרויקט הזה בלבד. מחיר קבוע לכל הפרויקטים מגדירים בהגדרות הפרזול. ההזמנה לספק לא כוללת מחירים.
      </div>
    </Section>
  );
}

