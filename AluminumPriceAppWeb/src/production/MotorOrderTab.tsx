// הזמנת מנועים — one job's motors for the shutter-motor factory: per opening the shutter size and weight, the
// motor capacity (sized, or chosen by hand), cable side, control and notes; PDF for the factory.
import { useState } from "react";
import { OrderActionBar } from "./OrderActionBar";
import { JobWindow } from "./JobWindow";
import { JobBottomBar } from "./JobBottomBar";
import { JobTotals, m2Text, totalM2 } from "./JobTotals";
import { AddSizeDialog } from "./JobAddDialogs";
import { RotateCcw, Trash2 } from "lucide-react";
import type { Quote } from "../types";
import { pickMotor, type ShutterMotorSettings } from "../quote/shutterMotors";
import { MOTOR_CONTROL_LABELS, MOTOR_SIDE_LABELS, jobMotorRows, motorOrderTotal, motorsByCapacity, type MotorControl, type MotorEdit, type MotorSide } from "./motorOrder";
import type { ExtraSizeRow, ProjectRecord } from "./types";
import { ils, num1 } from "./format";
import { NumberField, Section, TextField, VerifyBadge } from "./ui";

export function MotorOrderTab({
  quote,
  project,
  motors,
  unit,
  updateProject,
  onExportPdf,
  onPrintPdf,
  onSendWhatsapp,
  onOpenSettings,
  suppliers = [],
}: {
  quote: Quote;
  project: ProjectRecord;
  motors: ShutterMotorSettings;
  unit: "cm" | "mm";
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (withPrices: boolean) => void;
  onPrintPdf: () => void;
  onSendWhatsapp: () => void;
  /** The page's settings (prices, suppliers), when the page has no title bar of its own. */
  onOpenSettings?: () => void;
  /** Every motor supplier (the main list first): the job chooses its supplier. */
  suppliers?: { id: string; name: string; priced: boolean }[];
}) {
  const [adding, setAdding] = useState(false);
  const all = jobMotorRows(quote.items, motors, project, true);
  const rows = all.filter((r) => !r.removed);
  const removed = all.filter((r) => r.removed);
  const qty = rows.reduce((s, r) => s + r.qty, 0);
  const total = motorOrderTotal(rows);
  const over = rows.filter((r) => r.overLimit || r.price == null);
  const caps = [...motors.capacities].sort((a, b) => a.maxKg - b.maxKg);
  const edit = (key: string, patch: MotorEdit) =>
    updateProject((p) => {
      const next = { ...(p.motorEdits[key] ?? {}), ...patch };
      for (const k of Object.keys(next) as (keyof MotorEdit)[]) if (next[k] === undefined) delete next[k];
      return { ...p, motorEdits: { ...p.motorEdits, [key]: next } };
    });
  const patchExtra = (id: string, patch: Partial<ExtraSizeRow>) => updateProject((p) => ({ ...p, extraMotors: p.extraMotors?.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const removeExtra = (id: string, key: string) =>
    updateProject((p) => {
      const { [key]: _gone, ...motorEdits } = p.motorEdits;
      return { ...p, motorEdits, extraMotors: p.extraMotors?.filter((x) => x.id !== id) };
    });

  return (
    <div className="flex flex-col gap-3 min-w-0">
    <OrderActionBar
      title="הזמנת מנועים"
      settings={onOpenSettings && { onClick: onOpenSettings, title: "מחירון מנועים ותריסים" }}
      pricedPdf={{ onClick: () => onExportPdf(true), disabled: !rows.length }}
      print={{ onClick: onPrintPdf, disabled: !rows.length }}
      pdf={{ onClick: () => onExportPdf(false), disabled: !rows.length }}
      whatsapp={{ onClick: onSendWhatsapp, phone: motors.supplierPhone, setupHint: "מחירון מנועים (טלפון הספק)", disabled: !rows.length }}
    />
    <Section
      title={`ספק המנועים: ${motors.supplier}`}
      subtitle={`מנוע לכל פתח שסומנה בו תוספת מנוע בהצעה · משקל = רוחב × גובה × ${motors.kgPerM2} ק״ג/מ״ר · המנוע הקטן שמרים אותו`}
    >
      {suppliers.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="motor-supplier">
          <span className="text-slate-600">ספק המנועים לעבודה:</span>
          <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
            {suppliers.map((x) => {
              const active = (suppliers.some((o) => o.id === project.motorSupplierId) ? project.motorSupplierId : "") === x.id;
              return (
                <button
                  key={x.id || "main"}
                  type="button"
                  aria-pressed={active}
                  className={`rounded-lg px-3 py-1.5 font-semibold ${active ? "bg-white text-sky-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                  onClick={() => updateProject((p) => ({ ...p, motorSupplierId: x.id || undefined }))}
                >
                  {x.name}
                  {!x.priced && <span className="ms-1 text-[11px] font-normal text-amber-700">(אין מחירון)</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {caps.length === 0 && all.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
          אין עדיין מחירון מנועים לספק {motors.supplier}. מזינים את דגמי המנועים והמחירים שלו במחירון מנועים ותריסים, או מתמחרים ידנית.
        </div>
      )}
      {all.length === 0 ? (
        <div className="text-sm text-slate-500">
          אין בעבודה זו פריטים עם תוספת מנוע. מסמנים ״מנוע״ בתוספות של הפריט בהצעה
          {motors.autoAdd ? " (בפריט עם תריס גלילה המנוע מסומן אוטומטית כשבוחרים את הפרופיל)" : ""}, או מוסיפים מנוע בכפתור ״הוספת מנוע״ למטה.
        </div>
      ) : (
        <>
          {rows.length > 0 && (
            <JobTotals
              totals={[
                { label: "מנועים", value: String(qty) },
                { label: "סה״כ מ״ר תריסים", value: m2Text(totalM2(rows)) },
                { label: "סה״כ משקל", value: `${num1.format(rows.reduce((s, r) => s + r.weightKg * r.qty, 0))} ק״ג` },
                { label: "סה״כ לפני מע״מ", value: ils.format(total), note: over.length ? `בלי ${over.length} לתמחור ידני` : undefined, tone: "price" },
              ]}
            />
          )}
          <div className="flex flex-wrap gap-2 text-sm">
            {motorsByCapacity(rows).map((s) => (
              <span key={String(s.maxKg)} className={`rounded-full border px-3 py-1 tabular-nums ${isFinite(s.maxKg) ? "border-sky-200 bg-sky-50 text-sky-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
                {!s.maxKg ? "לתמחור ידני" : isFinite(s.maxKg) ? `מנוע ${s.maxKg} ק״ג` : "מעל הטווח"} × {s.qty}
                {s.price != null ? ` · ${ils.format(s.price)}` : ""}
              </span>
            ))}
          </div>
          <div className="job-list">
            <table className="job-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>פריט</th>
                  <th>רוחב × גובה (ס״מ)</th>
                  <th>מנוע</th>
                  <th>כמות</th>
                  <th>יציאת כבל</th>
                  <th>שליטה</th>
                  <th>הערות</th>
                  <th className="num">מחיר</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} data-motor-row className={`${r.overLimit ? "bg-amber-50/70" : ""}`}>
                    <td data-label="#" className="font-semibold tabular-nums">{r.no}</td>
                    <td data-label="פריט">
                      <JobWindow
                        lineId={r.lineId}
                        reference={r.reference}
                        location={r.location}
                        badge={r.extraId && <span className="ms-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 text-[10px] font-normal leading-4 text-emerald-800 whitespace-nowrap">נוסף ידנית</span>}
                      />
                    </td>
                    <td data-label="רוחב × גובה (ס״מ)">
                      {r.extraId ? (
                        <span className="flex items-center gap-1" dir="ltr">
                          <NumberField className="w-16" value={r.widthCm} allowEmpty={false} ariaLabel="רוחב" onCommit={(v) => patchExtra(r.extraId!, { widthCm: Math.max(0, v ?? 0) })} />
                          ×
                          <NumberField className="w-16" value={r.heightCm} allowEmpty={false} ariaLabel="גובה" onCommit={(v) => patchExtra(r.extraId!, { heightCm: Math.max(0, v ?? 0) })} />
                        </span>
                      ) : (
                        <bdi className="tabular-nums" dir="ltr">
                          {num1.format(r.widthCm)} × {num1.format(r.heightCm)}
                        </bdi>
                      )}
                      <div className="text-xs text-slate-500 tabular-nums">{num1.format(r.weightKg)} ק״ג</div>
                    </td>
                    <td data-label="מנוע">
                      <select
                        className={`max-w-[9rem] rounded-md border px-1.5 py-0.5 text-sm ${r.overLimit ? "border-amber-400 bg-amber-50" : "border-slate-300 bg-white"}`}
                        value={r.manualCapacity ? String(r.maxKg) : ""}
                        aria-label="כושר הרמה"
                        onChange={(e) => edit(r.key, { maxKg: e.target.value ? Number(e.target.value) : undefined })}
                      >
                        <option value="">{r.overLimit || !r.maxKg ? "לתמחור ידני ⚠" : `אוטומטי — ${r.maxKg} ק״ג`}</option>
                        {caps.map((c) => (
                          <option key={c.maxKg} value={c.maxKg}>
                            {c.maxKg} ק״ג · {ils.format(c.price)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td data-label="כמות">
                      <input
                        className="w-14 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm text-end tabular-nums"
                        dir="ltr"
                        inputMode="numeric"
                        defaultValue={r.qty}
                        key={`${r.key}-${r.qty}`}
                        aria-label="כמות"
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (isFinite(v) && v >= 0 && v !== r.qty) edit(r.key, { qty: v });
                        }}
                      />
                    </td>
                    <td data-label="יציאת כבל">
                      <select className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-sm" value={r.side} aria-label="יציאת כבל" onChange={(e) => edit(r.key, { side: e.target.value as MotorSide })}>
                        {(Object.keys(MOTOR_SIDE_LABELS) as MotorSide[]).map((k) => (
                          <option key={k} value={k}>
                            {MOTOR_SIDE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td data-label="שליטה">
                      <select className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-sm" value={r.control} aria-label="שליטה" onChange={(e) => edit(r.key, { control: e.target.value as MotorControl })}>
                        {(Object.keys(MOTOR_CONTROL_LABELS) as MotorControl[]).map((k) => (
                          <option key={k} value={k}>
                            {MOTOR_CONTROL_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td data-label="הערות">
                      <input
                        className="w-32 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm"
                        defaultValue={r.note}
                        key={`${r.key}-note-${r.note}`}
                        aria-label="הערה"
                        onBlur={(e) => e.target.value !== r.note && edit(r.key, { note: e.target.value })}
                      />
                    </td>
                    <td className="price" data-label="מחיר">{r.price != null ? ils.format(r.price * r.qty) : <VerifyBadge>ידני</VerifyBadge>}</td>
                    <td>
                      <button type="button" className="btn btn-ghost px-1.5 text-rose-600" title={r.extraId ? "מחיקת המנוע" : "הסרה מההזמנה (אפשר להחזיר)"} aria-label="הסרה" onClick={() => (r.extraId ? removeExtra(r.extraId, r.key) : edit(r.key, { removed: true }))}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {removed.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              הוסרו מההזמנה:
              {removed.map((r) => (
                <button key={r.key} type="button" className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 hover:bg-slate-50" onClick={() => edit(r.key, { removed: undefined })}>
                  <RotateCcw className="w-3 h-3" aria-hidden />
                  {r.reference}
                </button>
              ))}
            </div>
          )}
          {over.length > 0 && (
            <div className="text-sm text-amber-800">
              {over.map((r) => r.reference).join(", ")}: תריס כבד מהמנוע הגדול ברשימה — לתמחר ידנית ולתאם עם {motors.supplier} (פיצול התריס או מנוע מיוחד), או לבחור מנוע ידנית.
            </div>
          )}
          <label className="grid gap-1 text-sm max-w-2xl">
            הערות להזמנה
            <TextField value={project.motorNotes} onCommit={(v) => updateProject((p) => ({ ...p, motorNotes: v }))} placeholder="למשל: צבע מפסקים, מועד אספקה, כתובת" />
          </label>
        </>
      )}
    </Section>
    <JobBottomBar
      add={{ label: "הוספת מנוע", onClick: () => setAdding(true) }}
      facts={[
        { label: "מנועים", value: String(qty) },
        { label: "סוגים", value: String(motorsByCapacity(rows).length) },
        ...(over.length ? [{ label: "לתמחור ידני", value: String(over.length), tone: "warn" as const }] : []),
      ]}
      total={{ label: "סה״כ לפני מע״מ", value: ils.format(total), note: over.length ? `בלי ${over.length} מנועים לתמחור ידני` : undefined }}
    />
    {adding && (
      <AddSizeDialog
        title="הוספת מנוע"
        note={`מידות התריס. המנוע נבחר לפי המשקל (${motors.kgPerM2} ק״ג/מ״ר), ואפשר לשנות אותו ברשימה.`}
        unit={unit}
        namePlaceholder={`מנוע ${all.length + 1}`}
        preview={(r) => {
          const pick = pickMotor(r.widthCm, r.heightCm, motors);
          if (!pick) return "אין מחירון מנועים לספק הזה.";
          if (pick.overLimit) return `תריס ~${num1.format(pick.weightKg)} ק״ג — מעל המנוע הגדול, לתמחור ידני.`;
          return `תריס ~${num1.format(pick.weightKg)} ק״ג · מנוע ${pick.cap.maxKg} ק״ג · ${ils.format(pick.cap.price * r.qty)}`;
        }}
        onAdd={(row) => updateProject((p) => ({ ...p, extraMotors: [...(p.extraMotors ?? []), row] }))}
        onClose={() => setAdding(false)}
      />
    )}
    </div>
  );
}
