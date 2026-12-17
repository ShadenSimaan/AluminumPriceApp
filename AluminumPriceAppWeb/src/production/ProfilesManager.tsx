// פרופילים (מק״טים) — the profile library of הגדרות פרופילים, arranged by series: the series' windows and doors,
// its profiles grouped by role (מסילות, מזוזות, כנפיים…), and an editor with photo, data, notes and where
// each profile is used. Catalog profiles are edited as overrides ("איפוס למקור" restores them); profiles the
// user adds are stored in settings.customProfiles.
import { useEffect, useMemo, useState } from "react";
import { Copy, Eye, EyeOff, ImagePlus, LayoutGrid, List, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { effectiveCatalog } from "./catalog";
import { OPENING_KIND_LABELS } from "./compute";
import { templateKind } from "./matching";
import { bundledMakatImageUrl } from "./profileImages";
import { klilInfo } from "./klilSystem";
import {
  OTHER_CATEGORY,
  PROFILE_CATEGORIES,
  deleteCustomProfile,
  orderCategories,
  profileCategory,
  profileUsage,
  saveProfileEdit,
  type ProfileUse,
} from "./profileLibrary";
import type { CostingSettings, ProfileDef } from "./types";
import { OPENING_KINDS } from "./types";
import { NumberField } from "./ui";
import { resolveTemplateCuts } from "./cutShapes";
import { AxisTag, CutShapeSvg } from "./CutShapeSvg";
import { RfqModal } from "../rfq/ui";
import { Chip, Field, PhotoPicker } from "./libraryUi";

type SetFn = (fn: (s: CostingSettings) => CostingSettings) => void;
type Catalog = ReturnType<typeof effectiveCatalog>;
type Filter = "all" | "used" | "unused" | "missing" | "edited" | "custom" | "hidden";
type Editing = { profile: ProfileDef; isNew: boolean };

const ALL = "*";
const SUPPLIERS = ["קליל", "אלומיל", "אקסטל", "שלמה"];
const kgOf = (p: Pick<ProfileDef, "weightGm">, mm: number) => (p.weightGm * mm) / 1_000_000;
const fmt1 = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

export function ProfilesManager({ s, set, catalog }: { s: CostingSettings; set: SetFn; catalog: Catalog }) {
  const all = useMemo(() => [...catalog.profiles.values()], [catalog]);
  const usage = useMemo(() => profileUsage(catalog.templates), [catalog]);
  // The catalog without the user's overrides: what "reset" goes back to and what an edit is compared with.
  const baseById = useMemo(() => effectiveCatalog({ ...s, profileOverrides: {}, customProfiles: [] }).profiles, [s]);
  const seriesList = useMemo(() => [...new Set([...catalog.series, ...all.map((p) => p.series)])].filter(Boolean).sort((a, b) => a.localeCompare(b, "he", { numeric: true })), [catalog, all]);

  const [series, setSeries] = useState<string>(() => seriesList.find((x) => all.some((p) => p.series === x)) ?? ALL);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const isEdited = (p: ProfileDef) => !!s.profileOverrides[p.id] && Object.keys(s.profileOverrides[p.id]).length > 0;
  const isCustom = (p: ProfileDef) => !baseById.has(p.id);
  const matchesFilter = (p: ProfileDef) => {
    if (filter === "hidden") return !!p.hidden;
    if (p.hidden) return false;
    if (filter === "used") return usage.has(p.id);
    if (filter === "unused") return !usage.has(p.id);
    if (filter === "missing") return !p.weightGm;
    if (filter === "edited") return isEdited(p);
    if (filter === "custom") return isCustom(p);
    return true;
  };

  const searching = q.trim().length > 0;
  const needle = q.trim().toLowerCase();
  const template = templateId ? catalog.templateById.get(templateId) : undefined;
  const inTemplate = template ? new Set(template.parts.map((p) => p.profileId)) : null;
  const shown = all.filter(
    (p) =>
      (searching || series === ALL || p.series === series) &&
      (!searching || `${p.makat} ${p.name} ${p.series} ${p.supplier} ${p.notes ?? ""} ${profileCategory(p)}`.toLowerCase().includes(needle)) &&
      (!inTemplate || inTemplate.has(p.id)) &&
      matchesFilter(p)
  );
  const seriesTemplates = series === ALL ? [] : catalog.templates.filter((t) => t.series === series);
  const countIn = (x: string) => all.filter((p) => p.series === x && !p.hidden).length;
  const counts: Record<Filter, number> = useMemo(() => {
    const pool = all.filter((p) => searching || series === ALL || p.series === series);
    const c = { all: 0, used: 0, unused: 0, missing: 0, edited: 0, custom: 0, hidden: 0 } as Record<Filter, number>;
    for (const p of pool) {
      if (p.hidden) {
        c.hidden++;
        continue;
      }
      c.all++;
      if (usage.has(p.id)) c.used++;
      else c.unused++;
      if (!p.weightGm) c.missing++;
      if (s.profileOverrides[p.id] && Object.keys(s.profileOverrides[p.id]).length) c.edited++;
      if (!baseById.has(p.id)) c.custom++;
    }
    return c;
  }, [all, searching, series, usage, s.profileOverrides, baseById]);

  // Shown profiles by series (search / all series), then by group.
  const bySeries = useMemo(() => {
    const m = new Map<string, ProfileDef[]>();
    for (const p of shown) m.set(p.series, [...(m.get(p.series) ?? []), p]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b, "he", { numeric: true }));
  }, [shown]);

  useEffect(() => {
    if (!flash) return;
    const el = document.getElementById(`profile-${flash}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = window.setTimeout(() => setFlash(null), 2500);
    return () => window.clearTimeout(t);
  }, [flash]);

  const chooseSeries = (x: string) => {
    setSeries(x);
    setTemplateId(null);
    setQ("");
  };
  const openNew = (from?: ProfileDef) =>
    setEditing({
      isNew: true,
      profile: from
        ? { ...from, id: `cp-${crypto.randomUUID()}`, makat: "", hidden: undefined }
        : { id: `cp-${crypto.randomUUID()}`, series: series === ALL ? seriesList[0] ?? "" : series, makat: "", name: "", weightGm: 0, supplier: "קליל" },
    });
  const save = (next: ProfileDef) => {
    set((x) => saveProfileEdit(x, next, baseById.get(next.id)));
    setEditing(null);
    // Show the saved profile: its series, no filter that would hide it.
    if (!searching && series !== ALL && next.series !== series) setSeries(next.series);
    if (templateId && !catalog.templateById.get(templateId)?.parts.some((p) => p.profileId === next.id)) setTemplateId(null);
    if (next.hidden ? filter !== "hidden" : filter === "hidden" || !matchesFilter(next)) setFilter(next.hidden ? "hidden" : "all");
    setFlash(next.id);
  };
  const quickSave = (p: ProfileDef, patch: Partial<ProfileDef>) => set((x) => saveProfileEdit(x, { ...p, ...patch }, baseById.get(p.id)));

  const renderGroupList = (list: ProfileDef[]) => {
    const groups = new Map<string, ProfileDef[]>();
    for (const p of list) {
      const c = profileCategory(p);
      groups.set(c, [...(groups.get(c) ?? []), p]);
    }
    return orderCategories(groups.keys()).map((c) => {
      const items = groups.get(c)!.sort((a, b) => a.makat.localeCompare(b.makat, "he", { numeric: true }));
      return (
        <div key={c} className="grid gap-1.5">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            {c} <span className="font-normal">({items.length})</span>
            <span className="flex-1 border-b border-slate-100" />
          </div>
          {view === "cards" ? (
            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
              {items.map((p) => (
                <ProfileCard
                  key={p.id}
                  p={p}
                  uses={usage.get(p.id)}
                  template={template ? usage.get(p.id)?.find((u) => u.template.id === template.id) : undefined}
                  edited={isEdited(p)}
                  custom={isCustom(p)}
                  flash={flash === p.id}
                  onOpen={() => setEditing({ profile: p, isNew: false })}
                />
              ))}
            </div>
          ) : (
            <ProfileTable
              items={items}
              usage={usage}
              defaultStock={s.cutting.stockLengthMm}
              isEdited={isEdited}
              isCustom={isCustom}
              flash={flash}
              onOpen={(p) => setEditing({ profile: p, isNew: false })}
              onQuick={quickSave}
            />
          )}
        </div>
      );
    });
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[13rem_minmax(0,1fr)] items-start">
      {/* Series */}
      <nav className="grid gap-1 lg:sticky lg:top-20 rounded-lg border border-slate-200 p-1.5 bg-slate-50/60 max-h-[75vh] overflow-y-auto" aria-label="סדרות">
        <div className="text-xs font-semibold text-slate-500 px-1.5 pt-1">סדרות</div>
        <div className="flex flex-wrap lg:grid gap-1">
          {seriesList.map((x) => {
            const n = countIn(x);
            const t = catalog.templates.filter((tt) => tt.series === x).length;
            const missing = all.some((p) => p.series === x && !p.hidden && !p.weightGm);
            const active = !searching && series === x;
            return (
              <button
                key={x}
                type="button"
                onClick={() => chooseSeries(x)}
                aria-current={active ? "true" : undefined}
                className={`rounded-md px-2 py-1.5 text-start text-sm flex items-center gap-2 ${active ? "bg-sky-600 text-white" : "bg-white hover:bg-sky-50 border border-slate-200 lg:border-transparent"}`}
              >
                <span className="font-semibold flex-1 truncate">{x}</span>
                {missing && <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-amber-200" : "bg-amber-400"}`} title="יש פרופילים ללא משקל" />}
                <span className={`text-[11px] tabular-nums ${active ? "text-sky-100" : n ? "text-slate-500" : "text-slate-300"}`} title={`${n} פרופילים · ${t} חלונות ודלתות`}>
                  {n}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => chooseSeries(ALL)}
            aria-current={!searching && series === ALL ? "true" : undefined}
            className={`rounded-md px-2 py-1.5 text-start text-sm ${!searching && series === ALL ? "bg-sky-600 text-white" : "bg-white hover:bg-sky-50 border border-slate-200 lg:border-transparent"}`}
          >
            כל הסדרות <span className="text-[11px] opacity-70">({all.filter((p) => !p.hidden).length})</span>
          </button>
        </div>
        <div className="text-[11px] text-slate-400 px-1.5 pb-1">המספר = פרופילים בסדרה</div>
      </nav>

      <div className="grid gap-3 min-w-0">
        {/* Header of the series: windows / doors, kg price, new profile */}
        <div className="rounded-lg border border-slate-200 p-3 grid gap-2 bg-white">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="min-w-0 flex-1">
              <div className="text-lg font-semibold">{searching ? `חיפוש: "${q.trim()}"` : series === ALL ? "כל הסדרות" : `סדרה ${series}`}</div>
              <div className="text-xs text-slate-500">
                {searching
                  ? `${shown.length} תוצאות מכל הסדרות`
                  : series === ALL
                  ? `${counts.all} פרופילים ב-${seriesList.length} סדרות`
                  : `${counts.all} פרופילים · ${seriesTemplates.length} חלונות ודלתות (תבניות ייצור)`}
              </div>
            </div>
            {!searching && series !== ALL && (
              <label className="flex items-center gap-1.5 text-sm">
                מחיר לק״ג
                <NumberField
                  className="w-20"
                  value={s.kgPriceBySeries[series] ?? null}
                  placeholder="חסר"
                  ariaLabel={`מחיר לק״ג לסדרה ${series}`}
                  onCommit={(v) =>
                    set((x) => {
                      const kg = { ...x.kgPriceBySeries };
                      if (v == null) delete kg[series];
                      else kg[series] = v;
                      return { ...x, kgPriceBySeries: kg };
                    })
                  }
                />
                ₪
              </label>
            )}
            <button type="button" className="btn btn-primary" onClick={() => openNew()}>
              <Plus className="w-4 h-4" aria-hidden />
              פרופיל חדש
            </button>
          </div>

          {!searching && series !== ALL && (
            <div className="grid gap-1">
              <div className="text-xs text-slate-500">חלונות ודלתות בסדרה — לחיצה מציגה רק את הפרופילים של אותו פריט, עם החלק והנוסחה:</div>
              {seriesTemplates.length === 0 ? (
                <div className="text-xs text-slate-400">אין תבניות ייצור לסדרה זו. מוסיפים תבנית במחירון ייצור ← תבניות ייצור.</div>
              ) : (
                <div className="grid gap-1">
                  <div className="flex flex-wrap gap-1.5">
                    <Chip active={!templateId} onClick={() => setTemplateId(null)}>
                      כל הפרופילים
                    </Chip>
                  </div>
                  {OPENING_KINDS.map((k) => {
                    const list = seriesTemplates.filter((t) => templateKind(t) === k);
                    if (!list.length) return null;
                    return (
                      <div key={k} className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-500 w-20 shrink-0">{OPENING_KIND_LABELS[k]}</span>
                        {list.map((t) => (
                          <Chip key={t.id} active={templateId === t.id} onClick={() => setTemplateId(templateId === t.id ? null : t.id)} title={t.notes || undefined}>
                            {t.name}
                          </Chip>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
              {template && (
                <div className="text-xs text-sky-800 bg-sky-50 border border-sky-100 rounded-md px-2 py-1">
                  {template.name}: {new Set(template.parts.map((p) => p.profileId)).size} פרופילים, {template.parts.length} חלקי חיתוך
                  {template.glass.length ? ` · ${template.glass.length} זכוכיות` : ""}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Search, filters, view */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-[14rem]">
            <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="חיפוש מק״ט / תיאור / קבוצה בכל הסדרות"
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
              ["unused", "לא בשימוש"],
              ["missing", "חסר משקל"],
              ["edited", "נערכו"],
              ["custom", "שהוספתי"],
              ["hidden", "מוסתרים"],
            ] as [Filter, string][]
          )
            .filter(([k]) => k === "all" || counts[k] > 0 || filter === k)
            .map(([k, label]) => (
              <Chip key={k} active={filter === k} onClick={() => setFilter(k)} tone={k === "missing" ? "warn" : undefined}>
                {label} <span className="opacity-60 tabular-nums">{counts[k]}</span>
              </Chip>
            ))}
        </div>

        {/* Profiles */}
        {shown.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 grid gap-2 justify-items-center">
            {searching ? "לא נמצאו פרופילים." : "אין פרופילים להצגה בבחירה זו."}
            <button type="button" className="btn btn-secondary" onClick={() => openNew()}>
              <Plus className="w-4 h-4" aria-hidden />
              הוספת פרופיל{!searching && series !== ALL ? ` לסדרה ${series}` : ""}
            </button>
          </div>
        ) : searching || series === ALL ? (
          bySeries.map(([sx, list]) => (
            <section key={sx} className="grid gap-2 rounded-lg border border-slate-200 p-2.5">
              <button type="button" className="text-start font-semibold hover:text-sky-700" onClick={() => chooseSeries(sx)} title="פתיחת הסדרה">
                סדרה {sx} <span className="text-xs font-normal text-slate-500">({list.length})</span>
              </button>
              {renderGroupList(list)}
            </section>
          ))
        ) : (
          <div className="grid gap-3">{renderGroupList(shown)}</div>
        )}
      </div>

      {editing && (
        <ProfileEditor
          key={editing.profile.id}
          editing={editing}
          base={baseById.get(editing.profile.id)}
          hasOverride={isEdited(editing.profile)}
          all={all}
          seriesList={seriesList}
          uses={usage.get(editing.profile.id) ?? []}
          kgPrice={(x) => s.kgPriceBySeries[x]}
          defaultStock={s.cutting.stockLengthMm}
          onCancel={() => setEditing(null)}
          onSave={save}
          onDuplicate={(p) => openNew(p)}
          onDelete={(p) => {
            set((x) => deleteCustomProfile(x, p.id));
            setEditing(null);
          }}
          onReset={(p) => {
            set((x) => {
              const o = { ...x.profileOverrides };
              delete o[p.id];
              return { ...x, profileOverrides: o };
            });
            setEditing(null);
            setFlash(p.id);
          }}
        />
      )}
    </div>
  );
}

function Thumb({ p, className }: { p: Pick<ProfileDef, "makat" | "image">; className: string }) {
  const src = p.image || bundledMakatImageUrl(p.makat);
  return src ? (
    <img src={src} alt={`שרטוט ${p.makat}`} loading="lazy" className={`object-contain bg-white ${className}`} />
  ) : (
    <div className={`grid place-items-center text-slate-300 bg-slate-50 ${className}`}>
      <ImagePlus className="w-5 h-5" aria-hidden />
    </div>
  );
}

function Badges({ p, edited, custom }: { p: ProfileDef; edited: boolean; custom: boolean }) {
  return (
    <>
      {custom && <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] px-1.5 leading-4">חדש</span>}
      {edited && <span className="rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[10px] px-1.5 leading-4">נערך</span>}
      {!p.weightGm && <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] px-1.5 leading-4">חסר משקל</span>}
      {p.hidden && <span className="rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[10px] px-1.5 leading-4">מוסתר</span>}
    </>
  );
}

function ProfileCard({
  p,
  uses,
  template,
  edited,
  custom,
  flash,
  onOpen,
}: {
  p: ProfileDef;
  uses?: ProfileUse[];
  template?: ProfileUse;
  edited: boolean;
  custom: boolean;
  flash: boolean;
  onOpen: () => void;
}) {
  const useTitle = uses?.map((u) => u.template.name).join("\n");
  return (
    <button
      id={`profile-${p.id}`}
      type="button"
      onClick={onOpen}
      className={`group text-start rounded-lg border bg-white p-2 grid gap-1.5 hover:border-sky-400 hover:shadow-sm transition ${flash ? "ring-2 ring-emerald-400 border-emerald-400" : p.weightGm ? "border-slate-200" : "border-amber-200"} ${p.hidden ? "opacity-60" : ""}`}
    >
      <div className="relative">
        <Thumb p={p} className="h-24 w-full rounded border border-slate-100" />
        <span className="absolute top-1 end-1 opacity-0 group-hover:opacity-100 rounded bg-white/90 border border-slate-200 p-0.5">
          <Pencil className="w-3.5 h-3.5 text-slate-600" aria-hidden />
        </span>
      </div>
      <div className="flex items-baseline gap-1.5 flex-wrap">
        <bdi dir="ltr" className="font-bold tabular-nums">
          {p.makat}
        </bdi>
        <Badges p={p} edited={edited} custom={custom} />
      </div>
      <div className="text-sm leading-snug line-clamp-2 min-h-[2.5em]">{p.name || <span className="text-slate-400">ללא תיאור</span>}</div>
      <div className="text-xs text-slate-500 flex flex-wrap gap-x-2">
        <span className="tabular-nums">{p.weightGm ? `${p.weightGm} ג׳/מ׳` : "—"}</span>
        {p.stockLengthMm ? <span className="tabular-nums">מוט {p.stockLengthMm / 1000} מ׳</span> : null}
        {p.supplier && p.supplier !== "קליל" ? <span>{p.supplier}</span> : null}
      </div>
      {template ? (
        <div className="text-[11px] text-sky-800 bg-sky-50 rounded px-1.5 py-0.5 grid gap-0.5">
          {template.parts.map((part, i) => (
            <div key={i} className="flex gap-1">
              <span className="truncate flex-1">{part.label || "חלק"}</span>
              <bdi dir="ltr" className="tabular-nums">
                {part.eq} ×{part.qty}
              </bdi>
            </div>
          ))}
        </div>
      ) : (
        <div className={`text-[11px] ${uses?.length ? "text-slate-600" : "text-slate-400"}`} title={useTitle}>
          {uses?.length ? `בשימוש ב-${uses.length} ${uses.length === 1 ? "חלון/דלת" : "חלונות/דלתות"}` : "לא בשימוש בתבניות"}
        </div>
      )}
    </button>
  );
}

function ProfileTable({
  items,
  usage,
  defaultStock,
  isEdited,
  isCustom,
  flash,
  onOpen,
  onQuick,
}: {
  items: ProfileDef[];
  usage: Map<string, ProfileUse[]>;
  defaultStock: number;
  isEdited: (p: ProfileDef) => boolean;
  isCustom: (p: ProfileDef) => boolean;
  flash: string | null;
  onOpen: (p: ProfileDef) => void;
  onQuick: (p: ProfileDef, patch: Partial<ProfileDef>) => void;
}) {
  return (
    <div className="overflow-x-auto border rounded-lg">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-slate-500 border-b bg-slate-50">
            <th className="py-1 px-2">שרטוט</th>
            <th className="text-start py-1 px-2">מק״ט</th>
            <th className="text-start py-1 px-2">תיאור</th>
            <th className="text-start py-1 px-2">גרם/מטר</th>
            <th className="text-start py-1 px-2">אורך מוט (מ״מ)</th>
            <th className="text-start py-1 px-2">בשימוש ב-</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((p) => {
            const uses = usage.get(p.id) ?? [];
            return (
              <tr key={p.id} id={`profile-${p.id}`} className={`border-b border-slate-100 ${flash === p.id ? "bg-emerald-50" : !p.weightGm ? "bg-amber-50/60" : ""} ${p.hidden ? "opacity-60" : ""}`}>
                <td className="py-1 px-2">
                  <Thumb p={p} className="h-10 w-14 rounded border border-slate-100" />
                </td>
                <td className="py-1 px-2 tabular-nums font-semibold">
                  <bdi dir="ltr">{p.makat}</bdi>
                </td>
                <td className="py-1 px-2">
                  <div>{p.name}</div>
                  <div className="flex gap-1 flex-wrap">
                    <Badges p={p} edited={isEdited(p)} custom={isCustom(p)} />
                  </div>
                </td>
                <td className="py-1 px-2">
                  <NumberField className="w-20" value={p.weightGm || null} placeholder="חסר" ariaLabel={`משקל ${p.makat}`} onCommit={(v) => onQuick(p, { weightGm: v ?? 0 })} />
                </td>
                <td className="py-1 px-2">
                  <NumberField className="w-20" value={p.stockLengthMm ?? null} placeholder={String(defaultStock)} ariaLabel={`אורך מוט ${p.makat}`} onCommit={(v) => onQuick(p, { stockLengthMm: v ?? undefined })} />
                </td>
                <td className="py-1 px-2 text-xs text-slate-600 max-w-[16rem]">
                  {uses.length ? <span title={uses.map((u) => u.template.name).join("\n")}>{uses.map((u) => u.template.name).slice(0, 2).join(", ")}{uses.length > 2 ? ` +${uses.length - 2}` : ""}</span> : <span className="text-slate-400">—</span>}
                </td>
                <td className="py-1 px-2">
                  <button type="button" className="btn btn-ghost px-1.5" aria-label={`עריכת ${p.makat}`} onClick={() => onOpen(p)}>
                    <Pencil className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- Klil data

const fmtNum = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });

/** Official data of the makat from the Klil professional centre, with a button to take its weight / bar length. */
function KlilPanel({ makat, weightGm, stockLengthMm, onApply }: { makat: string; weightGm: number; stockLengthMm?: number; onApply: (p: Partial<ProfileDef>) => void }) {
  const k = klilInfo(makat);
  if (!k) return null;
  const bar = k.barLengthM ? Math.round(k.barLengthM * 1000) : undefined;
  const differs = (k.weightGm && k.weightGm !== weightGm) || (bar && bar !== stockLengthMm);
  const rows: [string, string | undefined][] = [
    ["משקל", k.weightGm ? `${fmtNum.format(k.weightGm)} גרם/מ׳` : undefined],
    ["אורך מוט", k.barLengthM ? `${fmtNum.format(k.barLengthM)} מ׳` : undefined],
    ["שטח חתך", k.areaMm2 ? `${fmtNum.format(k.areaMm2)} ממ״ר` : undefined],
    ["היקף", k.perimeterMm ? `${fmtNum.format(k.perimeterMm)} מ״מ` : undefined],
    ["מומנט אינרציה X / Y", k.ixCm4 != null ? `${fmtNum.format(k.ixCm4)} / ${fmtNum.format(k.iyCm4 ?? 0)} ס״מ⁴` : undefined],
    ["מומנט התנגדות X / Y", k.wxCm3 != null ? `${fmtNum.format(k.wxCm3)} / ${fmtNum.format(k.wyCm3 ?? 0)} ס״מ³` : undefined],
  ];
  return (
    <div className="rounded-md border border-sky-100 bg-sky-50/60 px-3 py-2 text-sm grid gap-1.5">
      <div className="flex items-baseline gap-2 flex-wrap">
        <span className="font-semibold">נתוני קליל</span>
        <span className="text-slate-700">{k.name}</span>
        <bdi dir="ltr" className="text-xs text-slate-500 tabular-nums">
          {k.makat}
        </bdi>
        {k.catalogOnly && <span className="text-xs text-slate-500">(מקטלוג הסדרה)</span>}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-0.5 text-xs">
        {rows
          .filter(([, v]) => v)
          .map(([label, v]) => (
            <div key={label}>
              <span className="text-slate-500">{label}: </span>
              <span className="tabular-nums">{v}</span>
            </div>
          ))}
      </div>
      {k.compatible?.length ? <div className="text-xs text-slate-600">תואם לסדרות: {k.compatible.join(" · ")}</div> : null}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {k.pdf && (
          <a href={k.pdf} target="_blank" rel="noreferrer" className="text-sky-700 underline">
            שרטוט PDF
          </a>
        )}
        {k.dwg && (
          <a href={k.dwg} target="_blank" rel="noreferrer" className="text-sky-700 underline">
            קובץ DWG
          </a>
        )}
        {differs ? (
          <button
            type="button"
            className="btn btn-ghost px-2 py-0.5 text-xs ms-auto"
            onClick={() => onApply({ ...(k.weightGm ? { weightGm: k.weightGm } : {}), ...(bar ? { stockLengthMm: bar } : {}) })}
          >
            עדכון משקל ואורך מוט לפי קליל
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Editor

function ProfileEditor({
  editing,
  base,
  hasOverride,
  all,
  seriesList,
  uses,
  kgPrice,
  defaultStock,
  onCancel,
  onSave,
  onDuplicate,
  onDelete,
  onReset,
}: {
  editing: Editing;
  base?: ProfileDef;
  hasOverride: boolean;
  all: ProfileDef[];
  seriesList: string[];
  uses: ProfileUse[];
  kgPrice: (series: string) => number | undefined;
  defaultStock: number;
  onCancel: () => void;
  onSave: (p: ProfileDef) => void;
  onDuplicate: (p: ProfileDef) => void;
  onDelete: (p: ProfileDef) => void;
  onReset: (p: ProfileDef) => void;
}) {
  const [d, setD] = useState<ProfileDef>(editing.profile);
  const isCatalog = !!base;
  // Cutting shape of each use, from the Klil catalog (or the template's manual shape).
  const cutsByTemplate = useMemo(() => {
    const byId = new Map(all.map((p) => [p.id, p]));
    return new Map(uses.map((u) => [u.template.id, resolveTemplateCuts(u.template, (id) => byId.get(id))]));
  }, [all, uses]);
  const patch = (p: Partial<ProfileDef>) => setD((x) => ({ ...x, ...p }));

  const makat = d.makat.trim();
  const duplicate = makat ? all.find((p) => p.id !== d.id && p.makat.trim() === makat && p.series === d.series.trim()) : undefined;
  const otherSeries = makat ? all.filter((p) => p.id !== d.id && p.makat.trim() === makat && p.series !== d.series.trim()).map((p) => p.series) : [];
  const errors = [!makat && "חסר מק״ט", !d.series.trim() && "חסרה סדרה", duplicate && `מק״ט ${makat} כבר קיים בסדרה ${d.series} (${duplicate.name})`].filter(Boolean) as string[];
  const changed = JSON.stringify(d) !== JSON.stringify(editing.profile);
  const stock = d.stockLengthMm || defaultStock;
  const barKg = kgOf(d, stock);
  const price = kgPrice(d.series.trim());
  const bundled = bundledMakatImageUrl(d.makat);
  const autoCategory = profileCategory({ name: d.name });

  const close = () => {
    if (!changed || window.confirm("לצאת בלי לשמור את השינויים?")) onCancel();
  };
  const title = editing.isNew ? "פרופיל חדש" : `פרופיל ${d.makat}${d.name ? ` — ${d.name}` : ""}`;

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
                const msg = uses.length
                  ? `הפרופיל בשימוש ב-${uses.length} תבניות (${uses.map((u) => u.template.name).join(", ")}). מחיקתו תסיר אותו מהתבניות. למחוק?`
                  : `למחוק את הפרופיל ${d.makat}?`;
                if (window.confirm(msg)) onDelete(editing.profile);
              }}
            >
              <Trash2 className="w-4 h-4" aria-hidden />
              מחיקה
            </button>
          )}
          {!editing.isNew && isCatalog && (
            <button type="button" className="btn btn-ghost me-auto" onClick={() => patch({ hidden: !d.hidden })} title="פרופיל מהקטלוג לא נמחק (התבניות משתמשות בו) — אפשר להסתיר אותו מהרשימה">
              {d.hidden ? <Eye className="w-4 h-4" aria-hidden /> : <EyeOff className="w-4 h-4" aria-hidden />}
              {d.hidden ? "החזרה לרשימה" : "הסתרה מהרשימה"}
            </button>
          )}
          {!editing.isNew && isCatalog && hasOverride && (
            <button type="button" className="btn btn-ghost" onClick={() => window.confirm("להחזיר את הפרופיל לנתוני הקטלוג המקוריים (משקל, תיאור, תמונה, הערות)?") && onReset(editing.profile)}>
              <RotateCcw className="w-4 h-4" aria-hidden />
              איפוס למקור
            </button>
          )}
          {!editing.isNew && (
            <button type="button" className="btn btn-ghost" onClick={() => onDuplicate(d)} title="פרופיל חדש עם אותם נתונים (למשל גרסה בסדרה אחרת)">
              <Copy className="w-4 h-4" aria-hidden />
              שכפול
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={close}>
            ביטול
          </button>
          <button type="button" className="btn btn-primary" disabled={errors.length > 0 || (!editing.isNew && !changed)} onClick={() => onSave({ ...d, makat, series: d.series.trim() })}>
            {editing.isNew ? "הוספת הפרופיל" : "שמירה"}
          </button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <PhotoPicker
          image={d.image}
          bundled={bundled}
          alt={`שרטוט ${d.makat}`}
          bundledLabel="שרטוט מהקטלוג"
          note="התמונה מופיעה בהזמנות, ברשימות החיתוך וב-PDF."
          onChange={(image) => patch({ image })}
        />

        {/* Data */}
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
            <Field label="סדרה *" hint={isCatalog ? "מהקטלוג" : "בחרו או הקלידו סדרה חדשה"}>
              <input
                list="profile-series-options"
                readOnly={isCatalog}
                value={d.series}
                onChange={(e) => patch({ series: e.target.value })}
                className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm ${isCatalog ? "bg-slate-50 text-slate-600" : "bg-white"}`}
              />
              <datalist id="profile-series-options">
                {seriesList.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </Field>
            <Field label="ספק">
              <input list="profile-supplier-options" value={d.supplier} onChange={(e) => patch({ supplier: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <datalist id="profile-supplier-options">
                {[...new Set([...SUPPLIERS, ...all.map((p) => p.supplier).filter(Boolean)])].map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </Field>
          </div>
          <Field label="תיאור">
            <input value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="למשל: מסילה תחתונה, כנף צד, מזוזה חלקה" className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="קבוצה בסדרה">
              <select value={d.category ?? ""} onChange={(e) => patch({ category: e.target.value || undefined })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="">אוטומטי — {autoCategory}</option>
                {[...PROFILE_CATEGORIES.map((c) => c.name), OTHER_CATEGORY].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="משקל (גרם למטר)" hint={base && base.weightGm !== d.weightGm ? `בקטלוג: ${base.weightGm || "—"}` : undefined}>
              <NumberField className="w-full" value={d.weightGm || null} placeholder="חסר" onCommit={(v) => patch({ weightGm: v ?? 0 })} />
            </Field>
            <Field label="אורך מוט (מ״מ)" hint={`ריק = ${defaultStock} (הגדרות חיתוך)`}>
              <NumberField className="w-full" value={d.stockLengthMm ?? null} placeholder={String(defaultStock)} onCommit={(v) => patch({ stockLengthMm: v ?? undefined })} />
            </Field>
          </div>
          <div className="rounded-md bg-slate-50 border border-slate-100 px-3 py-2 text-sm flex flex-wrap gap-x-5 gap-y-1">
            <span>
              משקל מוט ({stock / 1000} מ׳): <b className="tabular-nums">{d.weightGm ? `${fmt1.format(barKg)} ק״ג` : "—"}</b>
            </span>
            <span>
              מחיר לק״ג בסדרה: <b className="tabular-nums">{price != null ? `${fmt1.format(price)} ₪` : "חסר"}</b>
            </span>
            <span>
              עלות מוט: <b className="tabular-nums">{d.weightGm && price != null ? ils.format(barKg * price) : "—"}</b>
            </span>
          </div>
          <Field label="הערות">
            <textarea value={d.notes ?? ""} onChange={(e) => patch({ notes: e.target.value })} rows={2} placeholder="למשל: גוון, ספק חלופי, תאימות לסדרה אחרת" className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
          </Field>
          {otherSeries.length > 0 && <div className="text-xs text-slate-500">המק״ט קיים גם בסדרות: {[...new Set(otherSeries)].join(", ")}</div>}
          {d.supplier === "קליל" && <KlilPanel makat={d.makat} weightGm={d.weightGm} stockLengthMm={d.stockLengthMm} onApply={patch} />}
          {errors.length > 0 && (makat || !editing.isNew) && <div className="text-sm text-rose-700">{errors.join(" · ")}</div>}

          {/* Where it is used */}
          <div className="grid gap-1.5">
            <div className="font-semibold text-sm">בשימוש בחלונות ודלתות</div>
            {uses.length === 0 ? (
              <div className="text-sm text-slate-500">
                {editing.isNew ? "אחרי ההוספה אפשר לשייך את הפרופיל לחלון או דלת" : "הפרופיל לא משמש באף תבנית"} — במחירון ייצור ← תבניות ייצור, בעריכת התבנית מוסיפים חלק עם הפרופיל ונוסחת החיתוך.
              </div>
            ) : (
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-slate-500 bg-slate-50 border-b">
                      <th className="text-start py-1 px-2">חלון / דלת</th>
                      <th className="text-start py-1 px-2">סוג</th>
                      <th className="text-start py-1 px-2">חלק</th>
                      <th className="text-start py-1 px-2">נוסחת חיתוך</th>
                      <th className="text-start py-1 px-2">כמות</th>
                      <th className="text-start py-1 px-2">צורת חיתוך</th>
                    </tr>
                  </thead>
                  <tbody>
                    {uses.flatMap((u) =>
                      u.parts.map((part, i) => (
                        <tr key={`${u.template.id}-${i}`} className="border-b border-slate-100 last:border-0">
                          <td className="py-1 px-2">{i === 0 ? u.template.name : ""}</td>
                          <td className="py-1 px-2 text-xs text-slate-500">{i === 0 ? OPENING_KIND_LABELS[u.kind] : ""}</td>
                          <td className="py-1 px-2">{part.label || "—"}</td>
                          <td className="py-1 px-2 tabular-nums">
                            <bdi dir="ltr">{part.eq}</bdi>
                            {part.angle ? <span className="text-xs text-slate-500"> · {part.angle}</span> : null}
                          </td>
                          <td className="py-1 px-2 tabular-nums">{part.qty}</td>
                          <td className="py-1 px-2">
                            {(() => {
                              const cut = cutsByTemplate.get(u.template.id)?.[u.template.parts.indexOf(part)] ?? undefined;
                              return (
                                <span className="inline-flex items-center gap-1" title={cut?.source ?? cut?.notes.join("\n")}>
                                  <AxisTag axis={cut?.axis} />
                                  <CutShapeSvg cut={cut} className="w-20 h-6" />
                                </span>
                              );
                            })()}
                          </td>
                        </tr>
                      ))
                    )}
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
