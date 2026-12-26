// "החלפת זכוכית": one glass for all the windows of the quotation, or for the ones ticked.
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { AppState, LineItem } from "../types";
import { GAP_OPTIONS, glazingIssue, PANE_THICKNESSES } from "../production/glassRules";
import { lineProductionSeries } from "../production/matching";
import { EKLIEN_GLASS, EKLIEN_GLASS_OPTIONS } from "./eklienPricing";
import { buildForLine, changeGlass, GLASS_LINE, glassText, hasGlass, withEklienGlass, type EklienGlassChoice, type GlassChoice, type GlassContext } from "./glassChange";
import { lineTotal, parseLooseNumber } from "./pricing";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS" });
const selectClass = "w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm";
const eklienGlassPart = (l: LineItem) => l.eklien?.autoDetails?.split(" · ").find((p) => p.startsWith("זכוכית ")) ?? "";

export default function GlassChangeDialog({ state, newId, onApply, onClose }: {
  state: AppState;
  newId: () => string;
  onApply: (items: LineItem[], ids: string[]) => void;
  onClose: () => void;
}) {
  const settings = state.production.settings;
  const types = settings.glassTypes;
  const lines = useMemo(() => state.current.items.filter((it) => hasGlass(it, state.profiles)), [state.current.items, state.profiles]);
  const own = lines.filter((l) => !l.eklien);
  const eklien = lines.filter((l) => l.eklien);
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(lines.map((l) => l.id)));
  const [glass, setGlass] = useState<GlassChoice>({ typeId: "clear", tempered: false, argon: false, addPerM2: 0 });
  const [ekGlass, setEkGlass] = useState<EklienGlassChoice>(() => ({ glassId: "standard", options: eklien[0]?.eklien?.glassOptions ?? [] }));

  const ctx: GlassContext = useMemo(() => ({ profiles: state.profiles, settings, newId }), [state.profiles, settings, newId]);
  const next = useMemo(() => changeGlass(state.current.items, ids, { glass, eklien: ekGlass }, ctx), [state.current.items, ids, glass, ekGlass, ctx]);
  const diff = next.reduce((s, l) => s + lineTotal(l), 0) - state.current.items.reduce((s, l) => s + lineTotal(l), 0);

  const known = settings.glassConfigs.map((g) => g.series);
  const seriesOf = (l: LineItem) => lineProductionSeries(l, known, state.profiles.find((p) => p.id === l.profileId)?.spec);
  const chosenOwn = own.filter((l) => ids.has(l.id));
  const builds = chosenOwn.map((l) => ({ l, build: buildForLine(l, glass, ctx) }));
  const noBuild = builds.filter((b) => !b.build).length;
  const issues = [...new Set(builds.map((b) => b.build && glazingIssue(seriesOf(b.l), b.build)).filter((x): x is string => Boolean(x)))];

  const toggle = (list: LineItem[], on: boolean) => {
    const s = new Set(ids);
    for (const l of list) if (on) s.add(l.id); else s.delete(l.id);
    setIds(s);
  };
  const setBuild = (patch: Partial<NonNullable<GlassChoice["build"]>>) => setGlass((g) => ({ ...g, build: { outer: "6", gapMm: 12, inner: "6", ...g.build, ...patch } }));
  const preview = (l: LineItem) => {
    if (l.eklien) return eklienGlassPart(ids.has(l.id) ? withEklienGlass(l, ekGlass) : l);
    if (!ids.has(l.id)) return "ללא שינוי";
    return glassText(glass.typeId, buildForLine(l, glass, ctx), types, glass).slice(GLASS_LINE.length + 1);
  };

  const list = (title: string, group: LineItem[]) => (
    <div className="rounded-lg border border-slate-200">
      <label className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium">
        <input type="checkbox" className="h-4 w-4" checked={group.every((l) => ids.has(l.id))} onChange={(e) => toggle(group, e.target.checked)} />
        {title} ({group.filter((l) => ids.has(l.id)).length} מתוך {group.length})
      </label>
      <ul className="max-h-52 overflow-y-auto divide-y divide-slate-100">
        {group.map((l) => (
          <li key={l.id}>
            <label className="flex items-start gap-2 px-3 py-1.5 text-sm cursor-pointer hover:bg-slate-50">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={ids.has(l.id)} onChange={(e) => toggle([l], e.target.checked)} />
              <span className="min-w-0 flex-1">
                <bdi className="font-medium">{l.configuration?.reference || l.profileName || `פריט ${state.current.items.indexOf(l) + 1}`}</bdi>
                {" "}<bdi dir="ltr" className="text-slate-500">{l.widthCm}×{l.heightCm}</bdi>
                {l.location ? <span className="text-slate-500"> · {l.location}</span> : null}
                <span className="block text-xs text-sky-800">{preview(l)}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3" onClick={onClose}>
      <div role="dialog" aria-label="החלפת זכוכית" data-testid="glass-change" className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 p-4 pb-2">
          <div>
            <h3 className="text-lg font-semibold">החלפת זכוכית בהצעה</h3>
            <p className="text-sm text-slate-600">הזכוכית שתיבחר תיכתב בכל חלון מסומן: בפרטים, בשרטוט, ב-PDF ובהזמנת הזכוכית.</p>
          </div>
          <button type="button" aria-label="סגירה" className="rounded p-1 hover:bg-slate-100" onClick={onClose}><X className="h-5 w-5" aria-hidden /></button>
        </div>
        <div className="grid gap-4 overflow-y-auto px-4 pb-3">
          {lines.length === 0 && <p className="text-sm text-slate-500">אין בהצעה חלונות או דלתות עם זכוכית.</p>}
          {own.length > 0 && (
            <section className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">סוג זכוכית
                  <select className={selectClass} value={glass.typeId} onChange={(e) => setGlass({ ...glass, typeId: e.target.value })}>
                    {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">עובי והרכב
                  <select className={selectClass} value={!glass.build ? "series" : glass.build.gapMm > 0 ? "double" : "single"} onChange={(e) => (e.target.value === "series" ? setGlass({ ...glass, build: undefined }) : setBuild({ gapMm: e.target.value === "double" ? 12 : 0 }))}>
                    <option value="series">לפי הסדרה של כל חלון</option>
                    <option value="double">בידודית — אותו הרכב לכולם</option>
                    <option value="single">זכוכית יחידה — אותו עובי לכולם</option>
                  </select>
                </label>
              </div>
              {glass.build && (
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <label className="grid gap-1">{glass.build.gapMm > 0 ? "חוץ (מ״מ)" : "עובי (מ״מ)"}
                    <select className={selectClass} value={glass.build.outer} onChange={(e) => setBuild({ outer: e.target.value })}>{PANE_THICKNESSES.map((t) => <option key={t}>{t}</option>)}</select>
                  </label>
                  {glass.build.gapMm > 0 && (
                    <>
                      <label className="grid gap-1">מרווח (מ״מ)
                        <select className={selectClass} value={glass.build.gapMm} onChange={(e) => setBuild({ gapMm: Number(e.target.value) })}>{GAP_OPTIONS.filter((g) => g > 0).map((g) => <option key={g}>{g}</option>)}</select>
                      </label>
                      <label className="grid gap-1">פנים (מ״מ)
                        <select className={selectClass} value={glass.build.inner} onChange={(e) => setBuild({ inner: e.target.value })}>{PANE_THICKNESSES.map((t) => <option key={t}>{t}</option>)}</select>
                      </label>
                    </>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={glass.tempered} onChange={(e) => setGlass({ ...glass, tempered: e.target.checked })} />מחוסמת</label>
                <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={glass.argon} onChange={(e) => setGlass({ ...glass, argon: e.target.checked })} />גז ארגון (בבידודית)</label>
                <label className="flex items-center gap-2">תוספת למחיר, ₪ למ״ר לפני מע״מ
                  <input inputMode="decimal" placeholder="0" className="w-20 rounded-md border border-slate-300 px-2 py-1" onChange={(e) => setGlass({ ...glass, addPerM2: Math.max(0, parseLooseNumber(e.target.value)) })} />
                </label>
              </div>
              {issues.map((t) => <p key={t} className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{t}</p>)}
              {noBuild > 0 && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">ל-{noBuild} חלונות אין הרכב זכוכית רשום לסדרה. ייכתב רק סוג הזכוכית; כדי לקבוע עובי בחרו הרכב.</p>}
              {list(eklien.length ? "חלונות קליל / Alumil ואחרים" : "חלונות ודלתות", own)}
            </section>
          )}
          {eklien.length > 0 && (
            <section className="grid gap-3">
              <label className="grid gap-1 text-sm">זכוכית לחלונות EKLIEN (המחיר מתעדכן לפי המחירון)
                <select className={selectClass} value={ekGlass.glassId} onChange={(e) => setEkGlass({ ...ekGlass, glassId: e.target.value })}>
                  <option value="standard">הזכוכית הרגילה של כל סדרה</option>
                  {EKLIEN_GLASS.map((g) => <option key={g.id} value={g.id}>{g.group} {g.name}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {EKLIEN_GLASS_OPTIONS.map((o) => (
                  <label key={o.id} className="flex items-center gap-2">
                    <input type="checkbox" className="h-4 w-4" checked={ekGlass.options.includes(o.id)} onChange={(e) => setEkGlass({ ...ekGlass, options: e.target.checked ? [...ekGlass.options, o.id] : ekGlass.options.filter((x) => x !== o.id) })} />
                    {o.name}
                  </label>
                ))}
              </div>
              {list("חלונות EKLIEN", eklien)}
            </section>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4">
          <span className="text-sm" data-testid="glass-diff">שינוי במחיר לפני מע״מ: <b><bdi dir="ltr">{diff > 0 ? "+" : ""}{money.format(diff)}</bdi></b></span>
          <div className="flex gap-2">
            <button type="button" className="rounded-lg border bg-white px-4 py-2 hover:bg-slate-50" onClick={onClose}>ביטול</button>
            <button type="button" className="rounded-lg bg-sky-600 px-4 py-2 text-white disabled:opacity-50" disabled={ids.size === 0} onClick={() => onApply(next, [...ids])}>החלפה ב-{ids.size} חלונות</button>
          </div>
        </div>
      </div>
    </div>
  );
}
