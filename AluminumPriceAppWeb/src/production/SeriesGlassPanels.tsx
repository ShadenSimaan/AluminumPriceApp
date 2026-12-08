// מחירון ייצור — glass by series: the build-up (outer – gap – inner) of every series, its glazing range,
// glass cutting formulas and purchase price; the glass price list by pane; and how every price profile is
// linked to a series and which glass it gets.
import { useMemo, useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";

const newId = () => crypto.randomUUID();
import type { Manufacturer, Profile } from "../types";
import { isWindowProduct, seriesInfo } from "../quote/profileSpec";
import { findManufacturer } from "../quote/manufacturers";
import type { EffectiveCatalog } from "./catalog";
import {
  GAP_OPTIONS,
  GLASS_DEDUCTIONS,
  GLAZING_RANGE,
  PANE_THICKNESSES,
  buildCode,
  buildFromGlazing,
  buildThicknessMm,
  defaultBuild,
  findGlassConfig,
  glassConfigCode,
  glassFromDeduction,
  glazingIssue,
  paneMm,
  priceOfBuild,
} from "./glassRules";
import { specKind } from "./matching";
import type { CostingSettings, GlassConfig } from "./types";
import { NumberField, TextField, VerifyBadge } from "./ui";

type SetFn = (fn: (s: CostingSettings) => CostingSettings) => void;

const SERIES_ALIAS: Record<string, string> = { s350: "S350" };
const salesSeries = (s: string) => SERIES_ALIAS[s] ?? s;

/** Glass cutting formulas known for a series: template glass formulas and series rules. */
function seriesGlassFormulas(series: string, catalog: EffectiveCatalog): { text: string; from: string; estimated?: boolean }[] {
  const key = series.toUpperCase();
  const out: { text: string; from: string; estimated?: boolean }[] = [];
  for (const t of catalog.templates) {
    if (t.series.toUpperCase() !== key) continue;
    for (const g of t.glass) out.push({ text: `${g.eqW} × ${g.eqH}${g.qty > 1 ? ` (×${g.qty})` : ""}`, from: `${t.id} ${t.name}` });
  }
  for (const d of GLASS_DEDUCTIONS) {
    if (d.series.toUpperCase() !== key) continue;
    const w = d.kind === "fixed" ? `L-${d.w}` : d.leaves > 1 ? `L/${d.leaves}-${d.w}` : `L-${d.w}`;
    const text = `${w} × H-${d.h}`;
    if (!out.some((o) => o.text.startsWith(text))) out.push({ text, from: d.source, estimated: d.estimated });
  }
  return out;
}

function companyOf(series: string, manufacturers: Manufacturer[]): string {
  const info = seriesInfo(salesSeries(series));
  if (!info) return series === "מעקה" ? "מעקות" : "";
  return [findManufacturer(manufacturers, info.manufacturerId)?.name, info.family].filter(Boolean).join(" · ");
}

const thkOf = (cfg: GlassConfig, side: "outer" | "inner") =>
  side === "outer" ? cfg.outerThk || String(cfg.outerMm) : cfg.innerThk || String(cfg.innerMm);

/** Pane thickness text → the config fields (numeric mm + the text when laminated). */
function paneFields(side: "outer" | "inner", thk: string): Partial<GlassConfig> {
  const mm = paneMm({ thickness: thk, typeId: "clear" });
  return side === "outer"
    ? { outerMm: Math.round(mm), outerThk: thk.includes("+") ? thk : undefined }
    : { innerMm: Math.round(mm), innerThk: thk.includes("+") ? thk : undefined };
}

export function SeriesGlassConfigs({
  s,
  set,
  catalog,
  manufacturers,
  profiles,
}: {
  s: CostingSettings;
  set: SetFn;
  catalog: EffectiveCatalog;
  manufacturers: Manufacturer[];
  profiles: Profile[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const update = (i: number, patch: Partial<GlassConfig>) =>
    set((x) => ({ ...x, glassConfigs: x.glassConfigs.map((g, k) => (k === i ? { ...g, ...patch } : g)) }));
  const usedBy = (series: string) =>
    profiles.filter((p) => {
      const sp = p.spec;
      if (!sp) return false;
      const k = series.toUpperCase();
      return [sp.series, sp.altSeries, sp.production.series].some((x) => x?.toUpperCase() === k) || (series === "מעקה" && sp.category === "railing");
    });
  const unverified = s.glassConfigs.filter((g) => g.verified === false).length;

  return (
    <div className="grid gap-2">
      <p className="text-xs text-slate-500">
        הרכב הזכוכית של כל סדרה משמש כברירת מחדל בהזמנת הזכוכית ובחישוב העלות. ״מחיר מחירון״ מחושב ממחירון הזכוכית לפי עובי (למטה);
        כשמזינים ״מחיר ספק בפועל״ — הוא המחיר של ההרכב הזה בהזמנות (בתוספת חיסום/ציפוי כשנבחרו). סדרות שסומנו ״לאימות״ נאספו ממקורות היצרן ויש לאשר מול מפעל הזכוכית.
        {unverified > 0 && <> {unverified} הרכבים לאימות.</>}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[980px]">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1.5 px-1">סדרה</th>
              <th className="text-start py-1.5 px-1">חוץ</th>
              <th className="text-start py-1.5 px-1">מרווח</th>
              <th className="text-start py-1.5 px-1">פנים</th>
              <th className="text-start py-1.5 px-1">הרכב · עובי</th>
              <th className="text-start py-1.5 px-1">טווח זיגוג הסדרה</th>
              <th className="text-end py-1.5 px-1">מחיר מחירון/מ״ר</th>
              <th className="text-end py-1.5 px-1">מחיר ספק בפועל/מ״ר</th>
              <th className="text-start py-1.5 px-1">סטטוס</th>
              <th className="py-1.5 px-1" />
            </tr>
          </thead>
          <tbody>
            {s.glassConfigs.map((g, i) => {
              const build = defaultBuild(g, "clear");
              const listPrice = priceOfBuild(build, s.glassPrices, s.glassTypes).price;
              const range = GLAZING_RANGE[g.series] ?? GLAZING_RANGE[g.series.toUpperCase()];
              const issue = glazingIssue(g.series, build);
              const formulas = seriesGlassFormulas(g.series === "S350" ? "s350" : g.series === "9200" ? "9000" : g.series, catalog);
              const users = usedBy(g.series);
              const expanded = open === i;
              return [
                <tr key={`r${i}`} className={`border-b border-slate-100 ${issue ? "bg-rose-50/50" : g.verified === false ? "bg-amber-50/40" : ""}`}>
                  <td className="py-1 px-1">
                    <button type="button" className="inline-flex items-center gap-1 font-medium" onClick={() => setOpen(expanded ? null : i)} aria-expanded={expanded}>
                      <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
                      <TextField className="w-20" value={g.series} onCommit={(series) => update(i, { series })} ariaLabel="סדרה" />
                    </button>
                    <div className="text-[11px] text-slate-500 ps-5">{companyOf(g.series, manufacturers)}</div>
                  </td>
                  <td className="py-1 px-1">
                    <select className="spec-input w-auto" value={thkOf(g, "outer")} onChange={(e) => update(i, paneFields("outer", e.target.value))} aria-label="זכוכית חוץ">
                      {[...new Set([...PANE_THICKNESSES, thkOf(g, "outer")])].map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1 px-1">
                    <select className="spec-input w-auto" value={g.gapMm} onChange={(e) => update(i, { gapMm: Number(e.target.value), ...(Number(e.target.value) && !g.innerMm ? { innerMm: 4 } : {}) })} aria-label="מרווח אוויר">
                      {[...new Set([...GAP_OPTIONS, g.gapMm])].map((v) => (
                        <option key={v} value={v}>
                          {v ? `${v} מ״מ` : "יחידה"}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1 px-1">
                    {g.gapMm ? (
                      <select className="spec-input w-auto" value={thkOf(g, "inner")} onChange={(e) => update(i, paneFields("inner", e.target.value))} aria-label="זכוכית פנים">
                        {[...new Set([...PANE_THICKNESSES, thkOf(g, "inner")])].map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-1 px-1 whitespace-nowrap" dir="ltr">
                    <span className="font-medium">{glassConfigCode(g)}</span> <span className="text-slate-500">· {buildThicknessMm(build)} מ״מ</span>
                  </td>
                  <td className="py-1 px-1 text-xs">
                    {range ? (
                      <span title={range.source}>
                        {range.min}–{range.max} מ״מ
                      </span>
                    ) : (
                      <span className="text-slate-400">לא ידוע</span>
                    )}
                    {issue && <div className="text-rose-700">מחוץ לטווח</div>}
                  </td>
                  <td className="py-1 px-1 text-end tabular-nums">₪{listPrice}</td>
                  <td className="py-1 px-1 text-end">
                    <NumberField className="w-20" value={g.pricePerM2 ?? null} onCommit={(v) => update(i, { pricePerM2: v && v > 0 ? v : undefined })} ariaLabel="מחיר ספק בפועל" />
                  </td>
                  <td className="py-1 px-1">
                    <label className="flex items-center gap-1 text-xs whitespace-nowrap">
                      <input type="checkbox" checked={g.verified !== false} onChange={(e) => update(i, { verified: e.target.checked })} />
                      {g.verified === false ? <VerifyBadge /> : "מאושר"}
                    </label>
                  </td>
                  <td className="py-1 px-1">
                    <button type="button" className="btn btn-ghost px-2 text-rose-600" aria-label="מחיקה" onClick={() => set((x) => ({ ...x, glassConfigs: x.glassConfigs.filter((_, k) => k !== i) }))}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>,
                expanded ? (
                  <tr key={`d${i}`} className="border-b border-sky-100 bg-sky-50/40">
                    <td colSpan={10} className="px-3 py-2 grid gap-2 text-xs">
                      <div className="grid sm:grid-cols-2 gap-2">
                        <label className="grid gap-1">
                          מקור ההרכב
                          <TextField className="w-full" value={g.source ?? ""} onCommit={(source) => update(i, { source: source || undefined })} />
                        </label>
                        <label className="grid gap-1">
                          הערה (מודפסת בהזמנה)
                          <TextField className="w-full" value={g.note ?? ""} onCommit={(note) => update(i, { note: note || undefined })} />
                        </label>
                      </div>
                      {range && <div className="text-slate-600">טווח זיגוג: {range.source}</div>}
                      <div>
                        <div className="font-medium text-slate-700">נוסחאות זכוכית (מידת זכוכית לחיתוך, L = רוחב, H = גובה, מ״מ)</div>
                        {formulas.length ? (
                          <ul className="grid gap-0.5 mt-1">
                            {formulas.map((f, k) => (
                              <li key={k} className="flex flex-wrap gap-2">
                                <span dir="ltr" className="font-mono">
                                  {f.text}
                                </span>
                                <span className="text-slate-500">{f.from}</span>
                                {f.estimated && <VerifyBadge>הערכה</VerifyBadge>}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="text-amber-800">
                            אין נוסחת זכוכית לסדרה זו (לא ב-Alumin-Packer ולא בקטלוג הציבורי של היצרן). מידות הזכוכית מוזנות ידנית בהזמנה, או מוסיפים תבנית עם נוסחת זכוכית ב״תבניות ייצור״.
                          </div>
                        )}
                      </div>
                      <div>
                        <span className="font-medium text-slate-700">פרופילים במחירון שמשתמשים בסדרה: </span>
                        {users.length ? users.map((p) => p.name).join(" · ") : <span className="text-slate-500">אין</span>}
                      </div>
                    </td>
                  </tr>
                ) : null,
              ];
            })}
          </tbody>
        </table>
      </div>
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => set((x) => ({ ...x, glassConfigs: [...x.glassConfigs, { series: "", outerMm: 4, gapMm: 6, innerMm: 4 }] }))}>
          <Plus className="w-4 h-4" aria-hidden />
          הרכב לסדרה נוספת
        </button>
      </div>
    </div>
  );
}

export function GlassPriceListEditor({ s, set }: { s: CostingSettings; set: SetFn }) {
  const gp = s.glassPrices;
  const setGp = (patch: Partial<CostingSettings["glassPrices"]>) => set((x) => ({ ...x, glassPrices: { ...x.glassPrices, ...patch } }));
  const thicknesses = [...new Set([...PANE_THICKNESSES, ...Object.keys(gp.panes)])];
  const extra = (k: "temperedPerM2" | "insulatedPerM2" | "warmEdgePerM2" | "argonPerM2", label: string) => (
    <label className="grid gap-1 text-sm">
      {label}
      <NumberField className="w-full min-w-0" value={gp[k]} allowEmpty={false} onCommit={(v) => setGp({ [k]: v ?? 0 })} />
    </label>
  );
  return (
    <div className="grid gap-3">
      <p className="text-xs text-slate-500">
        מחיר קנייה למ״ר לפני מע״מ לזכוכית שקופה לפי עובי. מחיר בידודית = זכוכית חוץ + זכוכית פנים + הרכבת בידודית. ציפוי/גוון (Low-E, אנטי סאן…) מוסיף את ההפרש בין מחיר סוג הזכוכית למחיר הזכוכית השקופה ב״סוגי זכוכית״.
        ברירת המחדל מכוילת כך שבידודית שקופה 4-6-4 = ₪140 (מחיר הזכוכית השקופה במחירון) — יש להחליף במחירון מפעל הזכוכית.
      </p>
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
        {thicknesses.map((t) => (
          <label key={t} className="grid gap-1 text-sm">
            <span dir="ltr" className="text-end">
              {t} מ״מ{t.includes("+") ? " רבודה" : ""}
            </span>
            <NumberField
              className="w-full min-w-0"
              value={gp.panes[t] ?? null}
              onCommit={(v) =>
                setGp({
                  panes: Object.fromEntries(Object.entries({ ...gp.panes, [t]: v ?? undefined }).filter(([, x]) => x != null)) as Record<string, number>,
                })
              }
            />
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {extra("insulatedPerM2", "הרכבת בידודית (ספייסר + איטום)")}
        {extra("temperedPerM2", "תוספת חיסום לזכוכית")}
        {extra("warmEdgePerM2", "תוספת ספייסר חם")}
        {extra("argonPerM2", "תוספת גז ארגון")}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={gp.verified} onChange={(e) => setGp({ verified: e.target.checked })} />
        המחירים עודכנו לפי מחירון מפעל הזכוכית
      </label>
    </div>
  );
}

type ProfileGlassRow = {
  profile: Profile;
  company: string;
  series: string;
  link: string;
  build: string;
  thickness: number | null;
  price: number | null;
  formula: "template" | "rule" | "estimate" | "none";
  issues: string[];
};

const FORMULA_LABELS: Record<ProfileGlassRow["formula"], string> = {
  template: "נוסחת תבנית",
  rule: "כלל סדרה",
  estimate: "הערכה — לאמת",
  none: "חסרה — מידות ידניות",
};

/** Every window/door price profile: company, series, production link and the glass it is ordered with. */
export function ProfileGlassLinks({ s, catalog, profiles, manufacturers }: { s: CostingSettings; catalog: EffectiveCatalog; profiles: Profile[]; manufacturers: Manufacturer[] }) {
  const rows = useMemo<ProfileGlassRow[]>(() => {
    const out: ProfileGlassRow[] = [];
    for (const p of profiles) {
      const sp = p.spec;
      if (!sp || !(isWindowProduct(sp.category) || sp.category === "railing")) continue;
      const issues: string[] = [];
      const series = sp.production.series ?? sp.series ?? (sp.category === "railing" ? "מעקה" : "");
      const cfg = findGlassConfig(s.glassConfigs, series) ?? findGlassConfig(s.glassConfigs, sp.series);
      const b = buildFromGlazing(sp.glazing, "clear") ?? (cfg ? defaultBuild(cfg, "clear") : null);
      if (!series) issues.push("לא נבחרה סדרה");
      else if (!cfg && !buildFromGlazing(sp.glazing, "clear")) issues.push(`אין הרכב זכוכית לסדרה ${series}`);
      if (b && series) {
        const g = glazingIssue(series, b);
        if (g) issues.push(g);
      }
      if (sp.category === "railing" && b && (b.inner || paneMm(b.outer) < 12)) issues.push("ת״י 1142: זכוכית מעקה רבודה, מינימום 6+6 עם מסגרת");
      const templates = sp.production.templateIds.map((id) => catalog.templateById.get(id)).filter(Boolean);
      const kind = specKind(sp);
      const rule = series ? glassFromDeduction(series, kind, 2) : null;
      const formula: ProfileGlassRow["formula"] =
        sp.category === "railing" ? "none" : templates.some((t) => t!.glass.length) ? "template" : rule ? (rule.rule.estimated ? "estimate" : "rule") : "none";
      const company = findManufacturer(manufacturers, p.manufacturerId)?.name ?? "";
      out.push({
        profile: p,
        company,
        series: [sp.series, sp.altSeries].filter(Boolean).join("/") || "—",
        link: sp.production.series ? `${sp.production.series}${templates.length ? ` · ${templates.length} תבניות` : ""}` : "ללא תבניות חיתוך",
        build: b ? buildCode(b) : "—",
        thickness: b ? buildThicknessMm(b) : null,
        price: b ? priceOfBuild(b, s.glassPrices, s.glassTypes, cfg).price : null,
        formula,
        issues,
      });
    }
    return out.sort((a, b) => a.company.localeCompare(b.company, "he") || a.series.localeCompare(b.series, "he", { numeric: true }));
  }, [s, catalog, profiles, manufacturers]);

  return (
    <div className="grid gap-2">
      <p className="text-xs text-slate-500">
        לכל פרופיל במחירון: החברה, הסדרה, הקישור לתבניות הייצור, והזכוכית שתוזמן — לפי מה שכתוב בפרופיל (למשל ״בטחון 4+4״) ואחרת לפי הרכב הסדרה. ״נוסחת זכוכית״ אומרת מאיפה יגיעו מידות הזכוכית בהזמנה.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1.5 px-1">פרופיל</th>
              <th className="text-start py-1.5 px-1">חברה</th>
              <th className="text-start py-1.5 px-1">סדרה</th>
              <th className="text-start py-1.5 px-1">קישור לייצור</th>
              <th className="text-start py-1.5 px-1">הרכב זכוכית</th>
              <th className="text-end py-1.5 px-1">מחיר זכוכית/מ״ר</th>
              <th className="text-start py-1.5 px-1">נוסחת זכוכית</th>
              <th className="text-start py-1.5 px-1">הערות</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.profile.id} className={`border-b border-slate-100 ${r.issues.length ? "bg-amber-50/50" : ""}`}>
                <td className="py-1 px-1">{r.profile.name}</td>
                <td className="py-1 px-1 text-xs">{r.company}</td>
                <td className="py-1 px-1 font-medium">{r.series}</td>
                <td className="py-1 px-1 text-xs">{r.link}</td>
                <td className="py-1 px-1 whitespace-nowrap" dir="ltr">
                  {r.build}
                  {r.thickness != null && <span className="text-slate-500"> · {r.thickness}</span>}
                </td>
                <td className="py-1 px-1 text-end tabular-nums">{r.price != null ? `₪${r.price}` : "—"}</td>
                <td className="py-1 px-1 text-xs">{r.formula === "estimate" || r.formula === "none" ? <VerifyBadge>{FORMULA_LABELS[r.formula]}</VerifyBadge> : FORMULA_LABELS[r.formula]}</td>
                <td className="py-1 px-1 text-xs text-amber-800">{r.issues.join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Glass kinds: name, purchase price per m² and the text the customer sees under "אפשרויות זכוכית". */
export function GlassTypesEditor({ s, set }: { s: CostingSettings; set: SetFn }) {
  const update = (id: string, patch: Partial<CostingSettings["glassTypes"][number]>) =>
    set((x) => ({ ...x, glassTypes: x.glassTypes.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  return (
    <div className="grid gap-2">
      {s.glassTypes.map((g) => (
        <div key={g.id} className="grid gap-2 sm:grid-cols-[auto_1fr_1fr_7rem_auto] items-start rounded-lg border border-slate-200 p-2">
          <label className="flex items-center gap-1 text-xs pt-1.5" title="ברירת מחדל לפריטים חדשים">
            <input type="radio" name="defaultGlass" checked={s.defaultGlassTypeId === g.id} onChange={() => set((x) => ({ ...x, defaultGlassTypeId: g.id }))} />
            ברירת מחדל
          </label>
          <TextField value={g.name} onCommit={(name) => update(g.id, { name })} ariaLabel="שם בעברית" />
          <TextField value={g.nameEn ?? ""} dir="ltr" onCommit={(nameEn) => update(g.id, { nameEn })} placeholder="English" ariaLabel="שם באנגלית" />
          <label className="flex items-center gap-1 text-sm">
            <NumberField className="w-20" value={g.pricePerM2} allowEmpty={false} onCommit={(v) => update(g.id, { pricePerM2: v ?? 0 })} ariaLabel="מחיר למ״ר" />
            ₪/מ״ר
          </label>
          <button
            type="button"
            className="btn btn-ghost px-2 text-rose-600 disabled:opacity-30"
            disabled={s.glassTypes.length <= 1}
            aria-label="מחיקה"
            onClick={() => set((x) => ({ ...x, glassTypes: x.glassTypes.filter((t) => t.id !== g.id), defaultGlassTypeId: x.defaultGlassTypeId === g.id ? x.glassTypes.find((t) => t.id !== g.id)!.id : x.defaultGlassTypeId }))}
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <textarea
            className="sm:col-span-5 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
            rows={2}
            defaultValue={g.description ?? ""}
            placeholder="תיאור ללקוח (מופיע ב-PDF בסעיף אפשרויות זכוכית)"
            onBlur={(e) => e.target.value !== (g.description ?? "") && update(g.id, { description: e.target.value })}
          />
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => set((x) => ({ ...x, glassTypes: [...x.glassTypes, { id: newId(), name: "זכוכית חדשה", pricePerM2: 0 }] }))}>
          <Plus className="w-4 h-4" aria-hidden />
          סוג זכוכית חדש
        </button>
      </div>
    </div>
  );
}
