import { useEffect, useMemo, useRef } from "react";
import type { LineItem } from "../types";
import { parseLooseNumber } from "./pricing";
import {
  applyEklienToLine,
  CASEMENT_MIN_M2,
  computeEklienQuote,
  defaultEklienConfig,
  EKLIEN_GLASS,
  EKLIEN_BLINDS,
  EKLIEN_LIFT_SLIDE_SETS,
  eklienExtraUsd,
  EKLIEN_GLASS_OPTIONS,
  EKLIEN_SERIES,
  eklienPartSellText,
  eklienSellIls,
  findEklienSeries,
  standardGlassPrice,
  type EklienDefaults,
  type EklienGlassOptionId,
  type EklienLineConfig,
} from "./eklienPricing";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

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
 * EKLIEN price-list calculator inside the item dialog. Every price shown here is the customer price (₪, with the
 * markup), so the screen can be shown to a customer. The supplier's USD prices, the rate and the markup live in the
 * EKLIEN settings in the catalog; the line keeps them in line.eklien (internal only).
 */
export function EklienPricingPanel({
  line,
  onChange,
  defaults,
  onOpenSettings,
}: {
  line: LineItem;
  onChange: (line: LineItem) => void;
  defaults: EklienDefaults;
  /** Opens the EKLIEN settings (catalog). */
  onOpenSettings?: () => void;
}) {
  const cfg = line.eklien;
  const widthCm = parseLooseNumber(line.widthCm);
  const heightCm = parseLooseNumber(line.heightCm);
  const quote = useMemo(() => (cfg ? computeEklienQuote(cfg, widthCm, heightCm) : null), [cfg, widthCm, heightCm]);

  /** The rate and markup always come from the EKLIEN settings. */
  const withSettings = (c: EklienLineConfig): EklienLineConfig => ({ ...c, usdToIls: defaults.usdToIls, markupPercent: defaults.markupPercent });

  // A size change re-prices the line (not the first render: a saved manual price stays until something changes).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (!cfg || !quote || quote.areaM2 <= 0) return;
    const next = applyEklienToLine(line, withSettings(cfg), parseLooseNumber);
    if (next.manualUnitPrice !== line.manualUnitPrice || line.priceBasis !== "per_unit") onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line.widthCm, line.heightCm]);

  const update = (patch: Partial<EklienLineConfig>) => {
    if (!cfg) return;
    onChange(applyEklienToLine(line, withSettings({ ...cfg, ...patch }), parseLooseNumber));
  };

  /** Customer price factor: ₪ per supplier USD, with the markup. */
  const factor = defaults.usdToIls * (1 + defaults.markupPercent / 100);
  const sell = (usdAmount: number) => eklienSellIls(usdAmount, defaults);
  const shekel = (usdAmount: number) => `₪${sell(usdAmount).toLocaleString("he-IL")}`;
  /** Unit price as the line gets it (cost in ₪ rounded, then the markup, whole shekels — as applyEklienToLine). */
  const unitSell = (unitUsd: number) => Math.round((Math.round(unitUsd * defaults.usdToIls * 100) / 100) * (1 + defaults.markupPercent / 100));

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
  const stdGlass = standardGlassPrice(series);
  const toggleOption = (id: EklienGlassOptionId, on: boolean) =>
    update({ glassOptions: on ? [...cfg.glassOptions.filter((x) => x !== id), id] : cfg.glassOptions.filter((x) => x !== id) });
  // Priced with an older rate / markup (the settings changed since): offer to re-price.
  const outdated = cfg.usdToIls !== defaults.usdToIls || cfg.markupPercent !== defaults.markupPercent;
  const reprice = () => onChange(applyEklienToLine(line, withSettings(cfg), parseLooseNumber));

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
                {s.name} — {s.titleHe} ({shekel(s.usdPerM2)}/מ״ר)
              </option>
            ))}
          </select>
        </label>
        {casement ? (
          <label className="grid gap-1 text-sm">
            <span className="text-slate-700">מוצר</span>
            <select className={inputCls} value={cfg.product} onChange={(e) => update({ product: e.target.value === "door" ? "door" : "window" })}>
              <option value="window">חלון (מינ׳ {CASEMENT_MIN_M2.window} מ״ר ליח׳)</option>
              <option value="door">דלת (מינ׳ {CASEMENT_MIN_M2.door} מ״ר ליח׳)</option>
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
            label={`כנפיים נפתחות (+${shekel(series.operableSash?.[cfg.product] ?? 0)} לכנף)`}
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
                {g.group} {g.name} (+{shekel(Math.max(0, g.usdPerM2 - stdGlass))}/מ״ר)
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
            label={`רשתות ליחידה (${shekel((casement ? series.screen[cfg.product] : series.screen.window) ?? 0)} לרשת)`}
            value={cfg.screens}
            onChange={(n) => update({ screens: Math.round(n) })}
          />
        ) : (
          <div className="grid gap-1 text-sm">
            <span className="text-slate-700">רשת נגד חרקים</span>
            <span className="py-1.5 text-slate-500 text-xs">לא במחירון לסדרה זו — אפשר להוסיף בתוספת</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {EKLIEN_GLASS_OPTIONS.map((o) => (
          <label key={o.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={cfg.glassOptions.includes(o.id)} onChange={(e) => toggleOption(o.id, e.target.checked)} />
            {o.name} <span className="text-xs text-slate-500">(+{shekel(o.usdPerM2)}/מ״ר)</span>
          </label>
        ))}
        <label className="flex items-center gap-1.5 text-sm cursor-pointer">
          <input type="checkbox" className="w-4 h-4" checked={Boolean(cfg.blinds)} onChange={(e) => update({ blinds: e.target.checked })} />
          צילון בין הזכוכיות <span className="text-xs text-slate-500">(+{shekel(EKLIEN_BLINDS.usdPerM2)}/מ״ר)</span>
        </label>
        {casement && cfg.product === "window" && cfg.operableSashes > 0 && (
          <label className="flex items-center gap-1.5 text-sm cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={Boolean(cfg.tiltTurn)} onChange={(e) => update({ tiltTurn: e.target.checked })} />
            Tilt &amp; Turn{" "}
            <span className="text-xs text-slate-500">{series.tiltTurnUsd == null ? "(לאשר עם הספק)" : series.tiltTurnUsd > 0 ? `(+${shekel(series.tiltTurnUsd)} לכנף)` : "(ללא תוספת)"}</span>
          </label>
        )}
        {((casement && cfg.product === "window" && cfg.operableSashes > 0 && series.cmechWindowUpgrade) || series.kind === "sliding_door") && (
          <label className="flex items-center gap-1.5 text-sm cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={Boolean(cfg.cmech)} onChange={(e) => update({ cmech: e.target.checked })} />
            שדרוג פרזול CMECH{" "}
            <span className="text-xs text-slate-500">
              (+{shekel(eklienExtraUsd(casement ? "cmechWindow" : "cmechSlidingDoor"))} {casement ? "לכנף" : "לדלת"})
            </span>
          </label>
        )}
        <label className="flex items-center gap-1.5 text-sm cursor-pointer">
          <input type="checkbox" className="w-4 h-4" checked={Boolean(cfg.extBlind)} onChange={(e) => update({ extBlind: e.target.checked })} />
          תריס גלילה חיצוני <span className="text-xs text-slate-500">(+{shekel(eklienExtraUsd("extBlind"))}/מ״ר)</span>
        </label>
        <label className="flex items-center gap-1.5 text-sm cursor-pointer">
          <input type="checkbox" className="w-4 h-4" checked={Boolean(cfg.foldingMesh)} onChange={(e) => update({ foldingMesh: e.target.checked })} />
          רשת מתקפלת <span className="text-xs text-slate-500">(+{shekel(eklienExtraUsd("foldingMesh"))}/מ״ר)</span>
        </label>
        {series.liftSlideAvailable && (
          <label className="flex items-center gap-1.5 text-sm cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={cfg.liftSlide} onChange={(e) => update({ liftSlide: e.target.checked })} />
            מנגנון הרמה והזזה
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {cfg.blinds && (
          <NumField label={`מנועים לצילון ליח׳ (${shekel(eklienExtraUsd("blindsMotor"))} למנוע)`} value={cfg.blindsMotors ?? 0} onChange={(n) => update({ blindsMotors: Math.max(0, Math.round(n)) })} />
        )}
        {cfg.extBlind && (
          <label className="flex items-center gap-1.5 text-sm cursor-pointer self-end pb-2">
            <input type="checkbox" className="w-4 h-4" checked={Boolean(cfg.extBlindMotor)} onChange={(e) => update({ extBlindMotor: e.target.checked })} />
            תריס חשמלי <span className="text-xs text-slate-500">(+{shekel(eklienExtraUsd("extBlindMotor"))})</span>
          </label>
        )}
        {cfg.liftSlide && (
          <label className="grid gap-1 text-sm">
            <span className="text-slate-700">ערכת הרמה והזזה</span>
            <select
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              value={cfg.liftSlideSet ?? ""}
              onChange={(e) => update({ liftSlideSet: e.target.value || undefined })}
            >
              <option value="">מחיר שהוקלד ידנית</option>
              {EKLIEN_LIFT_SLIDE_SETS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({shekel(x.usd)})
                </option>
              ))}
            </select>
          </label>
        )}
        {cfg.liftSlide && !cfg.liftSlideSet && (
          <NumField label="מחיר הרמה והזזה ליח׳" value={sell(cfg.liftSlideUsd)} onChange={(n) => update({ liftSlideUsd: factor > 0 ? n / factor : 0 })} suffix="₪" />
        )}
        <NumField label="תוספת ליח׳" value={sell(cfg.extraUsd)} onChange={(n) => update({ extraUsd: factor > 0 ? n / factor : 0 })} suffix="₪" />
      </div>

      {/* Customer prices only (₪ with the markup). The supplier's costs are in the EKLIEN settings. */}
      <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 space-y-2">
        {quote && quote.areaM2 > 0 ? (
          <div className="text-sm space-y-1">
            <div className="text-xs text-slate-600">
              שטח {quote.areaM2} מ״ר · לחיוב {quote.chargeableM2} מ״ר
            </div>
            <ul className="text-xs text-slate-700 space-y-0.5">
              {quote.parts.map((p, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>{eklienPartSellText(p, defaults)}</span>
                  <bdi className="tabular-nums">{ils.format(p.usd * factor)}</bdi>
                </li>
              ))}
            </ul>
            {quote.confirm.map((c) => (
              <div key={c} className="text-xs text-amber-700">⚠ {c}</div>
            ))}
            <div className="border-t border-sky-200 pt-1 flex flex-wrap justify-between gap-2 text-sm">
              <span>
                מחיר ליח׳: <span className="font-semibold text-sky-900">{ils.format(unitSell(quote.unitUsd))}</span>
              </span>
              {qty > 1 && (
                <span>
                  {qty} יח׳: <span className="font-semibold text-sky-900">{ils.format(unitSell(quote.unitUsd) * qty)}</span>
                </span>
              )}
            </div>
            {outdated ? (
              <div className="text-xs text-amber-800">
                המחיר בשורה חושב לפי הגדרות EKLIEN קודמות.{" "}
                <button type="button" className="underline" onClick={reprice}>
                  עדכון לפי ההגדרות
                </button>
              </div>
            ) : (
              line.manualUnitPrice !== String(quote.unitSellIls) && (
                <div className="text-xs text-amber-800">
                  המחיר ליח׳ בשורה שונה מהחישוב ({line.manualUnitPrice || "—"}).{" "}
                  <button type="button" className="underline" onClick={reprice}>
                    החזר למחיר המחושב
                  </button>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="text-xs text-slate-600">הזינו רוחב וגובה כדי לחשב מחיר.</div>
        )}
        {onOpenSettings && (
          <button type="button" className="text-[11px] text-slate-500 hover:text-slate-800 underline" onClick={onOpenSettings}>
            הגדרות EKLIEN בקטלוג
          </button>
        )}
      </div>
    </div>
  );
}
