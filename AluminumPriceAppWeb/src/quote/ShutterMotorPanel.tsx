// קטלוג — מנועים לתריסים: the motor classes (torque, lifting weight, tube, Somfy/Nice models), purchase and
// sale prices, slat weight and a quick size check. Motor add-ons on a quotation line are priced from here.
import { useState } from "react";
import { DEFAULT_SHUTTER_MOTORS, pickMotor, type MotorClass, type ShutterMotorSettings } from "./shutterMotors";

const n = (v: string) => (v.trim() === "" || !isFinite(Number(v)) ? null : Number(v));

function Num({ value, onChange, w = "w-20", label }: { value: number; onChange: (v: number) => void; w?: string; label: string }) {
  const [text, setText] = useState(String(value));
  return (
    <input
      className={`${w} rounded-md bg-white border border-slate-300 px-1.5 py-0.5 text-sm text-end tabular-nums`}
      dir="ltr"
      inputMode="decimal"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const v = n(text);
        if (v == null) setText(String(value));
        else if (v !== value) onChange(v);
      }}
    />
  );
}

export default function ShutterMotorPanel({ value, onChange }: { value: ShutterMotorSettings; onChange: (v: ShutterMotorSettings) => void }) {
  const [w, setW] = useState("200");
  const [h, setH] = useState("150");
  const setClass = (i: number, patch: Partial<MotorClass>) => onChange({ ...value, classes: value.classes.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  const pick = pickMotor(Number(w) || 0, Number(h) || 0, value);
  return (
    <div className="border rounded-lg p-3 sm:p-4 bg-slate-50 border-slate-200 space-y-3">
      <div>
        <div className="text-base font-semibold text-slate-800">מנועים לתריסים — לפי גודל החלון</div>
        <div className="text-sm text-slate-600">
          תוספת שהשם שלה מכיל ״מנוע״ מתומחרת בפריט לפי משקל התריס: רוחב × (גובה + {value.rollAllowanceCm} ס״מ גלילה) × משקל השלב, כפול מקדם ביטחון — והמנוע הקטן שמרים את המשקל נבחר.
          ״סומפי/נייס״ = מחיר אירופאי, ״סיני״ = מחיר כלכלי. מחיר שהוקלד ידנית בפריט נשאר.
        </div>
        {!value.verified && <div className="text-xs text-amber-800 mt-1">המחירים הם הערכת שוק (דצמבר 2026) מכוילת למחירי התוספות שלכם — לעדכן לפי מחירון ספק המנועים.</div>}
      </div>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="grid gap-1">
          סוג שלב
          <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={value.slatId} onChange={(e) => onChange({ ...value, slatId: e.target.value })}>
            {value.slats.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.kgPerM2} ק״ג/מ״ר)
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          גלילה + ארגז (ס״מ)
          <Num value={value.rollAllowanceCm} onChange={(v) => onChange({ ...value, rollAllowanceCm: v })} label="תוספת גובה לגלילה" />
        </label>
        <label className="grid gap-1">
          מקדם ביטחון
          <Num value={value.safetyFactor} onChange={(v) => onChange({ ...value, safetyFactor: v || 1 })} label="מקדם ביטחון" />
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={value.verified} onChange={(e) => onChange({ ...value, verified: e.target.checked })} />
          מחירים עודכנו מול הספק
        </label>
        <button type="button" className="text-xs text-sky-700 hover:underline" onClick={() => onChange(structuredClone(DEFAULT_SHUTTER_MOTORS))}>
          איפוס לברירת המחדל
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[760px] bg-white rounded-lg">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1 px-1.5">מומנט (Nm)</th>
              <th className="text-start py-1 px-1.5">מרים עד (ק״ג)</th>
              <th className="text-start py-1 px-1.5">צינור Ø</th>
              <th className="text-start py-1 px-1.5">Somfy</th>
              <th className="text-start py-1 px-1.5">Nice</th>
              <th className="text-start py-1 px-1.5">סומפי/נייס קנייה</th>
              <th className="text-start py-1 px-1.5">סומפי/נייס ללקוח</th>
              <th className="text-start py-1 px-1.5">סיני קנייה</th>
              <th className="text-start py-1 px-1.5">סיני ללקוח</th>
            </tr>
          </thead>
          <tbody>
            {value.classes.map((c, i) => (
              <tr key={i} className={`border-b border-slate-100 ${pick?.cls === c ? "bg-sky-50" : ""}`}>
                <td className="py-1 px-1.5">
                  <Num value={c.nm} onChange={(v) => setClass(i, { nm: v })} w="w-14" label="מומנט" />
                </td>
                <td className="py-1 px-1.5">
                  <Num value={c.maxKg} onChange={(v) => setClass(i, { maxKg: v })} w="w-14" label="משקל מרבי" />
                </td>
                <td className="py-1 px-1.5">
                  <Num value={c.tubeMm} onChange={(v) => setClass(i, { tubeMm: v })} w="w-12" label="צינור" />
                </td>
                <td className="py-1 px-1.5">
                  <input className="w-28 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm" dir="ltr" defaultValue={c.somfy} onBlur={(e) => e.target.value !== c.somfy && setClass(i, { somfy: e.target.value })} aria-label="דגם Somfy" />
                </td>
                <td className="py-1 px-1.5">
                  <input className="w-28 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm" dir="ltr" defaultValue={c.nice} onBlur={(e) => e.target.value !== c.nice && setClass(i, { nice: e.target.value })} aria-label="דגם Nice" />
                </td>
                <td className="py-1 px-1.5">
                  <Num value={c.premium.cost} onChange={(v) => setClass(i, { premium: { ...c.premium, cost: v } })} label="קנייה סומפי" />
                </td>
                <td className="py-1 px-1.5">
                  <Num value={c.premium.sale} onChange={(v) => setClass(i, { premium: { ...c.premium, sale: v } })} label="ללקוח סומפי" />
                </td>
                <td className="py-1 px-1.5">
                  <Num value={c.economy.cost} onChange={(v) => setClass(i, { economy: { ...c.economy, cost: v } })} label="קנייה סיני" />
                </td>
                <td className="py-1 px-1.5">
                  <Num value={c.economy.sale} onChange={(v) => setClass(i, { economy: { ...c.economy, sale: v } })} label="ללקוח סיני" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>בדיקה מהירה: רוחב</span>
        <input className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-end" dir="ltr" value={w} onChange={(e) => setW(e.target.value)} aria-label="רוחב בס״מ" />
        <span>× גובה</span>
        <input className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-end" dir="ltr" value={h} onChange={(e) => setH(e.target.value)} aria-label="גובה בס״מ" />
        <span>ס״מ →</span>
        {pick ? (
          <span className={pick.overLimit ? "text-amber-800" : "text-slate-800"}>
            תריס ~{pick.weightKg} ק״ג · מנוע {pick.cls.nm}Nm ({pick.cls.somfy} / {pick.cls.nice}) · סומפי/נייס ₪{pick.cls.premium.sale}, סיני ₪{pick.cls.economy.sale}
            {pick.overLimit ? " · מעל טווח המנועים — לפצל לשני תריסים" : ""}
          </span>
        ) : (
          <span className="text-slate-500">—</span>
        )}
      </div>
      <div className="text-xs text-slate-500">
        מקורות: טבלת מומנט לפי משקל של משווקי סומפי בישראל (10Nm עד 20 ק״ג, 20Nm עד 40, 30Nm עד 60, 40Nm עד 80); משקל שלב אלומיניום כ-4 ק״ג/מ״ר (Rademacher); מחירי מנועים בישראל — alumi.co.il, trisimhashmalim.co.il, מחירון מנועים כלכליים (₪294.5 / 323 / 361).
      </div>
    </div>
  );
}
