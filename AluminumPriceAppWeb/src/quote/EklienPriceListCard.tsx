import { useEffect, useState } from "react";
import { ChevronDown, RotateCcw } from "lucide-react";
import { EklienOptionsSettings } from "./EklienOptionsSettings";
import {
  CASEMENT_MIN_M2,
  EKLIEN_GLASS,
  EKLIEN_BLINDS,
  EKLIEN_CONFIRM_WITH_SUPPLIER,
  EKLIEN_EXTRAS,
  EKLIEN_LIFT_SLIDE_SETS,
  EKLIEN_GLASS_OPTIONS,
  EKLIEN_SERIES,
  eklienBasePrices,
  eklienSellIls,
  normalizeEklienPriceOverrides,
  standardGlassPrice,
  type EklienDefaults,
  type EklienPriceOverrides,
  type EklienSeries,
} from "./eklienPricing";

const KIND_LABEL: Record<EklienSeries["kind"], string> = {
  sliding_door: "דלת הזזה",
  sliding_window: "חלון הזזה",
  casement: "חלון / דלת ציר",
};

type SeriesField = "usdPerM2" | "minM2PerPanel" | "sashWindow" | "sashDoor" | "screenWindow" | "screenDoor";

const th = "px-2 py-1.5 text-right font-medium text-slate-600 whitespace-nowrap";
const td = "px-2 py-1.5 align-top";

/** A number box that keeps what is being typed and saves valid numbers. Highlighted when it differs from the price list. */
function PriceInput({
  value,
  base,
  onChange,
  prefix = "$",
  step = 1,
  label,
}: {
  value: number;
  base?: number;
  onChange: (n: number) => void;
  prefix?: string;
  step?: number;
  label: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const changed = base != null && Math.abs(value - base) > 1e-9;
  return (
    <span className="inline-flex flex-col">
      <span className="inline-flex items-center gap-0.5">
        {prefix && <span className="text-slate-500">{prefix}</span>}
        <input
          type="number"
          min={0}
          step={step}
          aria-label={label}
          className={`w-[4.5rem] rounded border px-1.5 py-1 text-xs tabular-nums ${changed ? "border-amber-400 bg-amber-50" : "border-slate-300 bg-white"}`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value.trim() !== "" && isFinite(n) && n >= 0) onChange(n);
          }}
          onBlur={() => setText(String(value))}
        />
      </span>
      {changed && <span className="text-[10px] text-amber-700">במחירון: {prefix}{base}</span>}
    </span>
  );
}

/**
 * EKLIEN settings in the catalog (internal): the supplier's prices in USD, the dollar rate and the markup.
 * The item calculator shows only customer prices (₪ with the markup); everything it charges comes from here.
 */
export function EklienPriceListCard({ defaults, onChange }: { defaults: EklienDefaults; onChange: (d: EklienDefaults) => void }) {
  const [open, setOpen] = useState(false);
  const base = eklienBasePrices();
  const prices = defaults.prices ?? {};
  const sell = (usd: number) => eklienSellIls(usd, defaults);

  const savePrices = (next: EklienPriceOverrides) => {
    const normalized = normalizeEklienPriceOverrides(next);
    const { prices: _old, ...rest } = defaults;
    void _old;
    onChange(normalized ? { ...rest, prices: normalized } : rest);
  };
  const setSeries = (id: string, field: SeriesField, n: number) =>
    savePrices({ ...prices, series: { ...prices.series, [id]: { ...prices.series?.[id], [field]: n } } });
  const setGlass = (id: string, n: number) => savePrices({ ...prices, glass: { ...prices.glass, [id]: n } });
  const setOption = (id: string, n: number) => savePrices({ ...prices, options: { ...prices.options, [id]: n } });
  const setBlinds = (n: number) => savePrices({ ...prices, blinds: n });
  const setExtra = (id: string, n: number) => savePrices({ ...prices, extras: { ...prices.extras, [id]: n } });
  const setCasementMin = (k: "window" | "door", n: number) => savePrices({ ...prices, casementMin: { ...prices.casementMin, [k]: n } });
  const hasChanges = Boolean(defaults.prices);

  return (
    <div className="border rounded-lg bg-white border-slate-200">
      <button type="button" className="w-full flex items-center justify-between gap-2 p-3 sm:p-4 text-right" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="flex items-center gap-2 flex-wrap">
          <img src="/brand/eklien-wordmark.png" alt="EKLIEN" className="h-4 w-auto" />
          <span className="text-base font-semibold text-slate-800">הגדרות EKLIEN — מחירי ספק, שער, רווח ותמונות</span>
          <span className="text-xs text-slate-500">
            (פנימי · שער {defaults.usdToIls} · רווח {defaults.markupPercent}%{hasChanges ? " · מחירים שעודכנו" : ""})
          </span>
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="px-3 pb-3 sm:px-4 sm:pb-4 space-y-3 text-sm">
          <p className="text-slate-600">
            כאן המידע האמיתי: מחיר הספק בדולר, שער הדולר ואחוז הרווח. בהצעת המחיר, מחשבון EKLIEN מציג רק מחירים ללקוח (₪ כולל הרווח), כך
            שאפשר להראות את המסך ללקוח. שינוי כאן חל על פריטים חדשים; בפריט קיים מופיע כפתור ״עדכון לפי ההגדרות״.
          </p>

          <div className="flex flex-wrap items-end gap-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-slate-700">שער דולר (₪)</span>
              <PriceInput label="שער דולר" prefix="" step={0.01} value={defaults.usdToIls} onChange={(n) => n > 0 && onChange({ ...defaults, usdToIls: n })} />
            </label>
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-slate-700">אחוז רווח (%)</span>
              <PriceInput label="אחוז רווח" prefix="" value={defaults.markupPercent} onChange={(n) => onChange({ ...defaults, markupPercent: n })} />
            </label>
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-slate-700">מינ׳ לחיוב — חלון ציר (מ״ר ליח׳)</span>
              <PriceInput label="מינימום חלון ציר" prefix="" step={0.1} value={CASEMENT_MIN_M2.window} base={base.casementMin.window} onChange={(n) => setCasementMin("window", n)} />
            </label>
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-slate-700">מינ׳ לחיוב — דלת ציר (מ״ר ליח׳)</span>
              <PriceInput label="מינימום דלת ציר" prefix="" step={0.1} value={CASEMENT_MIN_M2.door} base={base.casementMin.door} onChange={(n) => setCasementMin("door", n)} />
            </label>
            <span className="text-xs text-slate-600">$1 ספק = ₪{(defaults.usdToIls * (1 + defaults.markupPercent / 100)).toFixed(2)} ללקוח</span>
            {hasChanges && (
              <button
                type="button"
                className="ms-auto text-xs text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 underline"
                onClick={() => savePrices({ confirmed: prices.confirmed })}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden />
                חזרה למחירון המקורי
              </button>
            )}
          </div>

          <div className="overflow-x-auto border rounded-md">
            <table className="w-full min-w-[980px] text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className={th}>סדרה</th>
                  <th className={th}>$ למ״ר (ספק)</th>
                  <th className={th}>₪ למ״ר ללקוח</th>
                  <th className={th}>מינ׳ לכנף (מ״ר)</th>
                  <th className={th}>כנף נפתחת חלון / דלת</th>
                  <th className={th}>רשת חלון / דלת</th>
                  <th className={th}>מפרט</th>
                </tr>
              </thead>
              <tbody>
                {EKLIEN_SERIES.map((s) => {
                  const b = base.series.get(s.id)!;
                  return (
                    <tr key={s.id} className="border-t">
                      <td className={`${td} whitespace-nowrap`}>
                        <div className="font-semibold" dir="ltr">{s.name}</div>
                        <div className="text-[11px] text-slate-500">{KIND_LABEL[s.kind]}</div>
                      </td>
                      <td className={td}>
                        <PriceInput label={`${s.name} מחיר למ״ר`} value={s.usdPerM2} base={b.usdPerM2} onChange={(n) => setSeries(s.id, "usdPerM2", n)} />
                      </td>
                      <td className={`${td} tabular-nums font-semibold text-sky-900`}>₪{sell(s.usdPerM2).toLocaleString("he-IL")}</td>
                      <td className={td}>
                        {s.kind === "casement" ? (
                          <span className="text-slate-500">לפי יחידה (למעלה)</span>
                        ) : (
                          <PriceInput label={`${s.name} מינימום לכנף`} prefix="" step={0.1} value={s.minM2PerPanel ?? 0} base={b.minM2PerPanel} onChange={(n) => setSeries(s.id, "minM2PerPanel", n)} />
                        )}
                      </td>
                      <td className={td}>
                        {s.operableSash ? (
                          <span className="inline-flex gap-2">
                            <PriceInput label={`${s.name} כנף חלון`} value={s.operableSash.window} base={b.operableSash?.window} onChange={(n) => setSeries(s.id, "sashWindow", n)} />
                            <PriceInput label={`${s.name} כנף דלת`} value={s.operableSash.door} base={b.operableSash?.door} onChange={(n) => setSeries(s.id, "sashDoor", n)} />
                          </span>
                        ) : (
                          <span className="text-slate-500">{s.kind === "casement" ? "—" : "פרזול סטנדרטי כלול"}</span>
                        )}
                      </td>
                      <td className={td}>
                        {!s.screen ? (
                          "—"
                        ) : s.screen.included ? (
                          <span className="text-emerald-700">כלולה</span>
                        ) : (
                          <span className="inline-flex gap-2">
                            {s.screen.window != null && (
                              <PriceInput label={`${s.name} רשת חלון`} value={s.screen.window} base={b.screen?.window} onChange={(n) => setSeries(s.id, "screenWindow", n)} />
                            )}
                            {s.screen.door != null && (
                              <PriceInput label={`${s.name} רשת דלת`} value={s.screen.door} base={b.screen?.door} onChange={(n) => setSeries(s.id, "screenDoor", n)} />
                            )}
                          </span>
                        )}
                      </td>
                      <td className={`${td} text-slate-600`}>
                        {s.specs.map((x) => `${x.label}: ${x.value}`).join(" · ")}
                        {s.liftSlideAvailable && <div>הרמה והזזה — מחיר לפי הצעה</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="overflow-x-auto border rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className={th}>זכוכית</th>
                    <th className={th}>$ למ״ר (ספק)</th>
                    <th className={th}>תוספת ללקוח*</th>
                  </tr>
                </thead>
                <tbody>
                  {EKLIEN_GLASS.map((g) => (
                    <tr key={g.id} className="border-t">
                      <td className={td}>
                        {g.group} <bdi dir="ltr">{g.name}</bdi>
                      </td>
                      <td className={td}>
                        <PriceInput label={`זכוכית ${g.name}`} value={g.usdPerM2} base={base.glass.get(g.id)} onChange={(n) => setGlass(g.id, n)} />
                      </td>
                      <td className={`${td} tabular-nums text-sky-900`}>
                        +₪{sell(Math.max(0, g.usdPerM2 - standardGlassPrice(EKLIEN_SERIES.find((s) => s.id === "AWR75")!))).toLocaleString("he-IL")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2">
              <div className="overflow-x-auto border rounded-md">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className={th}>תוספת לזכוכית</th>
                      <th className={th}>$ למ״ר (ספק)</th>
                      <th className={th}>₪ ללקוח</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EKLIEN_GLASS_OPTIONS.map((o) => (
                      <tr key={o.id} className="border-t">
                        <td className={td}>{o.name}</td>
                        <td className={td}>
                          <PriceInput label={o.name} value={o.usdPerM2} base={base.options.get(o.id)} onChange={(n) => setOption(o.id, n)} />
                        </td>
                        <td className={`${td} tabular-nums text-sky-900`}>+₪{sell(o.usdPerM2).toLocaleString("he-IL")}/מ״ר</td>
                      </tr>
                    ))}
                    <tr className="border-t">
                      <td className={td}>צילון (לפי שטח החלון)</td>
                      <td className={td}>
                        <PriceInput label="צילון" value={EKLIEN_BLINDS.usdPerM2} base={base.blinds} onChange={setBlinds} />
                      </td>
                      <td className={`${td} tabular-nums text-sky-900`}>+₪{sell(EKLIEN_BLINDS.usdPerM2).toLocaleString("he-IL")}/מ״ר</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="overflow-x-auto border rounded-md">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className={th}>תוספות, פרזול ותריסים</th>
                      <th className={th}>$ (ספק)</th>
                      <th className={th}>₪ ללקוח</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EKLIEN_EXTRAS.map((x) => (
                      <tr key={x.id} className="border-t">
                        <td className={td}>{x.name}</td>
                        <td className={td}>
                          <PriceInput label={x.name} value={x.usd} base={base.extras.get(x.id)} onChange={(n) => setExtra(x.id, n)} />
                        </td>
                        <td className={`${td} tabular-nums text-sky-900`}>+₪{sell(x.usd).toLocaleString("he-IL")} ל{x.unit}</td>
                      </tr>
                    ))}
                    {EKLIEN_LIFT_SLIDE_SETS.map((x) => (
                      <tr key={x.id} className="border-t">
                        <td className={td}>הרמה והזזה — {x.name}</td>
                        <td className={td}>
                          <PriceInput label={x.name} value={x.usd} base={base.extras.get(x.id)} onChange={(n) => setExtra(x.id, n)} />
                        </td>
                        <td className={`${td} tabular-nums text-sky-900`}>+₪{sell(x.usd).toLocaleString("he-IL")} לערכה</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                <div className="font-semibold mb-1">לאשר עם הספק</div>
                <ul className="list-disc ps-4 space-y-0.5">
                  {EKLIEN_CONFIRM_WITH_SUPPLIER.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
              <p className="text-xs text-slate-500">
                * זכוכית אחרת מהסטנדרט: מחושב רק ההפרש מעל הזכוכית הכלולה בסדרה (בטבלה — לעומת 5+16A+5). התוספות מחושבות לפי השטח לחיוב.
              </p>
            </div>
          </div>
          <EklienOptionsSettings defaults={defaults} onChange={onChange} />
        </div>
      )}
    </div>
  );
}
