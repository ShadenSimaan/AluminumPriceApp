import React from "react";
import { Check, ChevronLeft, LayoutGrid, Pencil, Search } from "lucide-react";
import type { Manufacturer, Profile } from "../types";
import type { RfqItem, RfqOpeningType } from "../rfq/types";
import { buildDiagram } from "../rfq/diagram";
import { DiagramSvg } from "../rfq/RfqDiagram";
import ManufacturerBadge from "./ManufacturerBadge";
import { EklienSeriesCards } from "./EklienSeriesCards";
import { eklienSeriesForProfile } from "./eklienCatalog";
import type { EklienDefaults } from "./eklienPricing";
import { EKLEIN_ID } from "./manufacturers";
import { ShapeThumb } from "./ItemShapePicker";
import { seriesInfo, type ShutterKind } from "./profileSpec";
import type { ShapeStructure } from "./profileWindow";
import {
  NO_MANUFACTURER,
  OPENING_GROUPS,
  configKeyOf,
  configOptions,
  profileGroup,
  profileManufacturer,
  profileSeries,
  sampleConfiguration,
  shutterChoices,
  shutterLabel,
  shutterOf,
  type ConfigOption,
  type OpeningGroup,
} from "./productConfig";

export type WizardShape = { type: RfqOpeningType; panels: number; structure: ShapeStructure };

const fmtPrice = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });
const NO_SERIES = "__none__";
const productsCount = (n: number) => (n === 1 ? "מוצר אחד" : `${n} מוצרים`);

const GROUP_THUMB: Partial<Record<OpeningGroup, RfqOpeningType>> = {
  sliding: "sliding_window",
  casement: "casement_window",
  lift_slide: "sliding_door",
  fixed: "fixed_window",
  entrance_door: "hinged_door_single",
};

type Step = "mfr" | "eklien" | "group" | "series" | "config" | "variant";

const tile =
  "rounded-xl border bg-white text-right p-2.5 min-h-[56px] transition-colors hover:border-sky-400 hover:bg-sky-50/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";
const tileOn = "border-sky-500 ring-1 ring-sky-500 bg-sky-50";

function ConfigTile({ opt, on, onClick }: { opt: ConfigOption; on: boolean; onClick: () => void }) {
  const spec = React.useMemo(
    () => buildDiagram(sampleConfiguration(opt), { width: 120, height: 90, customPlaceholder: "", showDimensions: false, showReference: false }),
    [opt]
  );
  return (
    <button type="button" role="radio" aria-checked={on} className={`${tile} ${on ? tileOn : "border-slate-200"} grid gap-1.5`} onClick={onClick}>
      <span className="h-20 sm:h-24 flex items-center justify-center">
        <DiagramSvg spec={spec} className="h-full w-auto max-w-full" />
      </span>
      <span className="text-[13px] leading-tight font-medium text-slate-800">{opt.label}</span>
    </button>
  );
}

/**
 * Step-by-step product choice for a quote line: manufacturer → opening type → series → configuration (drawn) →
 * shutter / price-list variant. Every choice comes from the price list, so a series offers only what it makes and
 * the makers never mix. Once a product is chosen the steps fold into a summary.
 */
export default function ProductWizard({
  profiles,
  manufacturers,
  profileId,
  configuration,
  onPick,
  onManufacturerChange,
  eklienDefaults,
  searchView,
}: {
  profiles: Profile[];
  manufacturers: Manufacturer[];
  /** Chosen price-list profile (an EKLIEN line: the profile of its series). */
  profileId: string | undefined;
  configuration: RfqItem | undefined;
  onPick: (profileId: string, shape?: WizardShape) => void;
  /** Another maker was chosen: selections of the previous one are cleared. */
  onManufacturerChange: (manufacturerId: string) => void;
  /** Rate and markup, for the starting prices of the EKLIEN series. */
  eklienDefaults: EklienDefaults;
  /** Search by name (the full price list), for anything the steps do not reach. */
  searchView: React.ReactNode;
}) {
  const chosen = profiles.find((p) => p.id === profileId);
  const [open, setOpen] = React.useState(!chosen);
  const [searching, setSearching] = React.useState(false);
  const [mfr, setMfr] = React.useState<string | undefined>(chosen ? profileManufacturer(chosen) : undefined);
  const [group, setGroup] = React.useState<OpeningGroup | undefined>(chosen ? profileGroup(chosen) : undefined);
  const [series, setSeries] = React.useState<string | undefined>(chosen ? profileSeries(chosen) || NO_SERIES : undefined);
  const [cfgKey, setCfgKey] = React.useState<string | undefined>(configKeyOf(configuration));
  const [shutter, setShutter] = React.useState<ShutterKind | undefined>(chosen ? shutterOf(chosen) : undefined);
  const chosenSeries = eklienSeriesForProfile(chosen)?.id;
  const [step, setStep] = React.useState<Step>(() => (chosenSeries ? "eklien" : chosen ? "config" : "mfr"));
  /** EKLIEN: the seven series are shown at once; a product that is no series is found by searching. */
  const eklienProfile = (seriesId: string) => usable.find((p) => eklienSeriesForProfile(p)?.id === seriesId);

  // A product chosen elsewhere (search, edit of another line) moves the steps to it.
  React.useEffect(() => {
    if (!chosen) return;
    setMfr(profileManufacturer(chosen));
    setGroup(profileGroup(chosen));
    setSeries(profileSeries(chosen) || NO_SERIES);
    setShutter(shutterOf(chosen));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the chosen profile only
  }, [chosen?.id]);
  React.useEffect(() => {
    const k = configKeyOf(configuration);
    if (k) setCfgKey(k);
  }, [configuration]);

  const usable = React.useMemo(() => profiles.filter((p) => p.name.trim()), [profiles]);
  const mfrIds = React.useMemo(() => {
    const ids = [...new Set(usable.map(profileManufacturer))];
    const order = new Map(manufacturers.map((m, i) => [m.id, i]));
    return ids.sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
  }, [usable, manufacturers]);
  const ofMfr = React.useMemo(() => usable.filter((p) => profileManufacturer(p) === mfr), [usable, mfr]);
  const groups = React.useMemo(() => OPENING_GROUPS.filter((g) => ofMfr.some((p) => profileGroup(p) === g.id)), [ofMfr]);
  const ofGroup = React.useMemo(() => ofMfr.filter((p) => profileGroup(p) === group), [ofMfr, group]);
  const seriesList = React.useMemo(() => {
    const map = new Map<string, Profile[]>();
    for (const p of ofGroup) {
      const k = profileSeries(p) || NO_SERIES;
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    return [...map.entries()]
      .map(([code, list]) => ({ code, list, min: Math.min(...list.map((p) => p.unitPrice).filter((n) => n > 0)) }))
      .sort((a, b) => (a.code === NO_SERIES ? 1 : b.code === NO_SERIES ? -1 : a.code.localeCompare(b.code, "he", { numeric: true })));
  }, [ofGroup]);
  const ofSeries = React.useMemo(() => ofGroup.filter((p) => (profileSeries(p) || NO_SERIES) === series), [ofGroup, series]);
  const options = React.useMemo(() => (group === "other" ? [] : configOptions(ofSeries)), [ofSeries, group]);
  const option = options.find((o) => o.key === cfgKey);
  const candidates = React.useMemo(() => {
    const ids = option ? new Set(option.profileIds) : null;
    return ofSeries.filter((p) => !ids || ids.has(p.id));
  }, [ofSeries, option]);
  const shutters = shutterChoices(candidates);
  const variants = candidates.filter((p) => shutters.length < 2 || !shutter || shutterOf(p) === shutter);

  const mfrName = (id: string | undefined) =>
    id === NO_MANUFACTURER ? "ללא חברה" : manufacturers.find((m) => m.id === id)?.name ?? "";

  function chooseMfr(id: string) {
    if (id !== mfr) {
      setGroup(undefined);
      setSeries(undefined);
      setCfgKey(undefined);
      setShutter(undefined);
      if (chosen && profileManufacturer(chosen) !== id) onManufacturerChange(id);
    }
    setMfr(id);
    setStep(id === EKLEIN_ID && usable.some((p) => eklienSeriesForProfile(p)) ? "eklien" : "group");
  }
  function chooseGroup(g: OpeningGroup) {
    if (g !== group) {
      setSeries(undefined);
      setCfgKey(undefined);
    }
    setGroup(g);
    const list = ofMfr.filter((p) => profileGroup(p) === g);
    const codes = [...new Set(list.map((p) => profileSeries(p) || NO_SERIES))];
    if (codes.length === 1) {
      setSeries(codes[0]);
      setStep(g === "other" ? "variant" : "config");
    } else setStep("series");
  }
  function chooseSeries(code: string) {
    if (code !== series) setCfgKey(undefined);
    setSeries(code);
    setStep(group === "other" ? "variant" : "config");
  }
  function finish(p: Profile, opt: ConfigOption | undefined) {
    onPick(p.id, opt ? { type: opt.type, panels: opt.panels, structure: opt.structure } : undefined);
    setOpen(false);
  }
  function chooseConfig(opt: ConfigOption) {
    setCfgKey(opt.key);
    const list = ofSeries.filter((p) => opt.profileIds.includes(p.id));
    // Keep the current variant when it makes this configuration too (only the drawing changes).
    if (chosen && list.some((p) => p.id === chosen.id) && list.length > 1) {
      onPick(chosen.id, { type: opt.type, panels: opt.panels, structure: opt.structure });
      setStep("variant");
      return;
    }
    if (list.length === 1) finish(list[0], opt);
    else setStep("variant");
  }
  function chooseShutter(k: ShutterKind) {
    setShutter(k);
    const list = candidates.filter((p) => shutterOf(p) === k);
    if (list.length === 1) finish(list[0], option);
  }

  if (searching) {
    return (
      <div className="grid gap-2">
        <button type="button" className="justify-self-start text-sm text-sky-700 hover:underline inline-flex items-center gap-1" onClick={() => setSearching(false)}>
          <LayoutGrid className="w-4 h-4" aria-hidden />
          בחירה לפי שלבים
        </button>
        {searchView}
      </div>
    );
  }

  if (chosen && !open) {
    const cfgLabel = option?.label;
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-start gap-3">
        <div className="min-w-0 flex-1 grid gap-1">
          <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600">
            {chosen.manufacturerId ? <ManufacturerBadge manufacturer={manufacturers.find((m) => m.id === chosen.manufacturerId)} className="h-4" /> : null}
            {!chosenSeries && <span>{OPENING_GROUPS.find((g) => g.id === profileGroup(chosen))?.label}</span>}
            {profileSeries(chosen) && <span>{chosenSeries ? "" : "· "}סדרה {profileSeries(chosen)}</span>}
            {cfgLabel && <span>· {cfgLabel}</span>}
          </div>
          <div className="font-medium text-slate-900 break-words">{chosen.name}</div>
          {chosen.unitPrice > 0 && <div className="text-xs text-slate-500">₪{fmtPrice.format(chosen.unitPrice)} למ״ר</div>}
        </div>
        <button
          type="button"
          className="shrink-0 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm hover:bg-slate-50 inline-flex items-center gap-1"
          onClick={() => {
            setOpen(true);
            setStep(chosenSeries ? "eklien" : "config");
          }}
        >
          <Pencil className="w-3.5 h-3.5" aria-hidden />
          שינוי
        </button>
      </div>
    );
  }

  const crumbs: { step: Step; label: string }[] = [];
  if (mfr) crumbs.push({ step: "mfr", label: mfrName(mfr) });
  if (group && step !== "eklien") crumbs.push({ step: "group", label: OPENING_GROUPS.find((g) => g.id === group)?.label ?? "" });
  if (series && seriesList.length > 1 && step !== "eklien") crumbs.push({ step: "series", label: series === NO_SERIES ? "ללא סדרה" : `סדרה ${series}` });
  if (option && step === "variant") crumbs.push({ step: "config", label: option.label });

  const STEP_TITLES: Record<Step, string> = {
    mfr: "חברה",
    eklien: "סדרה",
    group: "סוג פתיחה",
    series: "סדרה",
    config: "תצורה",
    variant: group === "other" ? "מוצר" : "תריס וגרסה",
  };

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-1 flex-wrap text-sm">
        {crumbs.map((c) => (
          <React.Fragment key={c.step}>
            <button type="button" className="rounded-full bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-slate-700" onClick={() => setStep(c.step)}>
              {c.label}
            </button>
            <ChevronLeft className="w-3.5 h-3.5 text-slate-400" aria-hidden />
          </React.Fragment>
        ))}
        <span className="font-medium text-slate-900 px-1">{STEP_TITLES[step]}</span>
        <span className="flex-1" />
        <button type="button" className="text-xs text-sky-700 hover:underline inline-flex items-center gap-1" onClick={() => setSearching(true)}>
          <Search className="w-3.5 h-3.5" aria-hidden />
          חיפוש לפי שם
        </button>
        {chosen && (
          <button type="button" className="text-xs text-slate-500 hover:underline ms-2" onClick={() => setOpen(false)}>
            סגירה
          </button>
        )}
      </div>

      {step === "mfr" && (
        <div role="radiogroup" aria-label="חברה" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {mfrIds.map((id) => {
            const m = manufacturers.find((x) => x.id === id);
            const count = usable.filter((p) => profileManufacturer(p) === id).length;
            return (
              <button key={id} type="button" role="radio" aria-checked={mfr === id} className={`${tile} ${mfr === id ? tileOn : "border-slate-200"} grid gap-1 justify-items-start`} onClick={() => chooseMfr(id)}>
                {m ? <ManufacturerBadge manufacturer={m} className="h-6" /> : <span className="font-medium">ללא חברה</span>}
                <span className="text-xs text-slate-500">{m?.name ?? ""} · {productsCount(count)}</span>
              </button>
            );
          })}
        </div>
      )}

      {step === "eklien" && (
        <EklienSeriesCards
          value={chosenSeries}
          defaults={eklienDefaults}
          onPick={(seriesId) => {
            const p = eklienProfile(seriesId);
            if (p) finish(p, undefined);
          }}
        />
      )}

      {step === "group" && (
        <div role="radiogroup" aria-label="סוג פתיחה" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {groups.map((g) => {
            const thumb = GROUP_THUMB[g.id];
            return (
              <button key={g.id} type="button" role="radio" aria-checked={group === g.id} className={`${tile} ${group === g.id ? tileOn : "border-slate-200"} flex items-center gap-2`} onClick={() => chooseGroup(g.id)}>
                <span className="w-14 shrink-0">{thumb ? <ShapeThumb type={thumb} /> : <LayoutGrid className="w-8 h-8 mx-auto text-slate-400" aria-hidden />}</span>
                <span className="grid">
                  <span className="font-medium text-slate-900">{g.label}</span>
                  <span className="text-[11px] text-slate-500 leading-tight">{g.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {step === "series" && (
        <div role="radiogroup" aria-label="סדרה" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {seriesList.map((s) => {
            const info = s.code === NO_SERIES ? undefined : seriesInfo(s.code);
            return (
              <button key={s.code} type="button" role="radio" aria-checked={series === s.code} className={`${tile} ${series === s.code ? tileOn : "border-slate-200"} grid gap-0.5`} onClick={() => chooseSeries(s.code)}>
                <span className="font-semibold text-slate-900" dir="auto">{s.code === NO_SERIES ? "ללא סדרה" : s.code}</span>
                <span className="text-[11px] text-slate-500">
                  {[info?.family, productsCount(s.list.length), Number.isFinite(s.min) ? `החל מ-${fmtPrice.format(s.min)} ₪ למ״ר` : ""].filter(Boolean).join(" · ")}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {step === "config" && (
        options.length ? (
          <div role="radiogroup" aria-label="תצורה" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {options.map((o) => (
              <ConfigTile key={o.key} opt={o} on={o.key === cfgKey} onClick={() => chooseConfig(o)} />
            ))}
          </div>
        ) : (
          <div className="grid gap-2">
            <p className="text-sm text-slate-500">לסדרה זו אין תצורות מוגדרות במחירון — בחרו מוצר:</p>
            {ofSeries.map((p) => (
              <VariantRow key={p.id} p={p} on={p.id === profileId} onClick={() => finish(p, undefined)} />
            ))}
          </div>
        )
      )}

      {step === "variant" && (
        <div className="grid gap-3">
          {shutters.length > 1 && (
            <div role="radiogroup" aria-label="תריס" className="flex flex-wrap gap-2">
              {shutters.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={shutter === k}
                  className={`px-3 py-2 rounded-full border text-sm ${shutter === k ? "border-sky-500 bg-sky-50 text-sky-900 font-medium" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                  onClick={() => chooseShutter(k)}
                >
                  {shutterLabel(k)}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-1.5">
            {variants.map((p) => (
              <VariantRow key={p.id} p={p} on={p.id === profileId} onClick={() => finish(p, option)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function VariantRow({ p, on, onClick }: { p: Profile; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`rounded-lg border px-3 py-2.5 text-right flex items-center gap-2 ${on ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
      onClick={onClick}
    >
      {on && <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden />}
      <span className="flex-1 min-w-0 text-sm text-slate-900 break-words">{p.name}</span>
      {p.unitPrice > 0 && <span className="text-xs text-slate-500 tabular-nums shrink-0">{fmtPrice.format(p.unitPrice)} ₪ למ״ר</span>}
    </button>
  );
}
