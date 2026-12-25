// הזמנת פרזול ואביזרים — the hardware a job needs (from the hardware rules: series + opening type, per sash /
// item / metre), grouped for the supplier, with photos; quantities and prices editable per job.
import { useState } from "react";
import { OrderActionBar } from "./OrderActionBar";
import { JobWindowList } from "./JobWindow";
import { JobBottomBar } from "./JobBottomBar";
import { JobTotals, metersText } from "./JobTotals";
import { AddHardwareDialog } from "./JobAddDialogs";
import { RotateCcw, Trash2 } from "lucide-react";
import type { HardwareNeed, ProjectCosting } from "./compute";
import type { CostingSettings, ProjectRecord } from "./types";
import { Section, NumberField, TextField, VerifyBadge } from "./ui";
import { ils, ils2, num2 } from "./format";
import { makatImageUrl } from "./profileImages";

export function HardwareOrderTab({
  costing,
  project,
  settings,
  updateProject,
  onExportPdf,
  onPrintPdf,
  onSendWhatsapp,
  supplierNames,
  supplierPhone,
  onOpenSettings,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  settings: CostingSettings;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (withPrices: boolean) => void;
  onPrintPdf: () => void;
  onSendWhatsapp: () => void;
  /** Supplier names from הגדרות פרזול, offered while typing. */
  supplierNames: string[];
  /** The chosen supplier's phone (empty = not set). */
  supplierPhone?: string;
  /** The page's settings (prices, suppliers), when the page has no title bar of its own. */
  onOpenSettings?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  /** Rows from the rules keep the change as an edit; a row added by hand is changed (or deleted) itself. */
  const setEdit = (h: HardwareNeed, patch: { qty?: number; price?: number; removed?: boolean }) =>
    updateProject((p) =>
      h.extraId
        ? {
            ...p,
            extraHardware: patch.removed
              ? p.extraHardware?.filter((x) => x.id !== h.extraId)
              : p.extraHardware?.map((x) => (x.id === h.extraId ? { ...x, ...("qty" in patch ? { qty: patch.qty ?? 1 } : {}), ...("price" in patch ? { unitPrice: patch.price ?? 0 } : {}) } : x)),
          }
        : { ...p, hardwareEdits: { ...p.hardwareEdits, [h.key]: { ...p.hardwareEdits[h.key], ...patch } } }
    );
  const removed = Object.values(project.hardwareEdits).filter((e) => e.removed).length;
  const total = costing.hardware.reduce((s, h) => s + h.qty * h.unitPrice, 0);
  const none = !costing.hardware.length;
  // Seals and the like are counted in metres, everything else in pieces.
  const byMetre = (h: HardwareNeed) => h.basis.endsWith("_m");
  const pieces = (list: HardwareNeed[]) => list.reduce((s, h) => s + (byMetre(h) ? 0 : h.qty), 0);
  const metres = (list: HardwareNeed[]) => list.reduce((s, h) => s + (byMetre(h) ? h.qty : 0), 0);
  const suppliers = [...new Set(costing.hardware.map((h) => h.supplier || "ללא ספק"))].map((name) => ({ name, list: costing.hardware.filter((h) => (h.supplier || "ללא ספק") === name) }));
  const unpriced = costing.hardware.filter((h) => !h.unitPrice).length;
  return (
    <div className="flex flex-col gap-3 min-w-0">
    <OrderActionBar
      title="הזמנת פרזול ואביזרים"
      settings={onOpenSettings && { onClick: onOpenSettings, title: "הגדרות פרזול ומחירים" }}
      pricedPdf={{ onClick: () => onExportPdf(true), disabled: none, title: "כולל מחירי קנייה — לשימוש פנימי" }}
      print={{ onClick: onPrintPdf, disabled: none }}
      pdf={{ onClick: () => onExportPdf(false), disabled: none }}
      whatsapp={{ onClick: onSendWhatsapp, phone: supplierPhone, setupHint: "הגדרות פרזול ← ספקים", disabled: none }}
    />
    <Section
      title="פרזול לפי כללי הסדרה"
      subtitle="מחושב לפי כללי הפרזול (סדרה + סוג פתיחה) ומספר הכנפיים בכל פריט. כמויות ומחירים ניתנים לעריכה."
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
      </div>
      {!none && (
        <JobTotals
          totals={[
            { label: "סוגי פריטים", value: String(costing.hardware.length) },
            { label: "סה״כ יחידות", value: num2.format(pieces(costing.hardware)) },
            ...(metres(costing.hardware) ? [{ label: "סה״כ מטרים", value: metersText(metres(costing.hardware)), note: "אטמים ופריטים לפי מטר" }] : []),
            { label: "סה״כ לפני מע״מ", value: ils.format(total), note: unpriced ? `בלי ${unpriced} פריטים שחסר להם מחיר` : undefined, tone: "price" },
          ]}
          parts={suppliers.map((s) => ({
            label: s.name,
            value: [pieces(s.list) ? `${num2.format(pieces(s.list))} יח׳` : "", metres(s.list) ? metersText(metres(s.list)) : "", ils.format(s.list.reduce((n, h) => n + h.qty * h.unitPrice, 0))].filter(Boolean).join(" · "),
          }))}
        />
      )}
      {costing.hardware.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
          אין כללי פרזול שמתאימים לפריטי ההצעה. כללי גרציאני מוגדרים לסדרות 1700, 4300, 4500, 4900, 5500, 7000, 7300 ו-9000/9200; לסדרות
          אחרות (5600, 7600, 2600, אלומיל) יש להוסיף כללים בהגדרות הפרזול (מק״ט, כמות לכנף/לפריט, מחיר), או להוסיף פריטים לעבודה בכפתור ״הוספת פרזול״ למטה.
        </div>
      ) : (
        <div className="job-list">
          <table className="job-table">
            <thead>
              <tr>
                <th>תמונה</th>
                <th>מק״ט ותיאור</th>
                <th>סדרה</th>
                <th>ספק</th>
                <th className="num">כמות</th>
                <th className="num">מחיר יח׳ (₪)</th>
                <th className="num">סה״כ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {costing.hardware.map((h) => (
                <tr key={h.key} data-hardware-row>
                  <td>
                    {h.image || makatImageUrl(h.makat) ? (
                      <img src={h.image || makatImageUrl(h.makat)} alt="" loading="lazy" className="h-12 w-16 object-contain rounded bg-white border border-slate-100" />
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className="wide">
                    <bdi className="font-bold tabular-nums">{h.makat}</bdi> {h.name}{" "}
                    {h.extraId && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 text-[10px] leading-4 text-emerald-800 whitespace-nowrap">נוסף ידנית</span>} {!h.verified && <VerifyBadge>כמות לאימות</VerifyBadge>}
                    <JobWindowList refs={[...new Map((h.uses ?? []).map((u) => [u.lineId ?? u.reference, u])).values()]} />
                  </td>
                  <td data-label="סדרה">{h.series || "—"}</td>
                  <td data-label="ספק">{h.supplier || "—"}</td>
                  <td className="num" data-label="כמות">
                    <NumberField className="w-16" value={h.qty} onCommit={(v) => setEdit(h, { qty: v ?? undefined })} ariaLabel="כמות" />
                  </td>
                  <td className="num" data-label="מחיר יח׳ (₪)">
                    <NumberField className="w-20" value={h.unitPrice || null} placeholder="חסר" onCommit={(v) => setEdit(h, { price: v ?? undefined })} ariaLabel="מחיר יח׳" />
                  </td>
                  <td className="price" data-label="סה״כ">{h.unitPrice ? ils2.format(h.qty * h.unitPrice) : <VerifyBadge>אין מחיר</VerifyBadge>}</td>
                  <td>
                    <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="הסרה" title={h.extraId ? "מחיקת השורה" : "הסרה מההזמנה (אפשר להחזיר)"} onClick={() => setEdit(h, { removed: true })}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="text-xs text-slate-500">
        מחיר שנערך כאן חל על הפרויקט הזה בלבד. מחיר קבוע לכל הפרויקטים מגדירים בהגדרות הפרזול. ההזמנה לספק לא כוללת מחירים.
      </div>
    </Section>
    <JobBottomBar
      add={{ label: "הוספת פרזול", onClick: () => setAdding(true) }}
      facts={[{ label: "פריטים", value: String(costing.hardware.length) }, { label: "יחידות", value: num2.format(pieces(costing.hardware)) }]}
      total={{ label: "סה״כ לפני מע״מ", value: ils.format(total), note: unpriced ? `בלי ${unpriced} פריטים שחסר להם מחיר` : undefined }}
    />
    {adding && (
      <AddHardwareDialog
        settings={settings}
        jobSeries={[...new Set(costing.lines.map((l) => l.series ?? "").filter(Boolean))]}
        onAdd={(added) => updateProject((p) => ({ ...p, extraHardware: [...(p.extraHardware ?? []), ...added] }))}
        onClose={() => setAdding(false)}
      />
    )}
    </div>
  );
}

