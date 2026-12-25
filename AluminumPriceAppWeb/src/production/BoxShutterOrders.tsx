// הזמנת ארגזים (Open Art) and הזמנת תריסים (אור תריס) — two order sections of the job, sized from its blind frames
// (משקופי עיוור), so nothing is typed twice; one can also be added by its size. Every row shows the window number of its blind frame.
import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { RollerShutterSettings, ShutterBoxSettings } from "../quote/shutterMotors";
import { boxOrderRows, jobBoxRows, jobShutterRows, orderTotal, shutterOrderRows, type BoxOrderRow, type ShutterOrderRow } from "./boxShutterOrder";
import { ils, num1 } from "./format";
import { AddSizeDialog } from "./JobAddDialogs";
import { JobWindow } from "./JobWindow";
import { JobBottomBar } from "./JobBottomBar";
import { JobTotals, m2Text, metersText, totalM2 } from "./JobTotals";
import { OrderActionBar } from "./OrderActionBar";
import type { ExtraSizeRow, ProjectRecord } from "./types";
import { NumberField, Section } from "./ui";

const fmt2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString("he-IL");

export function boxRuleText(s: ShutterBoxSettings): string {
  return `רוחב הארגז = רוחב משקוף העיוור − ${num1.format(s.widthDeductCm)} ס״מ · גובה = גובה משקוף העיוור − ${num1.format(s.heightDeductCm)} ס״מ · ₪${s.pricePerM} למטר רץ של הרוחב, מינימום ${num1.format(s.minM)} מ׳ לארגז.`;
}

export function shutterRuleText(s: RollerShutterSettings): string {
  return `רוחב התריס = רוחב משקוף העיוור − ${num1.format(s.widthDeductMm)} מ״מ · גובה = גובה הצד של משקוף העיוור + ${num1.format(s.heightAddCm)} ס״מ · ₪${s.pricePerM2} למ״ר.`;
}

export function BoxShutterOrders({
  only,
  project,
  boxes,
  shutters,
  unit,
  updateProject,
  onExportPdf,
  onPrintPdf,
  onSendWhatsapp,
  phone,
  onOpenBlindFrames,
  onOpenSettings,
}: {
  /** Each order has its own page: הזמנת ארגזים or הזמנת תריסים. */
  only: "boxes" | "shutters";
  project: ProjectRecord;
  boxes: ShutterBoxSettings;
  shutters: RollerShutterSettings;
  unit: "cm" | "mm";
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (kind: "boxes" | "shutters", withPrices: boolean) => void;
  onPrintPdf: (kind: "boxes" | "shutters") => void;
  /** Sends the supplier PDF on WhatsApp. */
  onSendWhatsapp: (kind: "boxes" | "shutters") => void;
  /** The supplier's phone (empty = not set). */
  phone?: string;
  /** Opens the blind frames (where the sizes are typed). */
  onOpenBlindFrames?: () => void;
  /** The page's settings (prices, suppliers), when the page has no title bar of its own. */
  onOpenSettings?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const isBoxes = only === "boxes";
  const field = isBoxes ? "extraBoxes" : "extraShutters";
  const blindRows = project.preframes.blindRows;
  const withoutBox = blindRows.filter((r) => !r.box).length;
  const rows: (BoxOrderRow | ShutterOrderRow)[] = isBoxes ? jobBoxRows(project, boxes) : jobShutterRows(project, shutters);
  const measureOf = (r: BoxOrderRow | ShutterOrderRow) => ("meters" in r ? r.meters : r.areaM2);
  const measureUnit = isBoxes ? "מ׳" : "מ״ר";
  const none = !rows.length;
  const patchExtra = (id: string, patch: Partial<ExtraSizeRow>) => updateProject((p) => ({ ...p, [field]: p[field]?.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const one = isBoxes ? "ארגז" : "תריס";
  const units = rows.reduce((s, r) => s + r.qty, 0);
  const measure = rows.reduce((s, r) => s + measureOf(r) * r.qty, 0);
  return (
    <div className="flex flex-col gap-3 min-w-0">
      <OrderActionBar
        title={isBoxes ? "הזמנת ארגזים" : "הזמנת תריסים"}
        settings={onOpenSettings && { onClick: onOpenSettings, title: isBoxes ? "מחירי ארגזים" : "מחירי תריסים" }}
        pricedPdf={{ onClick: () => onExportPdf(only, true), disabled: none }}
        print={{ onClick: () => onPrintPdf(only), disabled: none }}
        pdf={{ onClick: () => onExportPdf(only, false), disabled: none }}
        whatsapp={{ onClick: () => onSendWhatsapp(only), phone, setupHint: isBoxes ? "מחירי ארגזים" : "מחירי תריסים", disabled: none }}
      />
      <Section
        title={`ספק: ${isBoxes ? boxes.supplier : shutters.supplier}`}
        subtitle={isBoxes ? boxRuleText(boxes) : shutterRuleText(shutters)}
        actions={
          onOpenBlindFrames && (
            <button type="button" className="btn btn-ghost" onClick={onOpenBlindFrames} title="המידות נלקחות ממשקופי העיוור — שם עורכים אותן">
              למשקופי העיוור
            </button>
          )
        }
      >
        {!none && (
          <JobTotals
            totals={[
              { label: isBoxes ? "ארגזים" : "תריסים", value: String(units) },
              { label: "סה״כ מ״ר", value: m2Text(isBoxes ? totalM2(rows) : measure), note: isBoxes ? "רוחב × גובה הארגז" : undefined },
              ...(isBoxes
                ? [
                    { label: "סה״כ מטר לחיוב", value: metersText(measure), note: `מינימום ${num1.format(boxes.minM)} מ׳ לארגז` },
                    { label: "סה״כ רוחב בפועל", value: metersText(rows.reduce((s, r) => s + (r.widthCm / 100) * r.qty, 0)) },
                  ]
                : []),
              { label: "סה״כ לפני מע״מ", value: ils.format(orderTotal(rows)), tone: "price" },
            ]}
          />
        )}
        {none ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-600">
            {blindRows.length ? "אין משקופי עיוור עם ארגז. מסמנים ״ארגז״ במשקוף העיוור של חלון עם תריס" : "המידות נלקחות ממשקופי העיוור של העבודה, ועדיין אין כאלה"}, או מוסיפים {one} לפי מידה בכפתור ״הוספת {one}״ למטה.
          </div>
        ) : (
          <div className="job-list">
            <table className="job-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>חלון</th>
                  <th>משקוף עיוור (ס״מ)</th>
                  <th>רוחב × גובה (ס״מ)</th>
                  <th className="num">כמות</th>
                  <th className="num">{isBoxes ? "מ׳ לחיוב" : "סה״כ שטח"}</th>
                  <th className="num">מחיר ליח׳</th>
                  <th className="num">סה״כ</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-ref={r.reference}>
                    <td data-label="#" className="font-semibold tabular-nums">{r.no}</td>
                    <td data-label="חלון">
                      <JobWindow
                        lineId={r.lineId}
                        reference={r.reference}
                        location={r.location}
                        badge={r.extra && <span className="ms-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 text-[10px] font-normal leading-4 text-emerald-800 whitespace-nowrap">נוסף ידנית</span>}
                      />
                    </td>
                    <td data-label="משקוף עיוור (ס״מ)" className="text-slate-500 tabular-nums">
                      {r.extra ? "—" : <bdi dir="ltr">{num1.format(r.frameWidthCm)} × {num1.format(r.frameHeightCm)}</bdi>}
                    </td>
                    <td data-label="רוחב × גובה (ס״מ)" className="font-semibold tabular-nums">
                      {r.extra ? (
                        <span className="flex items-center gap-1" dir="ltr">
                          <NumberField className="w-16" value={r.widthCm} allowEmpty={false} ariaLabel="רוחב" onCommit={(v) => patchExtra(r.id, { widthCm: Math.max(0, v ?? 0) })} />
                          ×
                          <NumberField className="w-16" value={r.heightCm} allowEmpty={false} ariaLabel="גובה" onCommit={(v) => patchExtra(r.id, { heightCm: Math.max(0, v ?? 0) })} />
                        </span>
                      ) : (
                        <bdi dir="ltr">{num1.format(r.widthCm)} × {num1.format(r.heightCm)}</bdi>
                      )}
                    </td>
                    <td data-label="כמות" className="num">
                      {r.extra ? <NumberField className="w-14" value={r.qty} allowEmpty={false} ariaLabel="כמות" onCommit={(v) => patchExtra(r.id, { qty: Math.max(1, Math.round(v ?? 1)) })} /> : r.qty}
                    </td>
                    <td data-label={isBoxes ? "מ׳ לחיוב" : "סה״כ שטח"} className="num">
                      {fmt2(measureOf(r) * r.qty)} {measureUnit}
                      {r.qty > 1 && <div className="text-xs text-slate-500">{fmt2(measureOf(r))} ליח׳</div>}
                    </td>
                    <td data-label="מחיר ליח׳" className="num">{ils.format(r.unitPrice)}</td>
                    <td data-label="סה״כ" className="price">{ils.format(r.total)}</td>
                    <td>
                      {r.extra && (
                        <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="הסרה" title="מחיקת השורה" onClick={() => updateProject((p) => ({ ...p, [field]: p[field]?.filter((x) => x.id !== r.id) }))}>
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {withoutBox > 0 && !none && <p className="text-xs text-slate-500">{withoutBox} משקופי עיוור בלי ארגז אינם בהזמנה.</p>}
      </Section>
      <JobBottomBar
        add={{ label: `הוספת ${one}`, onClick: () => setAdding(true) }}
        facts={[
          { label: isBoxes ? "ארגזים" : "תריסים", value: String(units) },
          { label: isBoxes ? "מטר לחיוב" : "מ״ר", value: fmt2(measure) },
        ]}
        total={{ label: "סה״כ לפני מע״מ", value: ils.format(orderTotal(rows)) }}
      />
      {adding && (
        <AddSizeDialog
          title={`הוספת ${one}`}
          note={`מידת ה${one} המוגמרת, כמו שהיא נשלחת לספק (בלי הפחתות ממשקוף העיוור).`}
          unit={unit}
          namePlaceholder={`${one} ${rows.length + 1}`}
          preview={(row) => {
            const r = isBoxes ? boxOrderRows([], boxes, [row])[0] : shutterOrderRows([], shutters, [row])[0];
            return `${fmt2(measureOf(r))} ${measureUnit} · ${ils.format(r.unitPrice)} ליח׳ · סה״כ ${ils.format(r.total)}`;
          }}
          onAdd={(row) => updateProject((p) => ({ ...p, [field]: [...(p[field] ?? []), row] }))}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}
