// מנועים לתריסים — the supplier's price list by lifting capacity (Open Art), weight per m², the markup added per
// motor for the customer, automatic motor on roller-shutter lines and a quick size check. Motor add-ons on a
// quotation line and the motor order are priced from here.
import { useState } from "react";
import { boxShutterPhone, DEFAULT_SHUTTER_MOTORS, OPEN_ART_CAPACITIES, sizedMotor, type MotorCapacity, type MotorSupplier, type ShutterMotorSettings } from "./shutterMotors";

const n = (v: string) => (v.trim() === "" || !isFinite(Number(v)) ? null : Number(v));
const ils = (v: number) => `₪${v.toLocaleString("he-IL")}`;

function Num({ value, onChange, w = "w-20", label }: { value: number; onChange: (v: number) => void; w?: string; label: string }) {
  const [text, setText] = useState(String(value));
  const [last, setLast] = useState(value);
  if (last !== value) {
    setLast(value);
    setText(String(value));
  }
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
  const [h, setH] = useState("180");
  const caps = value.capacities;
  const setCap = (i: number, patch: Partial<MotorCapacity>) => onChange({ ...value, capacities: caps.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  const sortCaps = (list: MotorCapacity[]) => [...list].sort((a, b) => a.maxKg - b.maxKg);
  const check = sizedMotor("מנוע", Number(w) || 0, Number(h) || 0, value);
  return (
    <div className="border rounded-lg p-3 sm:p-4 bg-slate-50 border-slate-200 space-y-3">
      <div>
        <div className="text-base font-semibold text-slate-800">מנועים לתריסים חשמליים — מחירון {value.supplier}</div>
        <div className="text-sm text-slate-600">
          משקל התריס = רוחב (מ׳) × גובה (מ׳) × {value.kgPerM2} ק״ג/מ״ר. נבחר המנוע הקטן ביותר שמרים את המשקל, ומחירו נספר פעם אחת לכל מנוע. המחיר ללקוח = מחיר
          המפעל + תוספת למנוע. תריס כבד מ-{caps[caps.length - 1]?.maxKg ?? 240} ק״ג מסומן לתמחור ידני. מחיר שהוקלד ידנית בפריט נשאר.
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="grid gap-1">
          ספק המנועים
          <input className="w-32 rounded-md border border-slate-300 bg-white px-2 py-0.5" defaultValue={value.supplier} onBlur={(e) => e.target.value.trim() && e.target.value !== value.supplier && onChange({ ...value, supplier: e.target.value.trim() })} />
        </label>
        <label className="grid gap-1">
          משקל לכל מ״ר (ק״ג)
          <Num value={value.kgPerM2} onChange={(v) => onChange({ ...value, kgPerM2: v || DEFAULT_SHUTTER_MOTORS.kgPerM2 })} w="w-16" label="משקל למ״ר" />
        </label>
        <label className="grid gap-1">
          תוספת למנוע ללקוח (₪)
          <Num value={value.markup} onChange={(v) => onChange({ ...value, markup: v })} label="תוספת למנוע" />
        </label>
        <label className="grid gap-1">
          טלפון להזמנות
          <input className="w-32 rounded-md border border-slate-300 bg-white px-2 py-0.5" dir="ltr" defaultValue={value.supplierPhone} onBlur={(e) => e.target.value !== value.supplierPhone && onChange({ ...value, supplierPhone: e.target.value.trim() })} />
        </label>
        <label className="grid gap-1">
          דוא״ל להזמנות
          <input className="w-44 rounded-md border border-slate-300 bg-white px-2 py-0.5" dir="ltr" defaultValue={value.supplierEmail} onBlur={(e) => e.target.value !== value.supplierEmail && onChange({ ...value, supplierEmail: e.target.value.trim() })} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2">
        <input type="checkbox" className="mt-0.5 w-4 h-4" checked={value.autoAdd} onChange={(e) => onChange({ ...value, autoAdd: e.target.checked })} />
        <span>
          <span className="font-medium">הוספת מנוע אוטומטית לפריט עם תריס גלילה</span>
          <span className="block text-xs text-slate-600">
            כשבוחרים בפריט פרופיל מחירון עם תריס אור / ארגז תריס, תוספת המנוע מסומנת מעצמה במחיר המתאים לגודל (אפשר לבטל את הסימון בפריט). אם אין תוספת מנוע בהגדרות
            התוספות, תיווסף לפריט תוספת בשם:
          </span>
          <input
            className="mt-1 w-56 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-sm"
            defaultValue={value.addonName}
            aria-label="שם תוספת המנוע"
            onBlur={(e) => e.target.value.trim() && e.target.value !== value.addonName && onChange({ ...value, addonName: e.target.value.trim() })}
          />
        </span>
      </label>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[560px] bg-white rounded-lg">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1 px-1.5">מרים עד (ק״ג)</th>
              <th className="text-start py-1 px-1.5">מחיר מפעל (₪, לפני מע״מ)</th>
              <th className="text-start py-1 px-1.5">ללקוח (+ {ils(value.markup)})</th>
              <th className="text-start py-1 px-1.5">דגם / מק״ט אצל הספק</th>
              <th className="py-1 px-1.5" />
            </tr>
          </thead>
          <tbody>
            {caps.map((c, i) => (
              <tr key={`${i}-${c.maxKg}`} className={`border-b border-slate-100 ${check && !check.overLimit && check.cap === c ? "bg-sky-50" : ""}`}>
                <td className="py-1 px-1.5">
                  <Num value={c.maxKg} onChange={(v) => onChange({ ...value, capacities: sortCaps(caps.map((x, k) => (k === i ? { ...x, maxKg: v } : x))) })} w="w-16" label="משקל מרבי" />
                </td>
                <td className="py-1 px-1.5">
                  <Num value={c.price} onChange={(v) => setCap(i, { price: v })} label="מחיר מפעל" />
                </td>
                <td className="py-1 px-1.5 tabular-nums text-slate-700">{ils(c.price + value.markup)}</td>
                <td className="py-1 px-1.5">
                  <input className="w-36 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm" dir="ltr" defaultValue={c.model} onBlur={(e) => e.target.value !== c.model && setCap(i, { model: e.target.value.trim() })} aria-label="דגם" />
                </td>
                <td className="py-1 px-1.5 text-end">
                  <button type="button" className="text-xs text-rose-700 hover:underline" onClick={() => onChange({ ...value, capacities: caps.filter((_, k) => k !== i) })}>
                    הסרה
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button
          type="button"
          className="text-sky-700 hover:underline"
          onClick={() => onChange({ ...value, capacities: sortCaps([...caps, { maxKg: (caps[caps.length - 1]?.maxKg ?? 0) + 40, price: 0, model: "" }]) })}
        >
          + הוספת מנוע
        </button>
        <button type="button" className="text-xs text-slate-600 hover:underline" onClick={() => onChange({ ...value, capacities: structuredClone(OPEN_ART_CAPACITIES) })}>
          החזרת מחירון אור תריס המקורי
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm rounded-lg bg-white border border-slate-200 px-3 py-2">
        <span>בדיקה מהירה: רוחב</span>
        <input className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-end" dir="ltr" value={w} onChange={(e) => setW(e.target.value)} aria-label="רוחב בס״מ" />
        <span>× גובה</span>
        <input className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-end" dir="ltr" value={h} onChange={(e) => setH(e.target.value)} aria-label="גובה בס״מ" />
        <span>ס״מ →</span>
        {check ? (
          check.overLimit ? (
            <span className="text-amber-800 font-medium">⚠ {check.label}</span>
          ) : (
            <span className="text-slate-800">
              תריס {check.weightKg} ק״ג → מנוע {check.cap.maxKg} ק״ג · מפעל {ils(check.cost ?? 0)} · ללקוח <b>{ils(check.sale ?? 0)}</b>
            </span>
          )
        ) : (
          <span className="text-slate-500">—</span>
        )}
      </div>
      <OtherMotorSuppliers value={value} onChange={onChange} />
    </div>
  );
}

/** Other motor suppliers (Graziani, אור תריס…): each its own products and prices; a job chooses its supplier. */
function OtherMotorSuppliers({ value, onChange }: { value: ShutterMotorSettings; onChange: (v: ShutterMotorSettings) => void }) {
  const setSupplier = (id: string, patch: Partial<MotorSupplier>) => onChange({ ...value, suppliers: value.suppliers.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-3" data-testid="motor-suppliers">
      <div>
        <div className="font-semibold text-slate-800">ספקי מנועים נוספים</div>
        <div className="text-xs text-slate-600">לכל ספק מוצרים ומחירים משלו. בהזמנת המנועים של כל עבודה בוחרים את הספק; ספק בלי מחירון מתומחר ידנית.</div>
      </div>
      {value.suppliers.map((sup) => {
        const sorted = [...sup.capacities].sort((a, b) => a.maxKg - b.maxKg);
        return (
          <div key={sup.id} className="rounded-lg border border-slate-200 p-2 space-y-2">
            <div className="flex flex-wrap items-end gap-2 text-sm">
              <label className="grid gap-0.5">
                <span className="text-xs text-slate-500">שם הספק</span>
                <input className="w-44 rounded-md border border-slate-300 px-2 py-0.5" defaultValue={sup.name} onBlur={(e) => e.target.value.trim() && e.target.value !== sup.name && setSupplier(sup.id, { name: e.target.value.trim() })} />
              </label>
              <label className="grid gap-0.5">
                <span className="text-xs text-slate-500">טלפון</span>
                <input className="w-32 rounded-md border border-slate-300 px-2 py-0.5" dir="ltr" defaultValue={sup.phone} onBlur={(e) => e.target.value !== sup.phone && setSupplier(sup.id, { phone: e.target.value.trim() })} />
              </label>
              <label className="grid gap-0.5">
                <span className="text-xs text-slate-500">דוא״ל</span>
                <input className="w-44 rounded-md border border-slate-300 px-2 py-0.5" dir="ltr" defaultValue={sup.email} onBlur={(e) => e.target.value !== sup.email && setSupplier(sup.id, { email: e.target.value.trim() })} />
              </label>
              <button type="button" className="ms-auto text-xs text-rose-700 hover:underline" onClick={() => onChange({ ...value, suppliers: value.suppliers.filter((x) => x.id !== sup.id) })}>
                הסרת הספק
              </button>
            </div>
            {sorted.length === 0 ? (
              <div className="text-xs text-amber-700">אין עדיין מחירון — מוסיפים מנוע לכל כושר הרמה עם המחיר והדגם של הספק.</div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-500 border-b">
                    <th className="text-start py-1 px-1">מרים עד (ק״ג)</th>
                    <th className="text-start py-1 px-1">מחיר (₪)</th>
                    <th className="text-start py-1 px-1">דגם / מק״ט</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((c, i) => (
                    <tr key={`${i}-${c.maxKg}`} className="border-b border-slate-100">
                      <td className="py-1 px-1">
                        <Num value={c.maxKg} w="w-16" label="משקל מרבי" onChange={(v) => setSupplier(sup.id, { capacities: sorted.map((x, k) => (k === i ? { ...x, maxKg: v } : x)) })} />
                      </td>
                      <td className="py-1 px-1">
                        <Num value={c.price} label="מחיר" onChange={(v) => setSupplier(sup.id, { capacities: sorted.map((x, k) => (k === i ? { ...x, price: v } : x)) })} />
                      </td>
                      <td className="py-1 px-1">
                        <input className="w-36 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm" dir="ltr" defaultValue={c.model} aria-label="דגם" onBlur={(e) => e.target.value !== c.model && setSupplier(sup.id, { capacities: sorted.map((x, k) => (k === i ? { ...x, model: e.target.value.trim() } : x)) })} />
                      </td>
                      <td className="py-1 px-1 text-end">
                        <button type="button" className="text-xs text-rose-700 hover:underline" onClick={() => setSupplier(sup.id, { capacities: sorted.filter((_, k) => k !== i) })}>
                          הסרה
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <button
              type="button"
              className="text-sm text-sky-700 hover:underline"
              onClick={() => setSupplier(sup.id, { capacities: [...sorted, { maxKg: (sorted[sorted.length - 1]?.maxKg ?? 0) + 20, price: 0, model: "" }] })}
            >
              + הוספת מנוע
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="text-sm text-sky-700 hover:underline"
        onClick={() => onChange({ ...value, suppliers: [...value.suppliers, { id: crypto.randomUUID(), name: "ספק חדש", capacities: [], phone: "", email: "" }] })}
      >
        + הוספת ספק מנועים
      </button>
    </div>
  );
}

/** ארגזים (Open Art) and תריסים (אור תריס): sizes from the blind frames and the prices; `only` shows one of them. */
export function BoxShutterPrices({ value, onChange, only }: { value: ShutterMotorSettings; onChange: (v: ShutterMotorSettings) => void; only?: "boxes" | "shutters" }) {
  const b = value.boxes;
  const r = value.rollerShutters;
  const setB = (patch: Partial<typeof b>) => onChange({ ...value, boxes: { ...b, ...patch } });
  const setR = (patch: Partial<typeof r>) => onChange({ ...value, rollerShutters: { ...r, ...patch } });
  const field = "grid gap-0.5 text-sm";
  return (
    <div className={`grid gap-3 ${only ? "" : "md:grid-cols-2"}`} data-testid="box-shutter-prices">
      {only !== "shutters" && <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
        <div className="font-semibold text-slate-800">ארגזי תריס — לפי משקופי העיוור</div>
        <div className="flex flex-wrap gap-3">
          <label className={field}>
            <span className="text-xs text-slate-500">ספק</span>
            <input className="w-32 rounded-md border border-slate-300 px-2 py-0.5" defaultValue={b.supplier} onBlur={(e) => e.target.value.trim() && e.target.value !== b.supplier && setB({ supplier: e.target.value.trim() })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">טלפון / וואטסאפ</span>
            <input className="w-32 rounded-md border border-slate-300 px-2 py-0.5" dir="ltr" defaultValue={b.phone ?? ""} placeholder={boxShutterPhone(value, "boxes")} aria-label="טלפון הספק" onBlur={(e) => e.target.value.trim() !== (b.phone ?? "") && setB({ phone: e.target.value.trim() || undefined })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">₪ למטר רץ</span>
            <Num value={b.pricePerM} label="מחיר למטר" onChange={(v) => setB({ pricePerM: v })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">מינימום לארגז (מ׳)</span>
            <Num value={b.minM} w="w-16" label="מינימום" onChange={(v) => setB({ minM: v })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">הפחתה מהרוחב (ס״מ)</span>
            <Num value={b.widthDeductCm} w="w-16" label="הפחתה מהרוחב" onChange={(v) => setB({ widthDeductCm: v })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">הפחתה מהגובה (ס״מ)</span>
            <Num value={b.heightDeductCm} w="w-16" label="הפחתה מהגובה" onChange={(v) => setB({ heightDeductCm: v })} />
          </label>
        </div>
      </div>}
      {only !== "boxes" && <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
        <div className="font-semibold text-slate-800">תריסי גלילה — לפי משקופי העיוור</div>
        <div className="flex flex-wrap gap-3">
          <label className={field}>
            <span className="text-xs text-slate-500">ספק</span>
            <input className="w-32 rounded-md border border-slate-300 px-2 py-0.5" defaultValue={r.supplier} onBlur={(e) => e.target.value.trim() && e.target.value !== r.supplier && setR({ supplier: e.target.value.trim() })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">טלפון / וואטסאפ</span>
            <input className="w-32 rounded-md border border-slate-300 px-2 py-0.5" dir="ltr" defaultValue={r.phone ?? ""} placeholder={boxShutterPhone(value, "shutters")} aria-label="טלפון הספק" onBlur={(e) => e.target.value.trim() !== (r.phone ?? "") && setR({ phone: e.target.value.trim() || undefined })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">₪ למ״ר</span>
            <Num value={r.pricePerM2} label="מחיר למ״ר" onChange={(v) => setR({ pricePerM2: v })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">הפחתה מהרוחב (מ״מ)</span>
            <Num value={r.widthDeductMm} w="w-16" label="הפחתה מהרוחב" onChange={(v) => setR({ widthDeductMm: v })} />
          </label>
          <label className={field}>
            <span className="text-xs text-slate-500">תוספת לגובה הצד (ס״מ)</span>
            <Num value={r.heightAddCm} w="w-16" label="תוספת לגובה" onChange={(v) => setR({ heightAddCm: v })} />
          </label>
        </div>
      </div>}
    </div>
  );
}
