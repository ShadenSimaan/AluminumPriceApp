import { useEffect, useMemo, useRef } from "react";
import type { LineItem } from "../types";
import { parseLooseNumber } from "./pricing";
import {
  applyEklienToLine,
  computeEklienQuote,
  defaultEklienConfig,
  EKLIEN_GLASS,
  EKLIEN_GLASS_OPTIONS,
  EKLIEN_SERIES,
  findEklienSeries,
  type EklienDefaults,
  type EklienGlassOptionId,
  type EklienLineConfig,
} from "./eklienPricing";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

const inputCls = "w-full rounded-md bg-white border border-slate-300 px-2 py-1.5 text-sm";

function NumField({ label, value, onChange, step = 1, suffix }: { label: string; value: number; onChange: (n: number) => void; step?: number; suffix?: string }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-slate-700">{label}</span>
      <div className="flex items-center gap-1">
        <input
          className={inputCls}
          type="number"
          min={0}
          step={step}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(Math.max(0, parseLooseNumber(e.target.value)))}
        />
        {suffix && <span className="text-xs text-slate-500 shrink-0">{suffix}</span>}
      </div>
    </label>
  );
}

/**
 * EKLIEN price-list calculator inside the item dialog. Writes the profile name, the per-unit selling price
 * and the details into the line; the USD costs, rate and markup stay in line.eklien (internal only).
 */
export function EklienPricingPanel({
  line,
  onChange,
  defaults,
  onDefaultsChange,
}: {
  line: LineItem;
  onChange: (line: LineItem) => void;
  defaults: EklienDefaults;
  onDefaultsChange?: (d: EklienDefaults) => void;
}) {
  const cfg = line.eklien;
  const widthCm = parseLooseNumber(line.widthCm);
  const heightCm = parseLooseNumber(line.heightCm);
  const quote = useMemo(() => (cfg ? computeEklienQuote(cfg, widthCm, heightCm) : null), [cfg, widthCm, heightCm]);

  // A size change re-prices the line (not the first render: a saved manual price stays until something changes).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (!cfg || !quote || quote.areaM2 <= 0) return;
    if (line.manualUnitPrice !== String(quote.unitSellIls) || line.priceBasis !== "per_unit") {
      onChange(applyEklienToLine(line, cfg, parseLooseNumber));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line.widthCm, line.heightCm]);

  const update = (patch: Partial<EklienLineConfig>) => {
    if (!cfg) return;
    onChange(applyEklienToLine(line, { ...cfg, ...patch }, parseLooseNumber));
  };

  if (!cfg) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          <span className="font-semibold">מחירון EKLIEN</span>
          <span className="text-slate-600"> — בחירת סדרה, זכוכית ואביזרים עם חישוב מחיר אוטומטי</span>
        </div>
        <button
          type="button"
          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm hover:opacity-90"
          onClick={() => onChange(applyEklienToLine(line, defaultEklienConfig(line.configuration?.openingType, defaults), parseLooseNumber))}
        >
          תמחור לפי מחירון EKLIEN
        </button>
      </div>
    );
  }

  const series = findEklienSeries(cfg.seriesId)!;
  const casement = series.kind === "casement";
  const qty = Math.max(0, parseLooseNumber(line.qty)) || 1;
  const toggleOption = (id: EklienGlassOptionId, on: boolean) =>
    update({ glassOptions: on ? [...cfg.glassOptions.filter((x) => x !== id), id] : cfg.glassOptions.filter((x) => x !== id) });
  const defaultsChanged = cfg.usdToIls !== defaults.usdToIls || cfg.markupPercent !== defaults.markupPercent;

  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 space-y-3" data-testid="eklien-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <img src="/brand/eklien-wordmark.png" alt="EKLIEN" className="h-4 w-auto" />
          <span className="text-sm font-semibold">תמחור לפי מחירון EKLIEN</span>
        </div>
        <button
          type="button"
          className="text-xs text-slate-500 hover:text-red-600 hover:underline"
          onClick={() => onChange({ ...line, eklien: undefined })}
          title="המחיר הנוכחי נשאר בשורה; המחשבון מפסיק לעדכן אותו"
        >
          הפסק תמחור EKLIEN
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="grid gap-1 text-sm sm:col-span-2">
          <span className="text-slate-700">סדרה (סוג פרופיל)</span>
          <select
            className={inputCls}
            value={cfg.seriesId}
            onChange={(e) => {
              const next = findEklienSeries(e.target.value)!;
              update({
                seriesId: next.id,
                panels: next.kind === "casement" ? cfg.panels : next.tracks ?? cfg.panels,
                screens: next.screen && !next.screen.included ? cfg.screens : 0,
                liftSlide: next.liftSlideAvailable ? cfg.liftSlide : false,
              });
            }}
          >
            {EKLIEN_SERIES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} — {s.titleHe} (${s.usdPerM2}/מ״ר)
              </option>
            ))}
          </select>
        </label>
        {casement ? (
          <label className="grid gap-1 text-sm">
            <span className="text-slate-700">מוצר</span>
            <select className={inputCls} value={cfg.product} onChange={(e) => update({ product: e.target.value === "door" ? "door" : "window" })}>
              <option value="window">חלון (מינ׳ 1.5 מ״ר ליח׳)</option>
              <option value="door">דלת (מינ׳ 2.0 מ״ר ליח׳)</option>
            </select>
          </label>
        ) : (
          <NumField label={`מספר כנפיים (מינ׳ ${series.minM2PerPanel} מ״ר לכנף)`} value={cfg.panels} onChange={(n) => update({ panels: Math.max(1, Math.round(n)) })} />
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
        {series.specs.map((s) => (
          <span key={s.label} className="rounded-full bg-slate-100 px-2 py-0.5">
            {s.label}: <bdi>{s.value}</bdi>
          </span>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {casement && (
          <NumField
            label={`כנפיים נפתחות (+$${series.operableSash?.[cfg.product]} לכנף)`}
            value={cfg.operableSashes}
            onChange={(n) => update({ operableSashes: Math.round(n) })}
          />
        )}
        <label className="grid gap-1 text-sm">
          <span className="text-slate-700">זכוכית</span>
          <select className={inputCls} value={cfg.glassId} onChange={(e) => update({ glassId: e.target.value })}>
            <option value="standard">סטנדרטית {series.standardGlass} (כלולה)</option>
            {EKLIEN_GLASS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.group} {g.name} (${g.usdPerM2}/מ״ר)
              </option>
            ))}
          </select>
        </label>
        {series.screen?.included ? (
          <div className="grid gap-1 text-sm">
            <span className="text-slate-700">רשת נגד חרקים</span>
            <span className="py-1.5 text-emerald-700">כלולה במחיר הסדרה</span>
          </div>
        ) : series.screen ? (
          <NumField
            label={`רשתות ליחידה ($${casement ? series.screen[cfg.product] : series.screen.window} לרשת)`}
            value={cfg.screens}
            onChange={(n) => update({ screens: Math.round(n) })}
          />
        ) : (
          <div className="grid gap-1 text-sm">
            <span className="text-slate-700">רשת נגד חרקים</span>
            <span className="py-1.5 text-slate-500 text-xs">לא במחירון לסדרה זו — אפשר להוסיף בתוספת ספק</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {EKLIEN_GLASS_OPTIONS.map((o) => (
          <label key={o.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={cfg.glassOptions.includes(o.id)} onChange={(e) => toggleOption(o.id, e.target.checked)} />
            {o.name} <span className="text-xs text-slate-500">(+${o.usdPerM2}/מ״ר)</span>
          </label>
        ))}
        {series.liftSlideAvailable && (
          <label className="flex items-center gap-1.5 text-sm cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={cfg.liftSlide} onChange={(e) => update({ liftSlide: e.target.checked })} />
            מנגנון הרמה והזזה <span className="text-xs text-slate-500">(בתוספת מחיר מהספק)</span>
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {cfg.liftSlide && <NumField label="מחיר הרמה והזזה ליח׳" value={cfg.liftSlideUsd} onChange={(n) => update({ liftSlideUsd: n })} suffix="USD" />}
        <NumField label="תוספת ספק נוספת ליח׳" value={cfg.extraUsd} onChange={(n) => update({ extraUsd: n })} suffix="USD" />
      </div>

      {/* Internal: costs, rate and markup. Nothing here reaches the customer document. */}
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-amber-900">פנימי — לא מוצג ללקוח</span>
          {onDefaultsChange && defaultsChanged && (
            <button
              type="button"
              className="text-xs text-amber-900 underline hover:no-underline"
              onClick={() => onDefaultsChange({ usdToIls: cfg.usdToIls, markupPercent: cfg.markupPercent })}
            >
              שמור שער ואחוז כברירת מחדל
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <NumField label="שער דולר" value={cfg.usdToIls} step={0.01} onChange={(n) => update({ usdToIls: n })} suffix="₪" />
          <NumField label="אחוז רווח שלי" value={cfg.markupPercent} onChange={(n) => update({ markupPercent: n })} suffix="%" />
        </div>
        {quote && quote.areaM2 > 0 ? (
          <div className="text-sm space-y-1">
            <div className="text-xs text-slate-600">
              שטח {quote.areaM2} מ״ר · לחיוב {quote.chargeableM2} מ״ר
            </div>
            <ul className="text-xs text-slate-700 space-y-0.5">
              {quote.parts.map((p, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>{p.label}</span>
                  <bdi className="tabular-nums">{usd(p.usd)}</bdi>
                </li>
              ))}
            </ul>
            <div className="border-t border-amber-200 pt-1 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                עלות ליח׳: <bdi className="font-semibold">{usd(quote.unitUsd)}</bdi>
              </div>
              <div>
                עלות ליח׳ בש״ח: <span className="font-semibold">{ils.format(quote.unitCostIls)}</span>
              </div>
              <div>
                מחיר ללקוח ליח׳: <span className="font-semibold text-sky-800">{ils.format(quote.unitSellIls)}</span>
              </div>
              <div>
                רווח בשורה ({qty} יח׳): <span className="font-semibold text-emerald-700">{ils.format(quote.unitProfitIls * qty)}</span>
              </div>
            </div>
            {line.manualUnitPrice !== String(quote.unitSellIls) && (
              <div className="text-xs text-amber-800">
                המחיר ליח׳ בשורה שונה מהחישוב ({line.manualUnitPrice || "—"}).{" "}
                <button type="button" className="underline" onClick={() => onChange(applyEklienToLine(line, cfg, parseLooseNumber))}>
                  החזר למחיר המחושב
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="text-xs text-amber-800">הזינו רוחב וגובה כדי לחשב מחיר.</div>
        )}
      </div>
    </div>
  );
}
