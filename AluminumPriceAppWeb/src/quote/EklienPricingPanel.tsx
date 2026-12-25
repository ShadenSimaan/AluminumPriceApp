import { ltr } from "../rfq/bidi";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Minus, Plus } from "lucide-react";
import type { LineItem } from "../types";
import { parseLooseNumber } from "./pricing";
import {
  applyEklienToLine,
  CASEMENT_MIN_M2,
  computeEklienQuote,
  defaultEklienConfig,
  EKLIEN_BLIND_COLORS,
  EKLIEN_BLIND_GLASS,
  eklienPartSellText,
  eklienSellIls,
  findEklienSeries,
  glassTracksOf,
  hasIncludedScreen,
  screenNeedsSolution,
  type EklienDefaults,
  type EklienGlassOptionId,
  type EklienLineConfig,
} from "./eklienPricing";
import { eklienConfigForSeries } from "./eklienCatalog";
import { withEklienDrawing } from "./eklienShape";
import { EklienSeriesCards } from "./EklienSeriesCards";
import { EKLIEN_UNIT_LABELS, eklienOptionsForSeries, glassUpgradeUsd, type EklienOption } from "./eklienOptions";

/** Glass build-ups ("5+(9A–18A)+5") read left to right inside the Hebrew name. */
const withLtrCodes = (name: string) => name.replace(/\d[\dA-Za-z.()–-]*(\+[\dA-Za-z.()–-]+)+/g, ltr);

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

/** − n + stepper (whole numbers). */
function Stepper({ label, value, onChange, min = 0, max = 20 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-slate-700">{label}</span>
      <div className="flex items-center rounded-lg border border-slate-300 bg-white">
        <button type="button" className="p-1.5 text-slate-600 disabled:opacity-30" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} aria-label="פחות">
          <Minus className="w-4 h-4" />
        </button>
        <span className="w-7 text-center tabular-nums font-semibold">{value}</span>
        <button type="button" className="p-1.5 text-slate-600 disabled:opacity-30" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label="יותר">
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/** A picture tile: image, name, price or "כלול", and the selected state. */
function OptionTile({
  option,
  selected,
  price,
  onClick,
  badge,
  explain,
}: {
  option: Pick<EklienOption, "id" | "nameHe" | "model" | "image" | "descriptionHe" | "review">;
  selected: boolean;
  price: string;
  onClick?: () => void;
  /** Small note under the price ("נכלל אוטומטית"). */
  badge?: string;
  /** Shows the description on the tile, for options a name and a picture do not explain. */
  explain?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      title={option.descriptionHe}
      aria-pressed={selected}
      data-option={option.id}
      className={`relative flex flex-col shrink-0 w-[8.25rem] sm:w-auto rounded-xl border bg-white p-1.5 text-start transition ${
        selected ? "border-sky-600 ring-2 ring-sky-600/30" : "border-slate-200 hover:border-slate-400"
      } ${onClick ? "cursor-pointer" : "cursor-default"}`}
    >
      {selected && (
        <span className="absolute top-1 end-1 rounded-full bg-sky-600 text-white p-0.5">
          <Check className="w-3 h-3" />
        </span>
      )}
      <div className="h-16 rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden">
        {option.image ? <img src={option.image} alt="" className="max-h-16 max-w-full object-contain" loading="lazy" /> : <span className="text-[10px] text-slate-400">אין תמונה</span>}
      </div>
      <div className="mt-1 text-[12px] font-semibold leading-tight line-clamp-2">{withLtrCodes(option.nameHe)}</div>
      {option.model && <div className="text-[10px] text-slate-500 leading-tight" dir="ltr">{option.model}</div>}
      {explain && <div className="mt-0.5 text-[11px] leading-snug text-slate-600">{option.descriptionHe}</div>}
      <div className={`mt-0.5 text-[11px] ${price === "כלול" || price === "ללא תוספת" ? "text-emerald-700" : "text-slate-700"}`}>{price}</div>
      {badge && <div className="text-[10px] text-slate-500">{badge}</div>}
      {option.review && (
        <span className="absolute top-1 start-1 h-2 w-2 rounded-full bg-amber-500" title={`לבדיקה פנימית: ${option.review}`} aria-label="מחיר לבדיקה" />
      )}
    </button>
  );
}

/** A supplier amount typed as the customer's price (₪ with the markup). */
function SellInput({ usd, factor, onChange }: { usd: number; factor: number; onChange: (usd: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-1">
      <input
        className="w-28 rounded-md bg-white border border-slate-300 px-2 py-1.5 text-sm"
        inputMode="decimal"
        value={text ?? String(Math.round(usd * factor))}
        onFocus={() => setText(usd > 0 ? String(Math.round(usd * factor)) : "")}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          onChange(factor > 0 ? Math.max(0, parseLooseNumber(e.target.value)) / factor : 0);
        }}
      />
      <span className="text-xs text-slate-500">₪</span>
    </span>
  );
}

function Segmented({ label, value, options, onChange }: { label: string; value: string; options: { id: string; label: string }[]; onChange: (id: string) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-slate-300 bg-white p-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} className={`rounded-md px-2.5 py-1 text-sm ${o.id === value ? "bg-sky-600 text-white" : "text-slate-700"}`} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Choice({ label, empty, value, options, onChange }: { label: string; empty: string; value: string | undefined; options: string[]; onChange: (v: string | undefined) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-slate-700">{label}</span>
      <select className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-slate-800">{title}</span>
        {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
      </div>
      <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-4 lg:grid-cols-5 sm:overflow-visible">{children}</div>
    </div>
  );
}

/**
 * EKLIEN picker inside the item dialog: series, mechanism, glass, screens, blinds, motors and additions as picture
 * tiles, only the ones that fit the chosen series. Every price shown is the customer price (₪, with the markup), so the
 * screen can be shown to a customer; the supplier prices, the rate and the markup live in the EKLIEN settings.
 * Required hardware (the opening sash fittings) is added automatically and charged once.
 */
export function EklienPricingPanel({
  line,
  onChange,
  defaults,
  onOpenSettings,
  showSeries = true,
}: {
  line: LineItem;
  onChange: (line: LineItem) => void;
  defaults: EklienDefaults;
  /** Opens the EKLIEN settings (catalog). */
  onOpenSettings?: () => void;
  /** Off where the series was already chosen in the product step. */
  showSeries?: boolean;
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
    onChange(withEklienDrawing(applyEklienToLine(line, withSettings({ ...cfg, ...patch }), parseLooseNumber)));
  };

  /** Customer price factor: ₪ per supplier USD, with the markup. */
  const factor = defaults.usdToIls * (1 + defaults.markupPercent / 100);
  const sell = (usd: number) => eklienSellIls(usd, defaults);
  const priceText = (usd: number | null, unit: EklienOption["unit"], included = "כלול") =>
    usd == null ? "מחיר לא אושר" : usd === 0 ? included : `+₪${sell(usd).toLocaleString("he-IL")} ${EKLIEN_UNIT_LABELS[unit]}`;
  /** What an option costs for the size of this window, so options priced per m² and per unit can be compared. */
  const thisWindow = (usd: number | null, unit: EklienOption["unit"]) =>
    usd && quote && quote.areaM2 > 0 ? `לחלון הזה: ₪${sell(unit === "m2" ? usd * quote.areaM2 : usd).toLocaleString("he-IL")}` : undefined;
  /** Unit price as the line gets it (cost in ₪ rounded, then the markup, whole shekels — as applyEklienToLine). */
  const unitSell = (unitUsd: number) => Math.round((Math.round(unitUsd * defaults.usdToIls * 100) / 100) * (1 + defaults.markupPercent / 100));

  const options = useMemo(() => (cfg ? eklienOptionsForSeries(cfg.seriesId, defaults) : []), [cfg, defaults]);

  if (!cfg) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          <span className="font-semibold">מחירון EKLIEN</span>
          <span className="text-slate-600"> — בחירת סדרה, מנגנון, זכוכית ותוספות עם חישוב מחיר אוטומטי</span>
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
  const slidingDoor = series.kind === "sliding_door";
  const qty = Math.max(0, parseLooseNumber(line.qty)) || 1;
  const opt = (id: string) => options.find((o) => o.id === id);
  const byCat = (cat: EklienOption["category"]) => options.filter((o) => o.category === cat);
  const outdated = cfg.usdToIls !== defaults.usdToIls || cfg.markupPercent !== defaults.markupPercent;
  const reprice = () => onChange(applyEklienToLine(line, withSettings(cfg), parseLooseNumber));
  const toggleGlassOption = (id: EklienGlassOptionId) =>
    update({ glassOptions: cfg.glassOptions.includes(id) ? cfg.glassOptions.filter((x) => x !== id) : [...cfg.glassOptions, id] });
  const setCustom = (id: string, n: number) => {
    const next = { ...(cfg.custom ?? {}) };
    if (n > 0) next[id] = n;
    else delete next[id];
    update({ custom: Object.keys(next).length ? next : undefined });
  };

  const hopo = opt(`mech:hopo-${series.id}`);
  const cmechDoor = opt(`mech:cmech-door-${series.id}`);
  const tiltTurn = opt(`mech:tilt-turn-${series.id}`);
  const cmechWindow = opt(`mech:cmech-window-${series.id}`);
  const stdSliding = opt("mech:std-sliding");
  const cmechSliding = opt("mech:cmech-sliding");
  const liftSets = byCat("liftSlide");
  const handles = byCat("handle");
  const customExtras = options.filter((o) => o.custom && o.category !== "handle");
  const screenOptions = byCat("screen").filter((o) => (casement ? (cfg.product === "door" ? o.id !== "screen:awr-fixed" : o.id !== "screen:awr-door-roller") : true));

  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 space-y-4" data-testid="eklien-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <img src="/brand/eklien-wordmark.png" alt="EKLIEN" className="h-4 w-auto" />
          <span className="text-sm font-semibold">בחירת מוצר ותוספות EKLIEN</span>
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

      {showSeries && (
        <EklienSeriesCards
          value={series.id}
          defaults={defaults}
          onPick={(id) => {
            if (id === series.id) return;
            const next = eklienConfigForSeries(id, cfg, undefined, defaults);
            const s = findEklienSeries(id)!;
            onChange(withEklienDrawing(applyEklienToLine(line, withSettings({ ...next, cmech: false, liftSlideSet: next.liftSlide ? next.liftSlideSet : undefined, tiltTurn: s.kind === "casement" ? next.tiltTurn : false }), parseLooseNumber)));
          }}
        />
      )}

      <div className="grid gap-2 sm:grid-cols-2 rounded-lg bg-slate-50 p-2">
        {casement ? (
          <>
            <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-0.5 text-sm w-fit">
              {(["window", "door"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={cfg.product === p}
                  className={`px-3 py-1 rounded-md ${cfg.product === p ? "bg-sky-600 text-white" : "text-slate-700"}`}
                  onClick={() => update({ product: p, tiltTurn: p === "window" ? cfg.tiltTurn : false, cmech: p === "window" ? cfg.cmech : false, screens: 0 })}
                >
                  {p === "window" ? `חלון (מינ׳ ${CASEMENT_MIN_M2.window} מ״ר)` : `דלת (מינ׳ ${CASEMENT_MIN_M2.door} מ״ר)`}
                </button>
              ))}
            </div>
            <Stepper label="כנפיים נפתחות" value={cfg.operableSashes} onChange={(n) => update({ operableSashes: n })} />
          </>
        ) : (
          <>
            <Stepper label={`כנפי זכוכית (מינ׳ ${series.minM2PerPanel} מ״ר לכנף)`} value={cfg.panels} min={1} max={8} onChange={(n) => update({ panels: n, glassTracks: undefined, panelShares: undefined })} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="eklien-tracks">
              <span className="text-slate-700">{series.tracks} מסילות</span>
              {series.tracks === 3 && cfg.panels >= 3 ? (
                <Segmented
                  label="מסילות לזכוכית"
                  value={String(glassTracksOf(series, cfg))}
                  options={[{ id: "2", label: "זכוכית על 2" }, { id: "3", label: "זכוכית על 3" }]}
                  onChange={(v) => update({ glassTracks: Number(v) })}
                />
              ) : (
                <span className="text-slate-500">{hasIncludedScreen(series, cfg) ? `זכוכית על ${glassTracksOf(series, cfg)}, רשת על המסילה הפנויה` : `זכוכית על ${glassTracksOf(series, cfg)}`}</span>
              )}
            </div>
          </>
        )}
        <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600 sm:col-span-2">
          {series.specs.map((s) => (
            <span key={s.label} className="rounded-full bg-white border border-slate-200 px-2 py-0.5">
              {s.label}: <bdi>{s.value}</bdi>
            </span>
          ))}
        </div>
      </div>

      {cfg.liftSlide && cfg.liftSlideSet && (
        <Stepper label={cfg.liftSlideSet === "yihuijia-electric" ? "כנפיים חשמליות בפתח" : "ערכות הרמה והזזה בפתח"} value={Math.max(1, cfg.liftSlideCount ?? 1)} min={1} max={8} onChange={(n) => update({ liftSlideCount: n })} />
      )}

      {casement ? (
        cfg.operableSashes > 0 && (
          <Row title="מנגנון ופרזול" hint="הפרזול לכל כנף נפתחת נכלל אוטומטית">
            {cfg.product === "door"
              ? cmechDoor && <OptionTile option={cmechDoor} selected price={priceText(cmechDoor.usd, cmechDoor.unit)} badge="נכלל אוטומטית" />
              : hopo && <OptionTile option={hopo} selected price={priceText(hopo.usd, hopo.unit)} badge="נכלל אוטומטית" />}
            {cfg.product === "window" && tiltTurn && (
              <OptionTile option={tiltTurn} selected={Boolean(cfg.tiltTurn)} price={priceText(tiltTurn.usd, tiltTurn.unit, "ללא תוספת")} onClick={() => update({ tiltTurn: !cfg.tiltTurn })} />
            )}
            {cfg.product === "window" && cmechWindow && (
              <OptionTile option={cmechWindow} selected={Boolean(cfg.cmech)} price={priceText(cmechWindow.usd, cmechWindow.unit)} onClick={() => update({ cmech: !cfg.cmech })} />
            )}
          </Row>
        )
      ) : (
        <Row title={slidingDoor ? "מנגנון הזזה" : "פרזול"} hint={slidingDoor ? "הזזה רגילה, הרם הזז או הזזה חשמלית" : undefined}>
          {stdSliding && (
            <OptionTile
              option={stdSliding}
              selected={!cfg.liftSlide}
              price="כלול"
              onClick={slidingDoor ? () => update({ liftSlide: false, liftSlideSet: undefined, liftSlideCount: undefined }) : undefined}
            />
          )}
          {slidingDoor &&
            liftSets.map((o) => {
              const setId = o.id.slice(3);
              return (
                <OptionTile
                  key={o.id}
                  option={o}
                  selected={cfg.liftSlide && cfg.liftSlideSet === setId}
                  price={priceText(o.usd, o.unit)}
                  badge={/-2$/.test(setId) ? "ידית נעילה דו־צדדית" : setId.includes("electric") ? "חשמלי" : "ידית + משיכה"}
                  onClick={() => (cfg.liftSlide && cfg.liftSlideSet === setId ? update({ liftSlide: false, liftSlideSet: undefined, liftSlideCount: undefined }) : update({ liftSlide: true, liftSlideSet: setId }))}
                />
              );
            })}
          {cmechSliding && slidingDoor && (
            <OptionTile option={cmechSliding} selected={Boolean(cfg.cmech)} price={priceText(cmechSliding.usd, cmechSliding.unit)} onClick={() => update({ cmech: !cfg.cmech })} />
          )}
        </Row>
      )}

      <Row title="זכוכית" hint="תוספת לעומת הזכוכית הכלולה">
        {byCat("glass")
          .filter((o) => o.id.startsWith("glass:std-") || !o.id.startsWith("glass:std"))
          .map((o) => {
            const std = o.id.startsWith("glass:std-");
            const glassId = std ? "standard" : o.id.slice("glass:".length);
            const diff = std ? 0 : glassUpgradeUsd(series, glassId);
            return (
              <OptionTile
                key={o.id}
                option={o}
                selected={cfg.glassId === glassId}
                price={std ? "כלול" : diff > 0 ? `+₪${sell(diff).toLocaleString("he-IL")} למ״ר` : "ללא תוספת"}
                onClick={() => update({ glassId })}
              />
            );
          })}
      </Row>
      <Row title="שדרוגי זכוכית">
        {byCat("glassOption").map((o) => (
          <OptionTile key={o.id} option={o} selected={cfg.glassOptions.includes(o.id.slice(5) as EklienGlassOptionId)} price={priceText(o.usd, o.unit)} onClick={() => toggleGlassOption(o.id.slice(5) as EklienGlassOptionId)} />
        ))}
        <OptionTile
          option={{ id: "gopt:uv", nameHe: "הגנת UV", descriptionHe: "ציפוי או שכבה נגד קרינת UV. אין לו מחיר במחירון הספק.", image: undefined, review: "אין מחיר במחירון" }}
          selected={Boolean(cfg.uv)}
          price="לפי הצעת הספק"
          onClick={() => update({ uv: !cfg.uv })}
        />
      </Row>

      <Row title="ידית" hint={handles.length ? undefined : "ידית הסדרה כלולה · ידיות נוספות מוסיפים בהגדרות EKLIEN"}>
        <OptionTile
          option={{ id: "handle:standard", nameHe: "ידית סטנדרטית של הסדרה", descriptionHe: "הידית הכלולה בפרזול הסדרה.", image: undefined }}
          selected={!cfg.handleId}
          price="כלול"
          onClick={handles.length ? () => update({ handleId: undefined }) : undefined}
        />
        {handles.map((o) => (
          <OptionTile key={o.id} option={o} selected={cfg.handleId === o.id} price={priceText(o.usd, o.unit)} onClick={() => update({ handleId: cfg.handleId === o.id ? undefined : o.id })} />
        ))}
      </Row>

      <Row title="רשתות נגד חרקים">
        {screenOptions.map((o) => {
          const isSeriesScreen = o.id === `screen:${series.id}` || o.id === "screen:awr-fixed" || o.id === "screen:awr-door-roller";
          if (isSeriesScreen) {
            if (series.screen?.included) {
              const free = glassTracksOf(series, cfg) < (series.tracks ?? 0);
              return (
                <OptionTile
                  key={o.id}
                  option={o}
                  selected={hasIncludedScreen(series, cfg)}
                  price="כלול"
                  badge={free ? "על המסילה הפנויה" : "אין מסילה פנויה"}
                  onClick={free ? () => update({ noScreen: !cfg.noScreen }) : undefined}
                />
              );
            }
            return (
              <OptionTile
                key={o.id}
                option={o}
                selected={cfg.screens > 0}
                price={priceText(o.usd, o.unit)}
                badge={cfg.screens > 1 ? `${cfg.screens} רשתות ליחידה` : undefined}
                onClick={() => update({ screens: cfg.screens > 0 ? 0 : casement ? Math.max(1, cfg.operableSashes) : 1 })}
              />
            );
          }
          if (o.id === "screen:folding") return <OptionTile key={o.id} option={o} selected={Boolean(cfg.foldingMesh)} price={priceText(o.usd, o.unit)} onClick={() => update({ foldingMesh: !cfg.foldingMesh })} />;
          if (o.id === "screen:retract-m2" || o.id === "screen:retract-unit") {
            const kind = o.id.endsWith("m2") ? "m2" : "unit";
            return (
              <OptionTile key={o.id} option={o} explain badge={thisWindow(o.usd, o.unit)} selected={cfg.retractableScreen === kind} price={priceText(o.usd, o.unit)} onClick={() => update({ retractableScreen: cfg.retractableScreen === kind ? undefined : kind })} />
            );
          }
          return null;
        })}
      </Row>
      {screenOptions.some((o) => o.id === "screen:retract-m2") && screenOptions.some((o) => o.id === "screen:retract-unit") && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700" data-testid="eklien-side-screens-note">
          <b>שתי הרשתות הנגללות לצד:</b> שתיהן נמשכות משמאל לימין. אלה שני דגמים של הספק: באחד משלמים לפי גודל החלון, ובשני מחיר אחד לכל חלון. את הדגם המתאים מאשרים מול הספק לפני ההזמנה.
        </p>
      )}
      {screenNeedsSolution(series, cfg) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-950" role="alert" data-testid="eklien-screen-solution">
          <p className="font-semibold">הזכוכית תופסת את המסילה השלישית, ולכן אין מקום לרשת הנגררת.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => update({ foldingMesh: true })}>רשת מתקפלת</button>
            <button type="button" className="btn btn-secondary" onClick={() => update({ retractableScreen: "m2" })}>רשת נגללת לצד</button>
            <button type="button" className="btn btn-secondary" onClick={() => update({ noScreen: true })}>בלי רשת</button>
          </div>
        </div>
      )}
      {cfg.screens > 0 && !series.screen?.included && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Stepper label="מספר רשתות ליחידה" value={cfg.screens} min={1} max={8} onChange={(n) => update({ screens: n })} />
          {slidingDoor && (
            <label className="flex items-center justify-between gap-2 text-sm">
              <span className="text-slate-700">מחיר לרשת, אחרי אישור הספק</span>
              <SellInput usd={cfg.screenUsd ?? 0} factor={factor} onChange={(usd) => update({ screenUsd: usd > 0 ? usd : undefined })} />
            </label>
          )}
        </div>
      )}

      <Row title="צילונים, הצללה ומנועים">
        {opt("blinds:integrated") && (
          <OptionTile option={opt("blinds:integrated")!} selected={Boolean(cfg.blinds)} price={priceText(opt("blinds:integrated")!.usd, "m2")} onClick={() => update({ blinds: !cfg.blinds, blindsMotors: cfg.blinds ? 0 : cfg.blindsMotors })} />
        )}
        {cfg.blinds && opt("motor:blinds") && (
          <OptionTile
            option={opt("motor:blinds")!}
            selected={(cfg.blindsMotors ?? 0) > 0}
            price={priceText(opt("motor:blinds")!.usd, "unit")}
            badge={(cfg.blindsMotors ?? 0) > 1 ? `${cfg.blindsMotors} מנועים` : undefined}
            onClick={() => update({ blindsMotors: (cfg.blindsMotors ?? 0) > 0 ? 0 : Math.max(1, casement ? cfg.operableSashes || 1 : cfg.panels) })}
          />
        )}
        {opt("shade:ext-blind") && (
          <OptionTile option={opt("shade:ext-blind")!} explain badge={thisWindow(opt("shade:ext-blind")!.usd, "m2")} selected={Boolean(cfg.extBlind)} price={priceText(opt("shade:ext-blind")!.usd, "m2")} onClick={() => update({ extBlind: !cfg.extBlind, extBlindMotor: cfg.extBlind ? false : cfg.extBlindMotor })} />
        )}
        {cfg.extBlind && opt("motor:ext-blind") && (
          <OptionTile option={opt("motor:ext-blind")!} selected={Boolean(cfg.extBlindMotor)} price={priceText(opt("motor:ext-blind")!.usd, "unit")} onClick={() => update({ extBlindMotor: !cfg.extBlindMotor })} />
        )}
      </Row>
      {cfg.blinds && (
        <div className="grid gap-2 sm:grid-cols-2">
          {(cfg.blindsMotors ?? 0) > 0 && <Stepper label="מנועים לצילון ליחידה" value={cfg.blindsMotors ?? 0} min={1} max={8} onChange={(n) => update({ blindsMotors: n })} />}
          <Choice label="גוון הרפפות" empty="לא נבחר" value={cfg.blindsColor} options={EKLIEN_BLIND_COLORS} onChange={(v) => update({ blindsColor: v })} />
          <Choice label="זכוכית לצילון" empty="לאישור הספק" value={cfg.blindsGlass} options={EKLIEN_BLIND_GLASS} onChange={(v) => update({ blindsGlass: v })} />
        </div>
      )}

      {customExtras.length > 0 && (
        <Row title="תוספות נוספות">
          {customExtras.map((o) => {
            const n = cfg.custom?.[o.id] ?? 0;
            return (
              <OptionTile
                key={o.id}
                option={o}
                selected={n > 0 || o.status === "required"}
                price={priceText(o.usd, o.unit)}
                badge={o.status === "required" ? "נכלל אוטומטית" : n > 1 ? `× ${n}` : undefined}
                onClick={o.status === "required" ? undefined : () => setCustom(o.id, n > 0 ? 0 : 1)}
              />
            );
          })}
        </Row>
      )}

      <label className="flex items-center justify-between gap-2 text-sm">
        <span className="text-slate-700">תוספת ידנית ליחידה</span>
        <span className="flex items-center gap-1">
          <SellInput usd={cfg.extraUsd} factor={factor} onChange={(usd) => update({ extraUsd: usd, ...(usd > 0 ? {} : { extraNote: undefined }) })} />
        </span>
      </label>
      {cfg.extraUsd > 0 && (
        <label className="grid gap-1 text-sm">
          <span className="text-slate-700">עבור מה התוספת (פנימי)</span>
          <input className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" value={cfg.extraNote ?? ""} onChange={(e) => update({ extraNote: e.target.value || undefined })} />
        </label>
      )}

      {/* Customer prices only (₪ with the markup). The supplier's costs are in the EKLIEN settings. */}
      <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 space-y-2">
        {quote?.unpriced ? (
          <p className="text-sm text-amber-900">
            {series.name}: הספק עדיין לא אישר מחיר ומינימום, ולכן לא חושב מחיר. אחרי האישור מזינים אותם בהגדרות EKLIEN, או מקלידים מחיר ליחידה בשורה הזו.
          </p>
        ) : quote && quote.areaM2 > 0 ? (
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
            {quote.confirm.length > 0 && (
              <div className="rounded-md bg-amber-50 border border-amber-200 p-1.5 space-y-0.5" data-testid="eklien-review">
                <div className="text-[11px] font-semibold text-amber-800">לבדיקה פנימית (לא מופיע ללקוח)</div>
                {quote.confirm.map((c) => (
                  <div key={c} className="text-xs text-amber-800">⚠ {c}</div>
                ))}
              </div>
            )}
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
