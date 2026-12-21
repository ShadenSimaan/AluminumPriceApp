// הזמנת מנועים — one job's motors for the shutter-motor factory: per opening the shutter size and weight, the
// motor capacity (sized, or chosen by hand), cable side, control and notes; PDF / Excel for the factory.
import { WhatsappButton } from "./WhatsappButton";
import { FileDown, FileSpreadsheet, RotateCcw, Settings2, Trash2 } from "lucide-react";
import type { Quote } from "../types";
import type { ShutterMotorSettings } from "../quote/shutterMotors";
import { MOTOR_CONTROL_LABELS, MOTOR_SIDE_LABELS, motorOrderRows, motorOrderTotal, motorsByCapacity, type MotorControl, type MotorEdit, type MotorSide } from "./motorOrder";
import type { ProjectRecord } from "./types";
import { ils, num1 } from "./format";
import { Kpi, Section, TextField, VerifyBadge } from "./ui";

export function MotorOrderTab({
  quote,
  project,
  motors,
  updateProject,
  onExportPdf,
  onExportCsv,
  onSendWhatsapp,
  onOpenSettings,
  suppliers = [],
}: {
  quote: Quote;
  project: ProjectRecord;
  motors: ShutterMotorSettings;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (withPrices: boolean) => void;
  onExportCsv: (withPrices: boolean) => void;
  onSendWhatsapp: () => void;
  onOpenSettings: () => void;
  /** Every motor supplier (the main list first): the job chooses its supplier. */
  suppliers?: { id: string; name: string; priced: boolean }[];
}) {
  const all = motorOrderRows(quote.items, motors, project.motorEdits, true);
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

  return (
    <Section
      title={`הזמנת מנועים — ${motors.supplier}`}
      subtitle={`מנוע לכל פתח שסומנה בו תוספת מנוע בהצעה · משקל = רוחב × גובה × ${motors.kgPerM2} ק״ג/מ״ר · המנוע הקטן שמרים אותו`}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onOpenSettings}>
            <Settings2 className="w-4 h-4" aria-hidden />
            מחירון מנועים ותריסים
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => onExportCsv(true)} disabled={!rows.length}>
            <FileSpreadsheet className="w-4 h-4" aria-hidden />
            Excel
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onExportPdf(true)} disabled={!rows.length}>
            <FileDown className="w-4 h-4" aria-hidden />
            PDF עם מחירים
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onExportPdf(false)} disabled={!rows.length}>
            <FileDown className="w-4 h-4" aria-hidden />
            PDF למפעל
          </button>
          <WhatsappButton onClick={onSendWhatsapp} phone={motors.supplierPhone} setupHint="מחירון מנועים (טלפון הספק)" disabled={!rows.length} label="וואטסאפ למפעל" />
        </>
      }
    >
      {suppliers.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="motor-supplier">
          <span className="text-slate-600">ספק המנועים לעבודה:</span>
          <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
            {suppliers.map((x) => {
              const active = (project.motorSupplierId ?? "") === x.id;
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
          {motors.autoAdd ? " (בפריט עם תריס גלילה המנוע מסומן אוטומטית כשבוחרים את הפרופיל)" : ""}.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            <Kpi label="מנועים להזמנה" value={String(qty)} />
            <Kpi label="סוגי מנועים" value={String(motorsByCapacity(rows).length)} />
            <Kpi label="עלות מפעל (לפני מע״מ)" value={ils.format(total)} />
            <Kpi label="לתמחור ידני" value={String(over.length)} tone={over.length ? "warn" : undefined} note={over.length ? `מעל ${caps[caps.length - 1]?.maxKg ?? 240} ק״ג` : undefined} />
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            {motorsByCapacity(rows).map((s) => (
              <span key={String(s.maxKg)} className={`rounded-full border px-3 py-1 tabular-nums ${isFinite(s.maxKg) ? "border-sky-200 bg-sky-50 text-sky-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
                {!s.maxKg ? "לתמחור ידני" : isFinite(s.maxKg) ? `מנוע ${s.maxKg} ק״ג` : "מעל הטווח"} × {s.qty}
                {s.price != null ? ` · ${ils.format(s.price)}` : ""}
              </span>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[980px]">
              <thead>
                <tr className="text-xs text-slate-500 border-b">
                  <th className="text-start py-1 px-1.5">#</th>
                  <th className="text-start py-1 px-1.5">פריט</th>
                  <th className="text-start py-1 px-1.5">מיקום</th>
                  <th className="text-start py-1 px-1.5">רוחב × גובה (ס״מ)</th>
                  <th className="text-start py-1 px-1.5">משקל</th>
                  <th className="text-start py-1 px-1.5">מנוע</th>
                  <th className="text-start py-1 px-1.5">כמות</th>
                  <th className="text-start py-1 px-1.5">יציאת כבל</th>
                  <th className="text-start py-1 px-1.5">שליטה</th>
                  <th className="text-start py-1 px-1.5">מחיר מפעל</th>
                  <th className="text-start py-1 px-1.5">הערות</th>
                  <th className="py-1 px-1.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={`border-b border-slate-100 ${r.overLimit ? "bg-amber-50/70" : ""}`}>
                    <td className="py-1 px-1.5 tabular-nums font-semibold">{r.no}</td>
                    <td className="py-1 px-1.5">{r.reference}</td>
                    <td className="py-1 px-1.5 text-slate-600">{r.location || "—"}</td>
                    <td className="py-1 px-1.5 tabular-nums" dir="ltr" style={{ textAlign: "right" }}>
                      {num1.format(r.widthCm)} × {num1.format(r.heightCm)}
                    </td>
                    <td className="py-1 px-1.5 tabular-nums">{num1.format(r.weightKg)} ק״ג</td>
                    <td className="py-1 px-1.5">
                      <select
                        className={`rounded-md border px-1.5 py-0.5 text-sm ${r.overLimit ? "border-amber-400 bg-amber-50" : "border-slate-300 bg-white"}`}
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
                    <td className="py-1 px-1.5">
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
                    <td className="py-1 px-1.5">
                      <select className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-sm" value={r.side} aria-label="יציאת כבל" onChange={(e) => edit(r.key, { side: e.target.value as MotorSide })}>
                        {(Object.keys(MOTOR_SIDE_LABELS) as MotorSide[]).map((k) => (
                          <option key={k} value={k}>
                            {MOTOR_SIDE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1 px-1.5">
                      <select className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-sm" value={r.control} aria-label="שליטה" onChange={(e) => edit(r.key, { control: e.target.value as MotorControl })}>
                        {(Object.keys(MOTOR_CONTROL_LABELS) as MotorControl[]).map((k) => (
                          <option key={k} value={k}>
                            {MOTOR_CONTROL_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1 px-1.5 tabular-nums">{r.price != null ? ils.format(r.price * r.qty) : <VerifyBadge>ידני</VerifyBadge>}</td>
                    <td className="py-1 px-1.5">
                      <input
                        className="w-40 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm"
                        defaultValue={r.note}
                        key={`${r.key}-note-${r.note}`}
                        aria-label="הערה"
                        onBlur={(e) => e.target.value !== r.note && edit(r.key, { note: e.target.value })}
                      />
                    </td>
                    <td className="py-1 px-1.5 text-end">
                      <button type="button" className="text-slate-400 hover:text-rose-700" title="הסרה מההזמנה" aria-label="הסרה מההזמנה" onClick={() => edit(r.key, { removed: true })}>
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
  );
}
