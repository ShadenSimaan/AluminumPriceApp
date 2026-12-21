// מחירון אביזרים — the accessory library of הגדרות פרזול, arranged like the profile library: by series, grouped
// by kind (גלגלים, סגרים, ידיות…), with photo, price, unit and notes, and the hardware rules that say which
// windows and doors get the item and how many. Catalog items (Klil / Graziani) are edited as overrides.
import { useEffect, useMemo, useState } from "react";
import { Copy, Eye, EyeOff, ImagePlus, LayoutGrid, List, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { effectiveCatalog } from "./catalog";
import { OPENING_KIND_LABELS } from "./compute";
import { bundledMakatImageUrl } from "./profileImages";
import {
  ACCESSORY_CATEGORIES,
  BASIS_LABELS,
  GENERAL_SERIES,
  OPENING_OR_ANY,
  OTHER_ACCESSORY_CATEGORY,
  accessoryCategory,
  accessoryRules,
  deleteCustomAccessory,
  orderAccessoryCategories,
  ruleTemplates,
  saveAccessoryEdit,
  seriesLabel,
} from "./accessoryLibrary";
import type { AccessoryDef, CostingSettings, HardwareBasis, HardwareRule, OpeningKind, TemplateDef } from "./types";
import { NumberField } from "./ui";
import { LIST_PRICES, LIST_PRICE_SOURCES, accessoryPrice, usesListPrice } from "./priceLists";
import { RfqModal } from "../rfq/ui";
import { Chip, Field, PhotoPicker } from "./libraryUi";

type SetFn = (fn: (s: CostingSettings) => CostingSettings) => void;
type Catalog = ReturnType<typeof effectiveCatalog>;
type Filter = "all" | "used" | "unused" | "noprice" | "edited" | "custom" | "hidden";
type Editing = { item: AccessoryDef; isNew: boolean };

const ALL = "**";
const UNITS = ["יח׳", "סט", "זוג", "מ״א"];
const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });
const openingLabel = (o: OpeningKind | "any") => (o === "any" ? "כל סוג" : OPENING_KIND_LABELS[o]);
const photoOf = (a: Pick<AccessoryDef, "makat" | "image">) => a.image || bundledMakatImageUrl(a.makat);
const bySeries = (a: string, b: string) => (a === GENERAL_SERIES ? 1 : b === GENERAL_SERIES ? -1 : a.localeCompare(b, "he", { numeric: true }));

export function AccessoriesManager({ s, set, catalog }: { s: CostingSettings; set: SetFn; catalog: Catalog }) {
  const all = catalog.accessories;
  const rulesOf = useMemo(() => accessoryRules(s.hardwareRules), [s.hardwareRules]);
  // The catalog without the user's overrides: what "reset" goes back to and what an edit is compared with.
  const baseById = useMemo(() => new Map(effectiveCatalog({ ...s, accessoryOverrides: {}, customAccessories: [] }).accessories.map((a) => [a.id, a])), [s]);
  const seriesList = useMemo(() => [...new Set(all.map((a) => a.series).filter(Boolean))].sort(bySeries), [all]);
  const suppliers = useMemo(() => [...new Set(all.map((a) => a.supplier).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he")), [all]);

  const [series, setSeries] = useState<string>(() => seriesList.find((x) => x !== GENERAL_SERIES) ?? ALL);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [opening, setOpening] = useState<OpeningKind | "any" | null>(null);
  const [supplier, setSupplier] = useState("");
  const [view, setView] = useState<"cards" | "table">("cards");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const isEdited = (a: AccessoryDef) => !!s.accessoryOverrides[a.id] && Object.keys(s.accessoryOverrides[a.id]).length > 0;
  const isCustom = (a: AccessoryDef) => !baseById.has(a.id);
  const priceOf = (a: AccessoryDef) => accessoryPrice(s, a.id);
  const listed = (a: AccessoryDef) => usesListPrice(s, a.id);
  const matchesFilter = (a: AccessoryDef) => {
    if (filter === "hidden") return !!a.hidden;
    if (a.hidden) return false;
    if (filter === "used") return rulesOf.has(a.id);
    if (filter === "unused") return !rulesOf.has(a.id);
    if (filter === "noprice") return priceOf(a) == null;
    if (filter === "edited") return isEdited(a);
    if (filter === "custom") return isCustom(a);
    return true;
  };

  const searching = q.trim().length > 0;
  const needle = q.trim().toLowerCase();
  const inScope = (a: AccessoryDef) => (searching || series === ALL || a.series === series) && (!supplier || a.supplier === supplier);
  const shown = all.filter(
    (a) =>
      inScope(a) &&
      (!searching || `${a.makat} ${a.name} ${a.series} ${a.supplier} ${a.section ?? ""} ${a.notes ?? ""} ${accessoryCategory(a)}`.toLowerCase().includes(needle)) &&
      (!opening || (rulesOf.get(a.id) ?? []).some((r) => r.opening === opening)) &&
      matchesFilter(a)
  );
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, used: 0, unused: 0, noprice: 0, edited: 0, custom: 0, hidden: 0 };
    for (const a of all) {
      if (!((searching || series === ALL || a.series === series) && (!supplier || a.supplier === supplier))) continue;
      if (a.hidden) {
        c.hidden++;
        continue;
      }
      c.all++;
      if (rulesOf.has(a.id)) c.used++;
      else c.unused++;
      if ((s.accessoryPrices[a.id] ?? LIST_PRICES[a.id]) == null) c.noprice++;
      if (s.accessoryOverrides[a.id] && Object.keys(s.accessoryOverrides[a.id]).length) c.edited++;
      if (!baseById.has(a.id)) c.custom++;
    }
    return c;
  }, [all, searching, series, supplier, rulesOf, s.accessoryPrices, s.accessoryOverrides, baseById]);

  // Opening kinds the series' items are added to, by the rules of the items in view.
  const openings = useMemo(() => {
    const m = new Map<OpeningKind | "any", number>();
    for (const a of all) {
      if (a.hidden || !(series === ALL || a.series === series)) continue;
      const kinds = new Set((rulesOf.get(a.id) ?? []).map((r) => r.opening));
      for (const k of kinds) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return OPENING_OR_ANY.filter((k) => m.has(k)).map((k) => [k, m.get(k)!] as const);
  }, [all, series, rulesOf]);
  const openingTemplates = opening && series !== ALL && series !== GENERAL_SERIES ? ruleTemplates({ series, opening }, catalog.templates) : [];

  const grouped = useMemo(() => {
    const m = new Map<string, AccessoryDef[]>();
    for (const a of shown) m.set(a.series, [...(m.get(a.series) ?? []), a]);
    return [...m.entries()].sort(([a], [b]) => bySeries(a, b));
  }, [shown]);

  useEffect(() => {
    if (!flash) return;
    document.getElementById(`acc-${flash}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = window.setTimeout(() => setFlash(null), 2500);
    return () => window.clearTimeout(t);
  }, [flash]);

  const chooseSeries = (x: string) => {
    setSeries(x);
    setOpening(null);
    setQ("");
  };
  const openNew = (from?: AccessoryDef) =>
    setEditing({
      isNew: true,
      item: from
        ? { ...from, id: `ca-${crypto.randomUUID()}`, makat: "", hidden: undefined }
        : { id: `ca-${crypto.randomUUID()}`, series: series === ALL ? seriesList[0] ?? GENERAL_SERIES : series, makat: "", name: "", supplier: supplier || "גרציאני", unit: "יח׳" },
    });
  const save = (next: AccessoryDef, price: number | null, rules: HardwareRule[]) => {
    // The list price shown in the editor is not stored as the user's own price unless it was changed.
    const own = price != null && s.accessoryPrices[next.id] == null && price === LIST_PRICES[next.id] ? null : price;
    set((x) => saveAccessoryEdit(x, next, baseById.get(next.id), own, rules));
    setEditing(null);
    if (!searching && series !== ALL && next.series !== series) setSeries(next.series);
    if (supplier && next.supplier !== supplier) setSupplier("");
    if (opening && !rules.some((r) => r.opening === opening)) setOpening(null);
    if (next.hidden ? filter !== "hidden" : filter !== "all") setFilter(next.hidden ? "hidden" : "all");
    setFlash(next.id);
  };
  const setPrice = (a: AccessoryDef, v: number | null) =>
    set((x) => {
      const prices = { ...x.accessoryPrices };
      if (v == null) delete prices[a.id];
      else prices[a.id] = v;
      return { ...x, accessoryPrices: prices };
    });
  const open = (a: AccessoryDef) => setEditing({ item: a, isNew: false });

  const renderGroups = (list: AccessoryDef[]) => {
    const groups = new Map<string, AccessoryDef[]>();
    for (const a of list) {
      const c = accessoryCategory(a);
      groups.set(c, [...(groups.get(c) ?? []), a]);
    }
    return orderAccessoryCategories(groups.keys()).map((c) => {
      const items = groups.get(c)!.sort((a, b) => a.makat.localeCompare(b.makat, "he", { numeric: true }));
      return (
        <div key={c} className="grid gap-1.5">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            {c} <span className="font-normal">({items.length})</span>
            <span className="flex-1 border-b border-slate-100" />
          </div>
          {view === "cards" ? (
            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
              {items.map((a) => (
                <AccessoryCard key={a.id} a={a} price={priceOf(a)} listed={listed(a)} rules={rulesOf.get(a.id)} edited={isEdited(a)} custom={isCustom(a)} flash={flash === a.id} onOpen={() => open(a)} />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-500 border-b bg-slate-50">
                    <th className="py-1 px-2">תמונה</th>
                    <th className="text-start py-1 px-2">מק״ט</th>
                    <th className="text-start py-1 px-2">תיאור</th>
                    <th className="text-start py-1 px-2">ספק</th>
                    <th className="text-start py-1 px-2">מחיר (₪)</th>
                    <th className="text-start py-1 px-2">נכנס ל-</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((a) => {
                    const rules = rulesOf.get(a.id) ?? [];
                    return (
                      <tr key={a.id} id={`acc-${a.id}`} className={`border-b border-slate-100 ${flash === a.id ? "bg-emerald-50" : priceOf(a) == null ? "bg-amber-50/50" : ""} ${a.hidden ? "opacity-60" : ""}`}>
                        <td className="py-1 px-2">
                          <Thumb a={a} className="h-10 w-14 rounded border border-slate-100" />
                        </td>
                        <td className="py-1 px-2 tabular-nums font-semibold">
                          <bdi dir="ltr">{a.makat}</bdi>
                        </td>
                        <td className="py-1 px-2">
                          <div>{a.name}</div>
                          <div className="flex gap-1 flex-wrap">
                            <Badges a={a} price={priceOf(a)} listed={listed(a)} edited={isEdited(a)} custom={isCustom(a)} />
                          </div>
                        </td>
                        <td className="py-1 px-2 text-xs">{a.supplier}</td>
                        <td className="py-1 px-2">
                          <span className="inline-flex items-center gap-1">
                            <NumberField className="w-20" value={priceOf(a) ?? null} placeholder="חסר" ariaLabel={`מחיר ${a.makat}`} onCommit={(v) => setPrice(a, v)} />
                            <span className="text-xs text-slate-500">{a.unit ?? "יח׳"}</span>
                          </span>
                        </td>
                        <td className="py-1 px-2 text-xs text-slate-600">{rules.length ? ruleSummary(rules) : <span className="text-slate-400">—</span>}</td>
                        <td className="py-1 px-2">
                          <button type="button" className="btn btn-ghost px-1.5" aria-label={`עריכת ${a.makat}`} onClick={() => open(a)}>
                            <Pencil className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      );
    });
  };

  const navBtn = (active: boolean) => `rounded-md px-2 py-1.5 text-start text-sm flex items-center gap-2 ${active ? "bg-sky-600 text-white" : "bg-white hover:bg-sky-50 border border-slate-200 lg:border-transparent"}`;

  return (
    <div className="grid gap-3 lg:grid-cols-[13rem_minmax(0,1fr)] items-start">
      <nav className="grid gap-1 lg:sticky lg:top-20 rounded-lg border border-slate-200 p-1.5 bg-slate-50/60 max-h-[75vh] overflow-y-auto" aria-label="סדרות">
        <div className="text-xs font-semibold text-slate-500 px-1.5 pt-1">סדרות</div>
        <div className="flex flex-wrap lg:grid gap-1">
          {seriesList.map((x) => {
            const n = all.filter((a) => a.series === x && !a.hidden).length;
            const missing = all.some((a) => a.series === x && !a.hidden && accessoryPrice(s, a.id) == null && rulesOf.has(a.id));
            const active = !searching && series === x;
            return (
              <button key={x} type="button" onClick={() => chooseSeries(x)} aria-current={active ? "true" : undefined} className={navBtn(active)} title={x === GENERAL_SERIES ? "פריטים לכל הסדרות (מנועים, רשתות, צילינדרים…)" : undefined}>
                <span className="font-semibold flex-1 truncate">{x === GENERAL_SERIES ? "כללי — לכל הסדרות" : x}</span>
                {missing && <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-amber-200" : "bg-amber-400"}`} title="פריטים בשימוש בלי מחיר" />}
                <span className={`text-[11px] tabular-nums ${active ? "text-sky-100" : "text-slate-500"}`}>{n}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => chooseSeries(ALL)} aria-current={!searching && series === ALL ? "true" : undefined} className={navBtn(!searching && series === ALL)}>
            <span className="flex-1">כל הסדרות</span>
            <span className="text-[11px] opacity-70 tabular-nums">{all.filter((a) => !a.hidden).length}</span>
          </button>
        </div>
        <div className="text-[11px] text-slate-400 px-1.5 pb-1">נקודה כתומה = פריט בשימוש בלי מחיר</div>
      </nav>

      <div className="grid gap-3 min-w-0">
        <div className="rounded-lg border border-slate-200 p-3 grid gap-2 bg-white">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="min-w-0 flex-1">
              <div className="text-lg font-semibold">
                {searching ? `חיפוש: "${q.trim()}"` : series === ALL ? "כל הסדרות" : series === GENERAL_SERIES ? "כללי — פריטים לכל הסדרות" : `סדרה ${series}`}
              </div>
              <div className="text-xs text-slate-500">
                {searching ? `${shown.length} תוצאות מכל הסדרות` : `${counts.all} פריטים · ${counts.used} נכנסים לחלונות ודלתות לפי כללי הפרזול · ${counts.noprice} ללא מחיר`}
              </div>
            </div>
            <label className="flex items-center gap-1.5 text-sm">
              ספק
              <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
                <option value="">כל הספקים</option>
                {suppliers.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-primary" onClick={() => openNew()}>
              <Plus className="w-4 h-4" aria-hidden />
              פריט חדש
            </button>
          </div>
          {!searching && openings.length > 0 && (
            <div className="grid gap-1">
              <div className="text-xs text-slate-500">לאיזה חלון / דלת — לחיצה מציגה רק את הפריטים שנכנסים לסוג פתיחה זה:</div>
              <div className="flex flex-wrap gap-1.5">
                <Chip active={!opening} onClick={() => setOpening(null)}>
                  כל הפריטים
                </Chip>
                {openings.map(([k, n]) => (
                  <Chip key={k} active={opening === k} onClick={() => setOpening(opening === k ? null : k)}>
                    {openingLabel(k)} <span className="opacity-60 tabular-nums">{n}</span>
                  </Chip>
                ))}
              </div>
              {openingTemplates.length > 0 && (
                <div className="text-xs text-sky-800 bg-sky-50 border border-sky-100 rounded-md px-2 py-1">
                  חלונות ודלתות מסוג זה בסדרה: {openingTemplates.map((t) => t.name).join(" · ")}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-[14rem]">
            <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="חיפוש מק״ט / תיאור / קבוצה / ספק בכל הסדרות"
              className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-1.5 text-sm"
            />
          </label>
          <div className="flex rounded-lg border border-slate-200 overflow-hidden text-sm" role="group" aria-label="תצוגה">
            <button type="button" className={`px-2 py-1.5 inline-flex items-center gap-1 ${view === "cards" ? "bg-slate-800 text-white" : "bg-white"}`} onClick={() => setView("cards")}>
              <LayoutGrid className="w-4 h-4" aria-hidden /> כרטיסים
            </button>
            <button type="button" className={`px-2 py-1.5 inline-flex items-center gap-1 ${view === "table" ? "bg-slate-800 text-white" : "bg-white"}`} onClick={() => setView("table")}>
              <List className="w-4 h-4" aria-hidden /> טבלה
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-sm">
          {(
            [
              ["all", "הכל"],
              ["used", "בשימוש בחלונות/דלתות"],
              ["unused", "ללא כלל פרזול"],
              ["noprice", "חסר מחיר"],
              ["edited", "נערכו"],
              ["custom", "שהוספתי"],
              ["hidden", "מוסתרים"],
            ] as [Filter, string][]
          )
            .filter(([k]) => k === "all" || counts[k] > 0 || filter === k)
            .map(([k, label]) => (
              <Chip key={k} active={filter === k} onClick={() => setFilter(k)} tone={k === "noprice" ? "warn" : undefined}>
                {label} <span className="opacity-60 tabular-nums">{counts[k]}</span>
              </Chip>
            ))}
        </div>

        {shown.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 grid gap-2 justify-items-center">
            {searching ? "לא נמצאו פריטים." : "אין פריטים להצגה בבחירה זו."}
            <button type="button" className="btn btn-secondary" onClick={() => openNew()}>
              <Plus className="w-4 h-4" aria-hidden />
              הוספת פריט
            </button>
          </div>
        ) : searching || series === ALL ? (
          grouped.map(([sx, list]) => (
            <section key={sx} className="grid gap-2 rounded-lg border border-slate-200 p-2.5">
              <button type="button" className="text-start font-semibold hover:text-sky-700" onClick={() => chooseSeries(sx)} title="פתיחת הסדרה">
                {sx === GENERAL_SERIES ? "כללי — לכל הסדרות" : `סדרה ${sx}`} <span className="text-xs font-normal text-slate-500">({list.length})</span>
              </button>
              {renderGroups(list)}
            </section>
          ))
        ) : (
          <div className="grid gap-3">{renderGroups(shown)}</div>
        )}
      </div>

      {editing && (
        <AccessoryEditor
          key={editing.item.id}
          editing={editing}
          base={baseById.get(editing.item.id)}
          hasOverride={isEdited(editing.item)}
          all={all}
          seriesList={seriesList}
          suppliers={suppliers}
          price={priceOf(editing.item) ?? null}
          rules={rulesOf.get(editing.item.id) ?? []}
          templates={catalog.templates}
          catalogSeries={catalog.series}
          onCancel={() => setEditing(null)}
          onSave={save}
          onDuplicate={(a) => openNew(a)}
          onDelete={(a) => {
            set((x) => deleteCustomAccessory(x, a.id));
            setEditing(null);
          }}
          onReset={(a) => {
            set((x) => {
              const o = { ...x.accessoryOverrides };
              delete o[a.id];
              return { ...x, accessoryOverrides: o };
            });
            setEditing(null);
            setFlash(a.id);
          }}
        />
      )}
    </div>
  );
}

function ruleSummary(rules: HardwareRule[]) {
  return [...new Set(rules.map((r) => `${openingLabel(r.opening)}${r.series === GENERAL_SERIES ? "" : ` ${r.series}`}`))].join(", ");
}

function Thumb({ a, className }: { a: Pick<AccessoryDef, "makat" | "image">; className: string }) {
  const src = photoOf(a);
  return src ? (
    <img src={src} alt={`תמונה ${a.makat}`} loading="lazy" className={`object-contain bg-white ${className}`} />
  ) : (
    <div className={`grid place-items-center text-slate-300 bg-slate-50 ${className}`}>
      <ImagePlus className="w-5 h-5" aria-hidden />
    </div>
  );
}

function Badges({ a, price, listed, edited, custom }: { a: AccessoryDef; price?: number; listed?: boolean; edited: boolean; custom: boolean }) {
  return (
    <>
      {custom && <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] px-1.5 leading-4">חדש</span>}
      {edited && <span className="rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[10px] px-1.5 leading-4">נערך</span>}
      {price == null && <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] px-1.5 leading-4">חסר מחיר</span>}
      {listed && (
        <span className="rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[10px] px-1.5 leading-4" title={LIST_PRICE_SOURCES[a.id] ?? a.section ?? "מחירון הספק"}>
          מחירון
        </span>
      )}
      {a.hidden && <span className="rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[10px] px-1.5 leading-4">מוסתר</span>}
    </>
  );
}

function AccessoryCard({ a, price, listed, rules, edited, custom, flash, onOpen }: { a: AccessoryDef; price?: number; listed?: boolean; rules?: HardwareRule[]; edited: boolean; custom: boolean; flash: boolean; onOpen: () => void }) {
  return (
    <button
      id={`acc-${a.id}`}
      type="button"
      onClick={onOpen}
      className={`group text-start rounded-lg border bg-white p-2 grid gap-1.5 hover:border-sky-400 hover:shadow-sm transition ${flash ? "ring-2 ring-emerald-400 border-emerald-400" : "border-slate-200"} ${a.hidden ? "opacity-60" : ""}`}
    >
      <div className="relative">
        <Thumb a={a} className="h-24 w-full rounded border border-slate-100" />
        <span className="absolute top-1 end-1 opacity-0 group-hover:opacity-100 rounded bg-white/90 border border-slate-200 p-0.5">
          <Pencil className="w-3.5 h-3.5 text-slate-600" aria-hidden />
        </span>
      </div>
      <div className="flex items-baseline gap-1.5 flex-wrap">
        <bdi dir="ltr" className="font-bold tabular-nums">
          {a.makat}
        </bdi>
        <Badges a={a} price={price} listed={listed} edited={edited} custom={custom} />
      </div>
      <div className="text-sm leading-snug line-clamp-2 min-h-[2.5em]">{a.name || <span className="text-slate-400">ללא תיאור</span>}</div>
      <div className="text-xs text-slate-500 flex flex-wrap gap-x-2">
        <span className="tabular-nums font-semibold text-slate-700">{price != null ? `${ils.format(price)} / ${a.unit ?? "יח׳"}` : "—"}</span>
        <span>{a.supplier}</span>
      </div>
      <div className={`text-[11px] ${rules?.length ? "text-slate-600" : "text-slate-400"}`} title={rules?.map((r) => `${seriesLabel(r.series)} · ${openingLabel(r.opening)} · ${r.qty} ${BASIS_LABELS[r.basis]}`).join("\n")}>
        {rules?.length ? `נכנס ל: ${ruleSummary(rules)}` : "ללא כלל פרזול"}
      </div>
    </button>
  );
}

// ---------------------------------------------------------------- Editor

function AccessoryEditor({
  editing,
  base,
  hasOverride,
  all,
  seriesList,
  suppliers,
  price: price0,
  rules: rules0,
  templates,
  catalogSeries,
  onCancel,
  onSave,
  onDuplicate,
  onDelete,
  onReset,
}: {
  editing: Editing;
  base?: AccessoryDef;
  hasOverride: boolean;
  all: AccessoryDef[];
  seriesList: string[];
  suppliers: string[];
  price: number | null;
  rules: HardwareRule[];
  templates: TemplateDef[];
  catalogSeries: string[];
  onCancel: () => void;
  onSave: (a: AccessoryDef, price: number | null, rules: HardwareRule[]) => void;
  onDuplicate: (a: AccessoryDef) => void;
  onDelete: (a: AccessoryDef) => void;
  onReset: (a: AccessoryDef) => void;
}) {
  const [d, setD] = useState<AccessoryDef>(editing.item);
  const [price, setPrice] = useState<number | null>(editing.isNew ? null : price0);
  const [rules, setRules] = useState<HardwareRule[]>(editing.isNew ? [] : rules0);
  const isCatalog = !!base;
  const patch = (p: Partial<AccessoryDef>) => setD((x) => ({ ...x, ...p }));
  const patchRule = (id: string, p: Partial<HardwareRule>) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const makat = d.makat.trim();
  const duplicate = makat ? all.find((a) => a.id !== d.id && a.makat.trim() === makat && a.series === d.series.trim() && a.supplier === d.supplier && a.name.trim() === d.name.trim()) : undefined;
  const errors = [!makat && "חסר מק״ט", !d.series.trim() && "חסרה סדרה", !d.name.trim() && "חסר תיאור", duplicate && `פריט זהה כבר קיים (${duplicate.makat} ${duplicate.name})`].filter(Boolean) as string[];
  const changed = JSON.stringify([d, price, rules]) !== JSON.stringify([editing.item, editing.isNew ? null : price0, editing.isNew ? [] : rules0]);
  const ruleSeries = [GENERAL_SERIES, ...new Set([...catalogSeries, ...seriesList.filter((x) => x !== GENERAL_SERIES)])];

  const close = () => {
    if (!changed || window.confirm("לצאת בלי לשמור את השינויים?")) onCancel();
  };
  const addRule = () =>
    setRules((rs) => [
      ...rs,
      {
        id: `hr-${crypto.randomUUID()}`,
        series: d.series.trim() || GENERAL_SERIES,
        opening: "any",
        accessoryId: d.id,
        makat,
        name: d.name.trim(),
        supplier: d.supplier,
        basis: "item",
        qty: 1,
        verified: true,
      },
    ]);
  const title = editing.isNew ? "פריט חדש" : `${d.makat}${d.name ? ` — ${d.name}` : ""}`;

  return (
    <RfqModal
      dir="rtl"
      wide
      title={title}
      onClose={close}
      footer={
        <>
          {!editing.isNew && !isCatalog && (
            <button
              type="button"
              className="btn btn-ghost text-rose-700 me-auto"
              onClick={() => {
                const msg = rules0.length ? `הפריט נכנס ל-${rules0.length} כללי פרזול — הכללים יימחקו איתו. למחוק?` : `למחוק את הפריט ${d.makat}?`;
                if (window.confirm(msg)) onDelete(editing.item);
              }}
            >
              <Trash2 className="w-4 h-4" aria-hidden />
              מחיקה
            </button>
          )}
          {!editing.isNew && isCatalog && (
            <button type="button" className="btn btn-ghost me-auto" onClick={() => patch({ hidden: !d.hidden })} title="פריט מהקטלוג לא נמחק — אפשר להסתיר אותו מהרשימה">
              {d.hidden ? <Eye className="w-4 h-4" aria-hidden /> : <EyeOff className="w-4 h-4" aria-hidden />}
              {d.hidden ? "החזרה לרשימה" : "הסתרה מהרשימה"}
            </button>
          )}
          {!editing.isNew && isCatalog && hasOverride && (
            <button type="button" className="btn btn-ghost" onClick={() => window.confirm("להחזיר את הפריט לנתוני הקטלוג (תיאור, תמונה, יחידה, הערות)? המחיר והכללים נשארים.") && onReset(editing.item)}>
              <RotateCcw className="w-4 h-4" aria-hidden />
              איפוס למקור
            </button>
          )}
          {!editing.isNew && (
            <button type="button" className="btn btn-ghost" onClick={() => onDuplicate(d)} title="פריט חדש עם אותם נתונים">
              <Copy className="w-4 h-4" aria-hidden />
              שכפול
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={close}>
            ביטול
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={errors.length > 0 || (!editing.isNew && !changed)}
            onClick={() => onSave({ ...d, makat, series: d.series.trim(), name: d.name.trim() }, price, rules)}
          >
            {editing.isNew ? "הוספת הפריט" : "שמירה"}
          </button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <PhotoPicker
          image={d.image && d.image !== base?.image ? d.image : undefined}
          bundled={base?.image || bundledMakatImageUrl(d.makat)}
          alt={`תמונה ${d.makat}`}
          bundledLabel="תמונה מהקטלוג"
          note="התמונה מופיעה בהזמנת הפרזול וב-PDF."
          onChange={(image) => patch({ image: image ?? base?.image })}
        />

        <div className="grid gap-3 content-start">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="מק״ט *" hint={isCatalog ? "מהקטלוג — לא ניתן לשינוי" : undefined}>
              <input
                dir="ltr"
                autoFocus={editing.isNew}
                readOnly={isCatalog}
                value={d.makat}
                onChange={(e) => patch({ makat: e.target.value })}
                className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm tabular-nums ${isCatalog ? "bg-slate-50 text-slate-600" : "bg-white"}`}
              />
            </Field>
            <Field label="סדרה *" hint={isCatalog ? "מהקטלוג" : "* = כללי, לכל הסדרות"}>
              <input
                list="acc-series-options"
                readOnly={isCatalog}
                value={d.series}
                onChange={(e) => patch({ series: e.target.value })}
                className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm ${isCatalog ? "bg-slate-50 text-slate-600" : "bg-white"}`}
              />
              <datalist id="acc-series-options">
                {ruleSeries.map((x) => (
                  <option key={x} value={x}>
                    {seriesLabel(x)}
                  </option>
                ))}
              </datalist>
            </Field>
            <Field label="ספק">
              <input list="acc-supplier-options" value={d.supplier} onChange={(e) => patch({ supplier: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <datalist id="acc-supplier-options">
                {suppliers.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </Field>
          </div>
          <Field label="תיאור *">
            <input value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="למשל: גלגל כפול לכנף, סגר לחץ והזז, ציר לדלת" className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="קבוצה בסדרה">
              <select value={d.category ?? ""} onChange={(e) => patch({ category: e.target.value || undefined })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="">אוטומטי — {accessoryCategory({ name: d.name })}</option>
                {[...ACCESSORY_CATEGORIES.map((c) => c.name), OTHER_ACCESSORY_CATEGORY].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="מחיר קנייה (₪, לפני מע״מ)">
              <NumberField className="w-full" value={price} placeholder="חסר" onCommit={setPrice} />
            </Field>
            <Field label="יחידה">
              <input list="acc-unit-options" value={d.unit ?? ""} placeholder="יח׳" onChange={(e) => patch({ unit: e.target.value || undefined })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <datalist id="acc-unit-options">
                {UNITS.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </Field>
          </div>
          <Field label="הערות">
            <textarea value={d.notes ?? ""} onChange={(e) => patch({ notes: e.target.value })} rows={2} placeholder="למשל: צבע, מידה, ספק חלופי" className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
          </Field>
          {d.section && <div className="text-xs text-slate-500">פרק בקטלוג: {d.section}</div>}
          {errors.length > 0 && (makat || !editing.isNew) && <div className="text-sm text-rose-700">{errors.join(" · ")}</div>}

          <div className="grid gap-1.5">
            <div className="flex items-center gap-2">
              <div className="font-semibold text-sm flex-1">לאילו חלונות ודלתות נכנס, וכמה (כללי פרזול)</div>
              <button type="button" className="btn btn-secondary" onClick={addRule}>
                <Plus className="w-4 h-4" aria-hidden />
                הוספת כלל
              </button>
            </div>
            {rules.length === 0 ? (
              <div className="text-sm text-slate-500">הפריט לא נכנס אוטומטית לאף חלון או דלת. הוסיפו כלל: סדרה, סוג פתיחה וכמות — והפריט יתווסף להזמנת הפרזול ולעלויות של כל פריט מתאים.</div>
            ) : (
              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-sm min-w-[640px]">
                  <thead>
                    <tr className="text-xs text-slate-500 bg-slate-50 border-b">
                      <th className="text-start py-1 px-2">סדרה</th>
                      <th className="text-start py-1 px-2">סוג פתיחה</th>
                      <th className="text-start py-1 px-2">כמות</th>
                      <th className="text-start py-1 px-2">לפי</th>
                      <th className="text-start py-1 px-2">חל על</th>
                      <th className="text-start py-1 px-2">מאומת</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rules.map((r) => {
                      const ts = ruleTemplates(r, templates);
                      return (
                        <tr key={r.id} className="border-b border-slate-100 last:border-0 align-top">
                          <td className="py-1 px-2">
                            <select className="rounded-md border border-slate-300 bg-white px-1 py-1 text-sm" value={r.series} onChange={(e) => patchRule(r.id, { series: e.target.value })}>
                              {[...new Set([...ruleSeries, r.series])].map((x) => (
                                <option key={x} value={x}>
                                  {x === GENERAL_SERIES ? "כל הסדרות" : x}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1 px-2">
                            <select className="rounded-md border border-slate-300 bg-white px-1 py-1 text-sm" value={r.opening} onChange={(e) => patchRule(r.id, { opening: e.target.value as HardwareRule["opening"] })}>
                              {OPENING_OR_ANY.map((o) => (
                                <option key={o} value={o}>
                                  {openingLabel(o)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1 px-2">
                            <NumberField className="w-16" value={r.qty} allowEmpty={false} onCommit={(v) => patchRule(r.id, { qty: v ?? r.qty })} />
                          </td>
                          <td className="py-1 px-2">
                            <select className="rounded-md border border-slate-300 bg-white px-1 py-1 text-sm" value={r.basis} onChange={(e) => patchRule(r.id, { basis: e.target.value as HardwareBasis })}>
                              {(Object.keys(BASIS_LABELS) as HardwareBasis[]).map((b) => (
                                <option key={b} value={b}>
                                  {BASIS_LABELS[b]}
                                </option>
                              ))}
                            </select>
                            {r.glassMm && <div className="text-[11px] text-slate-500">לזכוכית {r.glassMm[0]}–{r.glassMm[1]} מ״מ</div>}
                          </td>
                          <td className="py-1 px-2 text-xs text-slate-600 max-w-[14rem]" title={ts.map((t) => t.name).join("\n")}>
                            {ts.length ? `${ts.length} חלונות/דלתות` : r.series === GENERAL_SERIES ? "כל פריט מתאים" : "אין תבניות מתאימות"}
                            {r.note && <div className="text-slate-500">{r.note}</div>}
                          </td>
                          <td className="py-1 px-2">
                            <input type="checkbox" checked={r.verified} onChange={(e) => patchRule(r.id, { verified: e.target.checked })} aria-label="כמות מאומתת" />
                          </td>
                          <td className="py-1 px-2">
                            <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="מחיקת הכלל" onClick={() => setRules((rs) => rs.filter((x) => x.id !== r.id))}>
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </RfqModal>
  );
}
