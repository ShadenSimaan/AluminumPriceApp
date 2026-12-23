// The profile price list of the catalog page: one short line per product (name, price, cost, profit), grouped by
// company and series, with search and filters pinned to the top. Pressing a product opens everything else about it:
// name and company, its specification and cutting link, what the cost is made of, and the market-price check.
import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import type { AppState, Manufacturer, Profile } from "../types";
import type { ProductionState } from "../production/types";
import type { ProfileUnitCost } from "../production/profileUnitCost";
import { ProfileUnitCostDetails } from "../production/ProfileUnitCostCell";
import { ProfileMarketCell, ProfileMarketDetails } from "../market/ProfileMarket";
import { profileMarketStats } from "../market/profileCheck";
import ManufacturerBadge from "../quote/ManufacturerBadge";
import { groupProfilesByManufacturer } from "../quote/manufacturers";
import { CompanySelect } from "../quote/ProfileOptions";
import { ProfileSpecEditor, productionStatus } from "../quote/ProfileSpecPanel";
import { CATEGORY_LABELS, OPENING_LABELS, PRODUCT_CATEGORIES, type ProductCategory } from "../quote/profileSpec";
import { DEFAULT_EKLIEN_DEFAULTS } from "../quote/eklienPricing";
import { eklienPriceListSummary, eklienSeriesForProfile } from "../quote/eklienCatalog";
import { parseMoneyInput } from "../quote/pricing";
import { TextField } from "../production/ui";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const pct = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;
const NONE = "none";

export type ProfileDetailTab = "spec" | "cost" | "market";

/** What a m² costs us and leaves: the production estimate, or the supplier's price-list rate for ready-made EKLIEN. */
type RowCost = { cost: number; estimated: boolean; profit: number; margin: number | null; supplier?: { usd: number; rate: number } };

function rowCost(p: Profile, unit: ProfileUnitCost | undefined, usdToIls: number): RowCost | null {
  const series = eklienSeriesForProfile(p);
  if (series) {
    const cost = Math.round(series.usdPerM2 * usdToIls);
    const profit = p.unitPrice - cost;
    return { cost, estimated: false, profit, margin: p.unitPrice > 0 ? profit / p.unitPrice : null, supplier: { usd: series.usdPerM2, rate: usdToIls } };
  }
  return unit && unit.total > 0 ? { cost: unit.total, estimated: unit.estimatedTotal > 0.5, profit: unit.profit, margin: unit.margin } : null;
}

const profitTone = (m: number | null) =>
  m == null ? "bg-slate-50 text-slate-500" : m < 0 ? "bg-rose-50 text-rose-700" : m < 0.2 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800";

/** "חלון · הזזה" — the kind of product in words (the series is the heading above it). */
function kindText(p: Profile): string {
  const s = p.spec;
  if (!s) return "";
  return [CATEGORY_LABELS[s.category], s.opening && s.category !== "fixed" ? OPENING_LABELS[s.opening] : ""].filter(Boolean).join(" · ");
}

/** The product's name in two parts, so long names read easily: "EKLIEN AWR75" and "חלון / דלת ציר…". */
function splitName(name: string): [string, string] {
  const i = name.indexOf(" — ");
  return i > 0 ? [name.slice(0, i), name.slice(i + 3)] : [name, ""];
}

/** A series with one product that already says it in its name needs no heading of its own. */
const needsSeriesHeading = (g: { series: string; profiles: Profile[] }) =>
  g.profiles.length > 1 || !g.series || !g.profiles[0].name.replace(/[^\p{L}\d]/gu, "").includes(g.series.replace(/[^\p{L}\d]/gu, ""));

/** The profiles of one company under their series, in the list's order. */
function bySeries(profiles: Profile[]): { series: string; profiles: Profile[] }[] {
  const m = new Map<string, Profile[]>();
  for (const p of profiles) m.set(p.spec?.series ?? "", [...(m.get(p.spec?.series ?? "") ?? []), p]);
  return [...m.entries()]
    .map(([series, list]) => ({ series, profiles: list }))
    .sort((a, b) => (a.series ? 0 : 1) - (b.series ? 0 : 1) || a.series.localeCompare(b.series, "he", { numeric: true }));
}

export function ProfilePriceList({
  state,
  costs,
  marketRunning,
  openId,
  detail,
  onOpen,
  onNew,
  onUpdate,
  onDelete,
  onCheckMarket,
  onUpdateProduction,
}: {
  state: AppState;
  costs: Map<string, ProfileUnitCost>;
  marketRunning: ReadonlySet<string>;
  /** The product whose details are open, and on which tab. */
  openId: string | null;
  detail: ProfileDetailTab;
  onOpen: (id: string | null, detail?: ProfileDetailTab) => void;
  onNew: () => void;
  onUpdate: (id: string, patch: Partial<Profile>) => void;
  onDelete: (id: string) => void;
  onCheckMarket: (id: string) => void;
  onUpdateProduction: (fn: (p: ProductionState) => ProductionState) => void;
}) {
  const { profiles, manufacturers } = state;
  const [query, setQuery] = useState("");
  const [company, setCompany] = useState<string | null>(null);
  const [category, setCategory] = useState<ProductCategory | "">("");
  const usdToIls = (state.eklienDefaults ?? DEFAULT_EKLIEN_DEFAULTS).usdToIls;

  const companyKey = (p: Profile) => (manufacturers.some((m) => m.id === p.manufacturerId) ? p.manufacturerId! : NONE);
  const companies = [
    ...manufacturers.map((m) => ({ id: m.id, name: m.name, count: profiles.filter((p) => companyKey(p) === m.id).length })),
    { id: NONE, name: "ללא חברה", count: profiles.filter((p) => companyKey(p) === NONE).length },
  ].filter((c) => c.count);
  const categories = PRODUCT_CATEGORIES.filter((c) => profiles.some((p) => p.spec?.category === c));

  const words = query.trim().toLocaleLowerCase("he").split(/\s+/).filter(Boolean);
  // The open product stays in the list, so an edit to it never makes it disappear.
  const shown = profiles.filter((p) => {
    if (p.id === openId) return true;
    if (company && companyKey(p) !== company) return false;
    if (category && p.spec?.category !== category) return false;
    const text = [p.name, p.originalName, p.spec?.series, p.spec?.altSeries, kindText(p)].join(" ").toLocaleLowerCase("he");
    return words.every((w) => text.includes(w));
  });
  const groups = useMemo(() => groupProfilesByManufacturer(shown, manufacturers), [shown, manufacturers]);
  const filtered = Boolean(words.length || company || category);

  const chip = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition-colors ${active ? "border-sky-600 bg-sky-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"}`;

  return (
    <div className="flex flex-col gap-3 min-w-0" data-testid="profile-price-list">
      <div className="order-action-bar sticky z-30 grid gap-2 rounded-xl border border-slate-200 bg-white/95 p-2 sm:p-3 shadow-sm backdrop-blur">
        <div className="flex items-center gap-2">
          <label className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="text"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 ps-9 pe-9 text-sm"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש מוצר…"
              aria-label="חיפוש פרופיל"
            />
            {query && (
              <button type="button" className="absolute end-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700" onClick={() => setQuery("")} aria-label="ניקוי החיפוש">
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </label>
          <select className="w-28 sm:w-44 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" value={category} onChange={(e) => setCategory(e.target.value as ProductCategory | "")} aria-label="סוג מוצר">
            <option value="">כל הסוגים</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-primary shrink-0 px-2.5 sm:px-3.5" onClick={onNew} aria-label="פרופיל חדש">
            <Plus className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">פרופיל חדש</span>
          </button>
        </div>
        {companies.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="group" aria-label="חברה">
            <button type="button" className={chip(!company)} aria-pressed={!company} onClick={() => setCompany(null)}>
              הכל <span className="opacity-70">{profiles.length}</span>
            </button>
            {companies.map((c) => (
              <button key={c.id} type="button" className={chip(company === c.id)} aria-pressed={company === c.id} onClick={() => setCompany(company === c.id ? null : c.id)}>
                {c.name} <span className="opacity-70">{c.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {!shown.length && (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          {filtered ? "לא נמצאו פרופילים מתאימים." : "אין פרופילים."}
          {filtered && (
            <button type="button" className="ms-2 text-sky-700 underline" onClick={() => (setQuery(""), setCompany(null), setCategory(""))}>
              ניקוי הסינון
            </button>
          )}
        </div>
      )}

      {groups.map((g) => (
        <section key={g.manufacturer?.id ?? NONE} className="overflow-hidden rounded-xl border border-slate-200 bg-white" aria-label={g.manufacturer?.name ?? "ללא חברה"}>
          <header className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 sm:px-4 py-2.5">
            {g.manufacturer && <ManufacturerBadge manufacturer={g.manufacturer} className="h-6" />}
            <h3 className="font-semibold text-slate-800">{g.manufacturer?.name ?? "ללא חברה"}</h3>
            <span className="text-xs text-slate-500">{g.profiles.length} מוצרים</span>
          </header>
          <div className={`hidden md:grid ${COLUMNS} px-4 py-2 text-xs text-slate-500`} aria-hidden>
            <span>מוצר</span>
            <span>מחיר למ״ר</span>
            <span>עלות למ״ר</span>
            <span>רווח</span>
            <span />
          </div>
          {bySeries(g.profiles).map((s) => (
            <div key={s.series || NONE} className="border-t border-slate-100 first:border-t-0">
              {needsSeriesHeading(s) && (
                <h4 className="bg-slate-50/70 px-3 sm:px-4 py-1.5 text-sm font-semibold text-sky-800">{s.series ? `סדרה ${s.series}` : "ללא סדרה"}</h4>
              )}
              <ul className="divide-y divide-slate-100">
                {s.profiles.map((p) => (
                  <Row
                    key={p.id}
                    p={p}
                    state={state}
                    unitCost={costs.get(p.id)}
                    cost={rowCost(p, costs.get(p.id), usdToIls)}
                    running={marketRunning.has(p.id)}
                    open={openId === p.id}
                    detail={detail}
                    onOpen={onOpen}
                    onUpdate={onUpdate}
                    onDelete={onDelete}
                    onCheckMarket={onCheckMarket}
                    onUpdateProduction={onUpdateProduction}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

const COLUMNS = "md:grid-cols-[minmax(0,1fr)_7.5rem_7rem_9.5rem_2rem] md:gap-3 md:items-center";

type RowProps = {
  p: Profile;
  state: AppState;
  unitCost: ProfileUnitCost | undefined;
  cost: RowCost | null;
  running: boolean;
  open: boolean;
  detail: ProfileDetailTab;
} & Pick<Parameters<typeof ProfilePriceList>[0], "onOpen" | "onUpdate" | "onDelete" | "onCheckMarket" | "onUpdateProduction">;

function Row(props: RowProps) {
  const { p, state, cost, open, onOpen, onUpdate } = props;
  const [title, rest] = splitName(p.name);
  const warning = productionStatus(p.spec);
  const market = profileMarketStats(p, state.manufacturers, state.profileMarket[p.id]);
  const toggle = () => onOpen(open ? null : p.id);
  const small = "md:hidden block text-[11px] text-slate-500";
  return (
    <li id={`profile-row-${p.id}`} className={open ? "bg-sky-50/40" : "hover:bg-slate-50/70"}>
      <div className={`grid grid-cols-3 gap-x-2 gap-y-1.5 px-3 sm:px-4 py-2.5 ${COLUMNS}`}>
        <button type="button" className="col-span-3 md:col-span-1 min-w-0 text-start" onClick={toggle} aria-expanded={open}>
          <span className="block break-words font-medium leading-snug text-slate-900">
            <bdi>{title}</bdi>
            {rest && <span className="font-normal text-slate-600"> — {rest}</span>}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
            {kindText(p)}
            {warning.tone === "warn" && (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <AlertTriangle className="h-3 w-3" aria-hidden />
                {warning.text}
              </span>
            )}
          </span>
        </button>
        <div className="min-w-0">
          <span className={small}>מחיר למ״ר</span>
          <PriceCell value={p.unitPrice} label={p.name} onCommit={(unitPrice) => onUpdate(p.id, { unitPrice })} />
          {(market.status === "ok" || market.status === "estimate") && market.average !== undefined && (
            <button type="button" className="block text-[11px] text-slate-500 hover:underline" onClick={() => onOpen(p.id, "market")}>
              שוק {ils.format(market.average)}
            </button>
          )}
        </div>
        <button type="button" className="min-w-0 text-start tabular-nums text-slate-700" onClick={() => onOpen(p.id, "cost")} title="ממה מורכבת העלות">
          <span className={small}>עלות למ״ר</span>
          {cost ? (
            <>
              {cost.estimated && (
                <span className="text-amber-600" title="חלק מהעלות משוער">
                  ~
                </span>
              )}
              {ils.format(cost.cost)}
            </>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </button>
        <div className="min-w-0">
          <span className={small}>רווח</span>
          {cost && cost.margin != null ? (
            <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-sm tabular-nums ${profitTone(cost.margin)}`}>
              {cost.profit < 0 && "הפסד "}
              {ils.format(Math.abs(cost.profit))} · {pct(cost.margin)}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </div>
        <button type="button" className="hidden md:grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100" onClick={toggle} aria-label={open ? "סגירת הפרטים" : "פתיחת הפרטים"}>
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
      {open && <Details {...props} />}
    </li>
  );
}

/** The price: press to type a new one; Enter or leaving saves, Escape (or an empty box) leaves it as it was. */
function PriceCell({ value, label, onCommit }: { value: number; label: string; onCommit: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  if (text === null)
    return (
      <button type="button" className="group inline-flex items-center gap-1 font-semibold tabular-nums text-slate-900" onClick={() => setText(String(value))} title="לחיצה לעריכת המחיר" aria-label={`מחיר למ״ר, ${label}: ${ils.format(value)}`}>
        {value > 0 ? ils.format(value) : <span className="font-normal text-amber-700">חסר מחיר</span>}
        <Pencil className="h-3 w-3 text-slate-300 group-hover:text-sky-600" aria-hidden />
      </button>
    );
  const commit = () => {
    const next = parseMoneyInput(text);
    if (text.trim() && next !== value) onCommit(next);
    setText(null);
  };
  return (
    <input
      autoFocus
      type="text"
      inputMode="decimal"
      dir="ltr"
      className="w-full rounded-md border border-sky-400 bg-white px-2 py-1 text-end text-sm tabular-nums"
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setText(null);
      }}
      aria-label={`מחיר למ״ר, ${label}`}
    />
  );
}

function Details({ p, state, unitCost, cost, running, detail, onOpen, onUpdate, onDelete, onCheckMarket, onUpdateProduction }: RowProps) {
  const eklien = eklienSeriesForProfile(p);
  const snapshot = state.profileMarket[p.id];
  const stats = profileMarketStats(p, state.manufacturers, snapshot);
  const tabs: [ProfileDetailTab, string][] = [
    ["spec", "מפרט וחיתוך"],
    ["cost", "עלות ורווח"],
    ["market", "מחיר שוק"],
  ];
  return (
    <div className="border-t border-sky-100 px-3 sm:px-4 pb-4 pt-3 grid gap-3">
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_12rem_auto] gap-2 items-end">
        <label className="grid gap-1 text-xs text-slate-500 min-w-0">
          שם המוצר
          <TextField value={p.name} onCommit={(v) => v.trim() && onUpdate(p.id, { name: v.trim() })} className="w-full" />
        </label>
        <div className="grid gap-1 text-xs text-slate-500">
          חברה
          <CompanySelect showLogo={false} value={p.manufacturerId} manufacturers={state.manufacturers as Manufacturer[]} onChange={(manufacturerId) => onUpdate(p.id, { manufacturerId })} />
        </div>
        <button type="button" className="btn btn-ghost justify-self-start text-rose-600" onClick={() => onDelete(p.id)}>
          <Trash2 className="h-4 w-4" aria-hidden />
          מחיקה
        </button>
      </div>
      <div className="flex gap-1 border-b border-slate-200" role="tablist" aria-label="פרטי המוצר">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={detail === key}
            onClick={() => onOpen(p.id, key)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${detail === key ? "border-sky-600 font-semibold text-sky-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {detail === "spec" ? (
          <ProfileSpecEditor profile={p} settings={state.production.settings} onChange={(patch) => onUpdate(p.id, patch)} />
        ) : detail === "cost" ? (
          eklien && cost?.supplier ? (
            <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 p-4 text-sm">
              <dt className="text-slate-600">מחיר הספק למ״ר</dt>
              <dd className="text-end tabular-nums" dir="ltr">${cost.supplier.usd} × {cost.supplier.rate}</dd>
              <dt className="text-slate-600">עלות למ״ר</dt>
              <dd className="text-end tabular-nums">{ils.format(cost.cost)}</dd>
              <dt className="text-slate-600">מחיר למ״ר במחירון</dt>
              <dd className="text-end tabular-nums">{ils.format(p.unitPrice)}</dd>
              <dt className="font-semibold">{cost.profit >= 0 ? "רווח" : "הפסד"}</dt>
              <dd className="text-end font-semibold tabular-nums">
                {ils.format(Math.abs(cost.profit))}
                {cost.margin != null && ` (${pct(cost.margin)})`}
              </dd>
              <dd className="col-span-2 mt-2 border-t border-slate-100 pt-2 text-xs leading-relaxed text-slate-600">
                מחירון EKLIEN: {eklienPriceListSummary(eklien)}
                <br />
                עלות בסיס, בלי מינימום שטח ותוספות. בשורה בהצעה המחיר מחושב במחשבון EKLIEN.
              </dd>
            </dl>
          ) : unitCost && unitCost.total > 0 ? (
            <ProfileUnitCostDetails profile={p} cost={unitCost} settings={state.production.settings} onUpdateProduction={onUpdateProduction} />
          ) : (
            <div className="p-4 text-sm text-slate-500">לא ניתן לחשב עלות למוצר הזה.</div>
          )
        ) : (
          <>
            <div className="max-w-sm p-3">
              <ProfileMarketCell stats={stats} running={running} expanded onCheck={() => onCheckMarket(p.id)} onToggle={() => undefined} />
            </div>
            {snapshot && <ProfileMarketDetails profile={p} stats={stats} snapshot={snapshot} />}
          </>
        )}
      </div>
    </div>
  );
}
