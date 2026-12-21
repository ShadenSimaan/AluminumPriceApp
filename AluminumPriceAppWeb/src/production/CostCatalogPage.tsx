// מחירון ייצור — every purchase price and technical specification used by the costing engine,
// editable in one place. Catalog data imported from Alumin-Packer stays intact; edits are stored as
// an overlay so "reset to original" is always possible.
import type { OrderKind } from "./ProductionPage";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Copy, Hammer, Layers, Package, Plus, RotateCcw, Scissors, Settings2, Trash2, Zap } from "lucide-react";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog } from "./catalog";
import { computeFormula, normalizeFormula } from "./formula";
import { OPENING_KIND_LABELS } from "./compute";
import { templateKind } from "./matching";
import type { AccessoryDef, CostingSettings, HardwareBasis, HardwareRule, OpeningKind, ProductionState, ShutterUnit, TemplateDef } from "./types";
import { OPENING_KINDS } from "./types";
import { Collapsible as Block, NumberField, TextField, VerifyBadge } from "./ui";
import type { Manufacturer, Profile } from "../types";
import { CatalogScanPanel } from "./CatalogScanPanel";
import { DivisionRulesPanel } from "./DivisionRulesPanel";
import { endCode, endLabel, parseEnd, resolveTemplateCuts, STATUS_LABEL, type CutAxis, type CutInfo, type CutOverride } from "./cutShapes";
import { AxisTag, CutShapeSvg, CutStatusTag } from "./CutShapeSvg";
import { BASIS_LABELS } from "./accessoryLibrary";
import { accessoryPrice } from "./priceLists";
import type { SupplierPriceRow } from "../quote/supplierCost";

const SHUTTER_UNITS: Record<ShutterUnit, string> = {
  m2: "למ״ר",
  width_m: "למטר רוחב",
  height_m: "למטר גובה",
  unit: "ליחידה",
};

const newId = () => crypto.randomUUID();

export default function CostCatalogPage({
  production,
  onUpdate,
  onBack,
  profiles = [],
  manufacturers = [],
  onOpenOrderSettings,
}: {
  production: ProductionState;
  onUpdate: (fn: (p: ProductionState) => ProductionState) => void;
  onBack?: () => void;
  /** Opens the settings of an order page (glass, profiles, hardware), where those prices now live. */
  onOpenOrderSettings?: (kind: OrderKind) => void;
  profiles?: Profile[];
  manufacturers?: Manufacturer[];
  /** No longer shown here: the supplier's real prices are only on each job's internal costs tab. */
  supplierRows?: SupplierPriceRow[];
  onOpenQuote?: (quoteId: string) => void;
}) {
  const s = production.settings;
  const set = (fn: (s: CostingSettings) => CostingSettings) => onUpdate((p) => ({ ...p, settings: fn(p.settings) }));
  const catalog = useMemo(() => effectiveCatalog(s), [s]);
  const missingKg = catalog.series.filter((x) => s.kgPriceBySeries[x] == null && KLIL_CATALOG.templates.some((t) => t.series === x));

  return (
    <div className="grid gap-3 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">מחירון ייצור ונתונים טכניים</h2>
          <p className="text-sm text-slate-500">
            עלויות עבודה, תריסים, רשתות ותבניות. מחירי הזכוכית, הפרופילים, הפרזול והמנועים והגדרות החיתוך נמצאים בדפים שלהם. פנימי בלבד — לא מופיע בהצעות ללקוח. מקור הנתונים הטכניים: {KLIL_CATALOG.source}, יוצא ב-{KLIL_CATALOG.exportedAt}.
          </p>
        </div>
        {onBack && (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            חזרה לפרויקט
          </button>
        )}
      </div>

      {profiles.length > 0 && (
        <Block title="בדיקת התאמה — תבניות ייצור ↔ קטלוג" subtitle="משקלים, נוסחאות, חברה וסדרה, וקישור כל פרופיל במחירון לתבניות">
          <CatalogScanPanel s={s} catalog={catalog} profiles={profiles} manufacturers={manufacturers} />
        </Block>
      )}

      <MovedCard
        icon={Package}
        title="אלומיניום ופרופילים — מחיר לק״ג לפי סדרה ורשימת המק״טים"
        text="מחירי הקנייה לק״ג, משקל ואורך מוט לכל מק״ט, עם שרטוט הפרופיל — בדף הזמנת פרופילים ← הגדרות פרופילים."
        button="הגדרות פרופילים"
        badge={missingKg.length ? <VerifyBadge>{missingKg.length} סדרות ללא מחיר</VerifyBadge> : undefined}
        onClick={onOpenOrderSettings && (() => onOpenOrderSettings("profiles"))}
      />
      <MovedCard
        icon={Layers}
        title="זכוכית — סוגים, הרכבים לפי סדרה, מחירון ומפעלים"
        text="כל נתוני ומחירי הזכוכית — בדף הזמנת זכוכית ← הגדרות זכוכית."
        button="הגדרות זכוכית"
        onClick={onOpenOrderSettings && (() => onOpenOrderSettings("glass"))}
      />
      <MovedCard
        icon={Hammer}
        title="פרזול ואביזרים — כללים לפי סדרה ומחירון אביזרים"
        text="איזה פרזול נדרש לכל סדרה וסוג פתיחה, ומחיר כל מק״ט — בדף הזמנת פרזול ואביזרים ← הגדרות פרזול."
        button="הגדרות פרזול"
        badge={s.hardwareRules.some((r) => !r.verified) ? <VerifyBadge>כמויות לאימות</VerifyBadge> : undefined}
        onClick={onOpenOrderSettings && (() => onOpenOrderSettings("hardware"))}
      />

      <Block title="תריסים, רשתות, ייצור והתקנה" subtitle="מחירי רכישה ועלויות עבודה">
        <OtherPrices s={s} set={set} />
      </Block>

      <MovedCard
        icon={Scissors}
        title="חיתוך פרופילים — אורך מוט, מסור, קצוות ושאריות"
        text="הגדרות המיטוב ורשימות החיתוך לכל עבודה — בדף חיתוך פרופילים ← הגדרות חיתוך."
        button="הגדרות חיתוך"
        onClick={onOpenOrderSettings && (() => onOpenOrderSettings("cutting"))}
      />
      <MovedCard
        icon={Zap}
        title="מנועים לתריסים — מחירון לפי משקל ותוספת ללקוח"
        text="מחירון המנועים לפי כושר הרמה, משקל לכל מ״ר, התוספת למנוע והוספה אוטומטית — בדף הזמנת מנועים ← מחירון מנועים."
        button="מחירון מנועים"
        onClick={onOpenOrderSettings && (() => onOpenOrderSettings("motors"))}
      />

      <Block title="חלוקות בחלון — חציצים, קבועים וחציצי זיגוג" subtitle="איך נחתך ומזוגג חלון שחולק בשרטוט, לפי קטלוג קליל">
        <DivisionRulesPanel s={s} set={set} />
      </Block>

      <Block title="תבניות ייצור (נוסחאות חיתוך וזכוכית)" subtitle={`${catalog.templates.length} תבניות חלונות ודלתות`}>
        <Templates s={s} set={set} catalog={catalog} />
      </Block>

      <div className="flex justify-end">
        <button
          type="button"
          className="btn btn-ghost text-rose-700"
          onClick={() => {
            if (window.confirm("לאפס את כל מחירון הייצור לברירת המחדל? פרויקטים שמורים לא יימחקו.")) set(() => structuredClone(DEFAULT_COSTING_SETTINGS));
          }}
        >
          <RotateCcw className="w-4 h-4" aria-hidden />
          איפוס המחירון לברירת מחדל
        </button>
      </div>
    </div>
  );
}

/** A section that moved to an order page: what it holds and a button there. */
function MovedCard({ icon: Icon, title, text, button, badge, onClick }: { icon: typeof Layers; title: string; text: string; button: string; badge?: ReactNode; onClick?: () => void }) {
  return (
    <section className="card w-full min-w-0 px-4 py-3 flex flex-wrap items-center gap-3 border-sky-200 bg-sky-50/40">
      <Icon className="w-5 h-5 text-sky-700 shrink-0" aria-hidden />
      <div className="flex-1 min-w-[14rem]">
        <div className="font-semibold">
          {title} {badge}
        </div>
        <div className="text-sm text-slate-500">{text}</div>
      </div>
      {onClick && (
        <button type="button" className="btn btn-secondary" onClick={onClick}>
          <Settings2 className="w-4 h-4" aria-hidden />
          {button}
        </button>
      )}
    </section>
  );
}

type SetFn = (fn: (s: CostingSettings) => CostingSettings) => void;

export function KgPrices({ s, set, series }: { s: CostingSettings; set: SetFn; series: string[] }) {
  const [extra, setExtra] = useState("");
  const all = [...new Set([...series, ...Object.keys(s.kgPriceBySeries)])].sort((a, b) => a.localeCompare(b, "he", { numeric: true }));
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
        {all.map((k) => (
          <label key={k} className={`grid gap-1 text-sm rounded-lg border px-2 py-1.5 ${s.kgPriceBySeries[k] == null ? "border-amber-200 bg-amber-50" : "border-slate-200"}`}>
            <span className="font-medium">סדרה {k}</span>
            <NumberField
              className="w-full min-w-0"
              value={s.kgPriceBySeries[k] ?? null}
              placeholder="חסר"
              onCommit={(v) =>
                set((x) => {
                  const kg = { ...x.kgPriceBySeries };
                  if (v == null) delete kg[k];
                  else kg[k] = v;
                  return { ...x, kgPriceBySeries: kg };
                })
              }
            />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2 text-sm">
        <TextField value={extra} onCommit={setExtra} placeholder="סדרה נוספת (למשל 9400)" />
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            if (extra.trim()) set((x) => ({ ...x, kgPriceBySeries: { ...x.kgPriceBySeries, [extra.trim()]: 0 } }));
            setExtra("");
          }}
        >
          <Plus className="w-4 h-4" aria-hidden />
          הוספה
        </button>
      </div>
    </>
  );
}

function OtherPrices({ s, set }: { s: CostingSettings; set: SetFn }) {
  const labor = (k: keyof CostingSettings["labor"], label: string) => (
    <label className="grid gap-1 text-sm">
      {label}
      <NumberField className="w-full min-w-0" value={s.labor[k]} allowEmpty={false} onCommit={(v) => set((x) => ({ ...x, labor: { ...x.labor, [k]: v ?? 0 } }))} />
    </label>
  );
  return (
    <div className="grid gap-4">
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-200 p-3 grid gap-2">
          <div className="font-medium">תריסים</div>
          <div className="flex items-center gap-2 text-sm">
            <NumberField className="w-24" value={s.shutter.price} allowEmpty={false} onCommit={(v) => set((x) => ({ ...x, shutter: { ...x.shutter, price: v ?? 0 } }))} ariaLabel="מחיר תריס" />
            <span>₪</span>
            <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={s.shutter.unit} onChange={(e) => set((x) => ({ ...x, shutter: { ...x.shutter, unit: e.target.value as ShutterUnit } }))}>
              {(Object.keys(SHUTTER_UNITS) as ShutterUnit[]).map((u) => (
                <option key={u} value={u}>
                  {SHUTTER_UNITS[u]}
                </option>
              ))}
            </select>
            <span className="text-slate-500">לפני מע״מ</span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 p-3 grid gap-2">
          <div className="font-medium">רשתות יתושים (רשת ואביזרים, ללא פרופיל)</div>
          <div className="flex items-center gap-2 text-sm">
            <NumberField className="w-24" value={s.screen.price} allowEmpty={false} onCommit={(v) => set((x) => ({ ...x, screen: { ...x.screen, price: v ?? 0 } }))} ariaLabel="מחיר רשת" />
            <span>₪</span>
            <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={s.screen.unit} onChange={(e) => set((x) => ({ ...x, screen: { ...x.screen, unit: e.target.value === "unit" ? "unit" : "m2" } }))}>
              <option value="m2">למ״ר (שטח החלון)</option>
              <option value="unit">ליחידה</option>
            </select>
          </div>
          <div className="text-xs text-slate-500">פרופילי כנף הרשת עצמם נכללים בחישוב האלומיניום מהתבנית.</div>
        </div>
      </div>
      <div className="rounded-lg border border-slate-200 p-3 grid gap-2">
        <div className="font-medium">ייצור והתקנה</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {labor("manufacturingPerUnit", "ייצור — ₪ לפריט")}
          {labor("manufacturingPerM2", "ייצור — ₪ למ״ר")}
          {labor("installationPerUnit", "התקנה — ₪ לפריט")}
          {labor("installationPerM2", "התקנה — ₪ למ״ר")}
        </div>
      </div>
      <div className="rounded-lg border border-slate-200 p-3 grid gap-2">
        <div className="font-medium">הוצאות ברירת מחדל לכל פרויקט חדש</div>
        {s.defaultExtraCosts.map((c) => (
          <div key={c.id} className="flex items-center gap-2">
            <TextField className="flex-1" value={c.name} onCommit={(name) => set((x) => ({ ...x, defaultExtraCosts: x.defaultExtraCosts.map((e) => (e.id === c.id ? { ...e, name } : e)) }))} />
            <NumberField className="w-28" value={c.amount} allowEmpty={false} onCommit={(amount) => set((x) => ({ ...x, defaultExtraCosts: x.defaultExtraCosts.map((e) => (e.id === c.id ? { ...e, amount: amount ?? 0 } : e)) }))} />
            <span className="text-sm">₪</span>
            <button type="button" className="btn btn-ghost px-2 text-rose-600" aria-label="מחיקה" onClick={() => set((x) => ({ ...x, defaultExtraCosts: x.defaultExtraCosts.filter((e) => e.id !== c.id) }))}>
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        <div>
          <button type="button" className="btn btn-secondary" onClick={() => set((x) => ({ ...x, defaultExtraCosts: [...x.defaultExtraCosts, { id: newId(), name: "הוצאה", amount: 0 }] }))}>
            <Plus className="w-4 h-4" aria-hidden />
            הוספה
          </button>
        </div>
      </div>
    </div>
  );
}

export function HardwareRules({ s, set, accessories, series }: { s: CostingSettings; set: SetFn; accessories: AccessoryDef[]; series: string[] }) {
  const [filter, setFilter] = useState("");
  const update = (id: string, patch: Partial<HardwareRule>) => set((x) => ({ ...x, hardwareRules: x.hardwareRules.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const rules = s.hardwareRules.filter((r) => !filter || r.series === filter);
  return (
    <div className="grid gap-2">
      <div className="text-sm text-slate-600">
        כל כלל מוסיף מק״ט לכל פריט שמתאים לסדרה ולסוג הפתיחה. הכמויות ההתחלתיות הן ספירה סטנדרטית (4 פינות לכנף, 2 גלגלים לכנף הזזה…) ומסומנות &quot;לאימות&quot; עד שתאשרו אותן מול קטלוג הספק.
      </div>
      <div className="flex items-center gap-2 text-sm">
        <span>סינון לפי סדרה</span>
        <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">הכל</option>
          <option value="*">כללי (כל הסדרות)</option>
          {series.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[980px]">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1 px-1">סדרה</th>
              <th className="text-start py-1 px-1">סוג פתיחה</th>
              <th className="text-start py-1 px-1">אביזר (מק״ט)</th>
              <th className="text-start py-1 px-1">כמות</th>
              <th className="text-start py-1 px-1">בסיס</th>
              <th className="text-start py-1 px-1">מחיר יח׳</th>
              <th className="text-start py-1 px-1">מאומת</th>
              <th className="text-start py-1 px-1">הערה</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => {
              const options = accessories.filter((a) => r.series === "*" || a.series === r.series);
              return (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-1 px-1">
                    <select className="rounded-md border border-slate-300 bg-white px-1 py-1" value={r.series} onChange={(e) => update(r.id, { series: e.target.value })}>
                      <option value="*">כל הסדרות</option>
                      {series.map((x) => (
                        <option key={x} value={x}>
                          {x}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1 px-1">
                    <select className="rounded-md border border-slate-300 bg-white px-1 py-1" value={r.opening} onChange={(e) => update(r.id, { opening: e.target.value as OpeningKind | "any" })}>
                      <option value="any">כל סוג</option>
                      {OPENING_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {OPENING_KIND_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1 px-1">
                    <select
                      className="rounded-md border border-slate-300 bg-white px-1 py-1 max-w-[18rem]"
                      value={r.accessoryId ?? ""}
                      onChange={(e) => {
                        const a = accessories.find((x) => x.id === e.target.value);
                        if (a) update(r.id, { accessoryId: a.id, makat: a.makat, name: a.name, supplier: a.supplier });
                      }}
                    >
                      {!r.accessoryId && <option value="">{r.makat} {r.name}</option>}
                      {options.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.makat} · {a.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1 px-1">
                    <NumberField className="w-16" value={r.qty} allowEmpty={false} onCommit={(v) => update(r.id, { qty: v ?? 0 })} />
                  </td>
                  <td className="py-1 px-1">
                    <select className="rounded-md border border-slate-300 bg-white px-1 py-1" value={r.basis} onChange={(e) => update(r.id, { basis: e.target.value as HardwareBasis })}>
                      {(Object.keys(BASIS_LABELS) as HardwareBasis[]).map((b) => (
                        <option key={b} value={b}>
                          {BASIS_LABELS[b]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1 px-1">
                    {r.accessoryId ? (
                      <NumberField
                        className="w-20"
                        value={accessoryPrice(s, r.accessoryId) ?? null}
                        placeholder="חסר"
                        onCommit={(v) =>
                          set((x) => {
                            const prices = { ...x.accessoryPrices };
                            if (v == null) delete prices[r.accessoryId!];
                            else prices[r.accessoryId!] = v;
                            return { ...x, accessoryPrices: prices };
                          })
                        }
                      />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-1 px-1 text-center">
                    <input type="checkbox" checked={r.verified} onChange={(e) => update(r.id, { verified: e.target.checked })} aria-label="מאומת" />
                  </td>
                  <td className="py-1 px-1">
                    <TextField className="w-full min-w-[10rem]" value={r.note ?? ""} onCommit={(note) => update(r.id, { note })} />
                  </td>
                  <td className="py-1 px-1">
                    <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="מחיקה" onClick={() => set((x) => ({ ...x, hardwareRules: x.hardwareRules.filter((h) => h.id !== r.id) }))}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            const ser = filter && filter !== "*" ? filter : series[0] ?? "*";
            const a = accessories.find((x) => x.series === ser) ?? accessories[0];
            set((x) => ({
              ...x,
              hardwareRules: [
                ...x.hardwareRules,
                { id: newId(), series: ser, opening: "any", accessoryId: a?.id, makat: a?.makat ?? "", name: a?.name ?? "", supplier: a?.supplier ?? "", basis: "item", qty: 1, verified: false },
              ],
            }));
          }}
        >
          <Plus className="w-4 h-4" aria-hidden />
          כלל פרזול חדש
        </button>
      </div>
    </div>
  );
}

function Templates({ s, set, catalog }: { s: CostingSettings; set: SetFn; catalog: ReturnType<typeof effectiveCatalog> }) {
  const [series, setSeries] = useState(catalog.series.find((x) => catalog.templates.some((t) => t.series === x)) ?? "");
  const [editing, setEditing] = useState<string | null>(null);
  const list = catalog.templates.filter((t) => t.series === series);
  const original = (id: string) => KLIL_CATALOG.templates.find((t) => t.id === id);
  const save = (t: TemplateDef) =>
    set((x) => ({ ...x, customTemplates: [...x.customTemplates.filter((c) => c.id !== t.id), { ...t, custom: true }] }));
  const remove = (id: string) => set((x) => ({ ...x, customTemplates: x.customTemplates.filter((c) => c.id !== id) }));
  const profiles = [...catalog.profiles.values()].filter((p) => p.series === series);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>סדרה</span>
        <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={series} onChange={(e) => { setSeries(e.target.value); setEditing(null); }}>
          {catalog.series.map((x) => (
            <option key={x} value={x}>
              {x} ({catalog.templates.filter((t) => t.series === x).length})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            const t: TemplateDef = { id: `ct-${newId()}`, series, name: "תבנית חדשה", notes: "", parts: [], glass: [], custom: true };
            save(t);
            setEditing(t.id);
          }}
        >
          <Plus className="w-4 h-4" aria-hidden />
          תבנית חדשה
        </button>
      </div>
      <div className="text-xs text-slate-500">
        משתנים בנוסחאות: L = רוחב, H = גובה (מ״מ); L1…L9 / H1…H9 = מידות משנה (למשל גובה קבוע עליון), נלקחות מהשרטוט או מוזנות לכל פריט.
      </div>
      <div className="grid gap-2">
        {list.map((t) => {
          const isOrig = !!original(t.id);
          const edited = s.customTemplates.some((c) => c.id === t.id);
          return (
            <div key={t.id} className="rounded-lg border border-slate-200">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <button type="button" className="flex-1 min-w-[12rem] text-start" onClick={() => setEditing(editing === t.id ? null : t.id)}>
                  <span className="font-medium">{t.name}</span>{" "}
                  <span className="text-xs text-slate-500">
                    · {OPENING_KIND_LABELS[templateKind(t)]} · {t.parts.length} פרופילים · {t.glass.length ? `${t.glass.length} זכוכיות` : "ללא נוסחת זכוכית"}
                  </span>
                  {edited && <span className="text-xs text-sky-700 ms-1">{isOrig ? "נערכה" : "מותאמת"}</span>}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost px-2"
                  title="שכפול"
                  onClick={() => {
                    const copy: TemplateDef = { ...structuredClone(t), id: `ct-${newId()}`, name: `${t.name} (עותק)`, custom: true };
                    save(copy);
                    setEditing(copy.id);
                  }}
                >
                  <Copy className="w-4 h-4" />
                </button>
                {edited && (
                  <button type="button" className="btn btn-ghost px-2 text-rose-600" title={isOrig ? "החזרה למקור" : "מחיקה"} onClick={() => remove(t.id)}>
                    {isOrig ? <RotateCcw className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                )}
              </div>
              {editing === t.id && <TemplateEditor template={t} profiles={profiles.length ? profiles : [...catalog.profiles.values()]} catalogProfiles={catalog.profiles} onSave={save} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FormulaCheck({ eq }: { eq: string }) {
  const r = computeFormula(eq, { L: 1500, H: 1500, L1: 750, L2: 750, L3: 500, H1: 750, H2: 750, H3: 500, H4: 500, H5: 500, H6: 500, H7: 500 });
  const n = normalizeFormula(eq);
  if (!eq.trim()) return <span className="text-xs text-rose-700">חסר</span>;
  if (r.value == null) return <span className="text-xs text-rose-700" title={r.error}>✖</span>;
  if (n.fixes.length) return <span className="text-xs text-amber-700" title={n.fixes.join("\n")}>⚠</span>;
  return <span className="text-xs text-emerald-700" title={`ב-1500×1500: ${r.value}`}>✓</span>;
}

type ProfileRef = { id: string; makat: string; name: string; series: string };

const withCut = (part: TemplateDef["parts"][number], cut: CutOverride | undefined, angle: string | undefined): TemplateDef["parts"][number] => {
  const { cut: _c, angle: _a, ...rest } = part;
  void _c;
  void _a;
  return { ...rest, ...(angle ? { angle } : {}), ...(cut && Object.keys(cut).length ? { cut } : {}) };
};

const END_OPTIONS = ["90", "45b", "45t", "30b", "30t", "60b", "60t"];

/**
 * Manual cutting shape of a template part. The catalog shape stays the default; setting either end makes the shape
 * manual (the other end is filled from the catalog shape, or 90°). "איפוס לקטלוג" removes every manual value.
 */
function PartCutEditor({ cut, override, angle, onChange }: { cut: CutInfo | undefined; override: CutOverride | undefined; angle?: string; onChange: (cut: CutOverride | undefined, angle: string | undefined) => void }) {
  const ov = override ?? {};
  const manual = Boolean(parseEnd(ov.left) && parseEnd(ov.right));
  const current = (side: "left" | "right") => ov[side] ?? (cut?.shape ? endCode(cut.shape[side]) : "");
  const setEnd = (side: "left" | "right", value: string) => {
    if (!value) {
      const { left: _l, right: _r, ...rest } = ov;
      void _l;
      void _r;
      onChange(rest, angle);
      return;
    }
    const other = side === "left" ? "right" : "left";
    onChange({ ...ov, [side]: value, [other]: current(other) || "90" }, angle);
  };
  const set = (k: "axis" | "position" | "note", v: string) => {
    const next: CutOverride = { ...ov };
    if (v) (next as Record<string, string>)[k] = v;
    else delete next[k];
    onChange(next, angle);
  };
  const endSelect = (side: "left" | "right") => (
    <label className="grid gap-0.5 text-xs">
      {side === "right" ? "קצה ימין (בציור)" : "קצה שמאל (בציור)"}
      <select className="rounded-md border border-slate-300 bg-white px-1 py-1 text-sm" value={manual ? (ov[side] ?? "") : ""} onChange={(e) => setEnd(side, e.target.value)}>
        <option value="">{cut?.shape && cut.status !== "manual" ? `לפי קטלוג (${endLabel(cut.shape[side], side)})` : "—"}</option>
        {END_OPTIONS.map((o) => (
          <option key={o} value={o}>
            {endLabel(parseEnd(o)!, side)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="grid gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <CutShapeSvg cut={cut} className="w-36 h-10" />
        <CutStatusTag cut={cut} />
        {cut && <span className="text-xs text-slate-600">{cut.component} · {cut.side}</span>}
        {cut?.catalogEq && <VerifyBadge>נוסחה בקטלוג: {cut.catalogEq}</VerifyBadge>}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {endSelect("right")}
        {endSelect("left")}
        <label className="grid gap-0.5 text-xs">
          כיוון
          <select className="rounded-md border border-slate-300 bg-white px-1 py-1 text-sm" value={ov.axis ?? ""} onChange={(e) => set("axis", e.target.value as CutAxis)}>
            <option value="">לפי הנוסחה{cut?.axis ? ` (${cut.axis})` : ""}</option>
            <option value="L">L — רוחב (אופקי)</option>
            <option value="H">H — גובה (אנכי)</option>
          </select>
        </label>
        <label className="grid gap-0.5 text-xs">
          מיקום
          <TextField className="w-44" value={ov.position ?? ""} placeholder={cut?.side ?? ""} onCommit={(v) => set("position", v.trim())} />
        </label>
        <label className="grid gap-0.5 text-xs">
          הערה לחיתוך
          <TextField className="w-56" value={ov.note ?? ""} onCommit={(v) => set("note", v.trim())} />
        </label>
        <label className="grid gap-0.5 text-xs">
          הערת זווית (חופשי)
          <TextField className="w-20" value={angle ?? ""} placeholder="90°/45°" onCommit={(v) => onChange(ov, v.trim() || undefined)} />
        </label>
        {override && Object.keys(override).length > 0 && (
          <button type="button" className="btn btn-ghost text-xs" onClick={() => onChange(undefined, angle)}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />
            איפוס לקטלוג
          </button>
        )}
      </div>
      {cut && cut.notes.length > 0 && (
        <ul className="text-xs text-slate-600 list-disc ps-5">
          {cut.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <div className="text-[11px] text-slate-500">
        L = רוחב (אופקי) · H = גובה (אנכי). הקצוות כפי שבציור הקטלוג: ״/״ ו-״\״ מראים את כיוון הלכסון. ערך ידני גובר על הקטלוג ומסומן ״ידני״ ברשימת החיתוך.
      </div>
    </div>
  );
}

function TemplateEditor({
  template,
  profiles,
  catalogProfiles,
  onSave,
}: {
  template: TemplateDef;
  profiles: { id: string; makat: string; name: string }[];
  catalogProfiles: Map<string, ProfileRef>;
  onSave: (t: TemplateDef) => void;
}) {
  const t = template;
  const patch = (p: Partial<TemplateDef>) => onSave({ ...t, ...p });
  const cuts = useMemo(() => resolveTemplateCuts(t, (id) => catalogProfiles.get(id)), [t, catalogProfiles]);
  const [cutOpen, setCutOpen] = useState<number | null>(null);
  return (
    <div className="border-t border-slate-100 p-3 grid gap-3 text-sm">
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="grid gap-1">
          שם התבנית
          <TextField value={t.name} onCommit={(name) => patch({ name })} />
        </label>
        <label className="grid gap-1">
          הערות
          <TextField value={t.notes} onCommit={(notes) => patch({ notes })} />
        </label>
      </div>
      <div className="font-medium">פרופילים לחיתוך</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px]">
          <thead>
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1 px-1">פרופיל</th>
              <th className="text-start py-1 px-1">תיאור החלק</th>
              <th className="text-start py-1 px-1">נוסחת אורך</th>
              <th />
              <th className="text-start py-1 px-1">כמות</th>
              <th className="text-start py-1 px-1">צורת חיתוך</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {t.parts.map((part, i) => (
              <Fragment key={i}>
              <tr className="border-b border-slate-100">
                <td className="py-1 px-1">
                  <select className="rounded-md border border-slate-300 bg-white px-1 py-1 max-w-[16rem]" value={part.profileId} onChange={(e) => patch({ parts: t.parts.map((x, k) => (k === i ? { ...x, profileId: e.target.value } : x)) })}>
                    {!profiles.some((p) => p.id === part.profileId) && <option value={part.profileId}>{part.profileId}</option>}
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.makat} · {p.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-1 px-1">
                  <TextField className="w-full" value={part.label} onCommit={(label) => patch({ parts: t.parts.map((x, k) => (k === i ? { ...x, label } : x)) })} />
                </td>
                <td className="py-1 px-1">
                  <TextField className="w-32" dir="ltr" value={part.eq} onCommit={(eq) => patch({ parts: t.parts.map((x, k) => (k === i ? { ...x, eq } : x)) })} />
                </td>
                <td className="py-1 px-1">
                  <FormulaCheck eq={part.eq} />
                </td>
                <td className="py-1 px-1">
                  <NumberField className="w-14" value={part.qty} allowEmpty={false} onCommit={(qty) => patch({ parts: t.parts.map((x, k) => (k === i ? { ...x, qty: qty ?? 0 } : x)) })} />
                </td>
                <td className="py-1 px-1">
                  <button
                    type="button"
                    className="flex items-center gap-1.5 rounded-md border border-slate-200 px-1 hover:bg-sky-50 text-start"
                    onClick={() => setCutOpen(cutOpen === i ? null : i)}
                    aria-expanded={cutOpen === i}
                    title="עריכת צורת החיתוך"
                  >
                    <AxisTag axis={cuts[i]?.axis} />
                    <CutShapeSvg cut={cuts[i] ?? undefined} className="w-20 h-6" />
                    <span className={`text-[11px] ${cuts[i]?.status === "unverified" ? "text-amber-700" : cuts[i]?.status === "manual" ? "text-violet-700" : "text-emerald-700"}`}>
                      {cuts[i] ? STATUS_LABEL[cuts[i]!.status] : "—"}
                    </span>
                  </button>
                </td>
                <td className="py-1 px-1">
                  <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="מחיקה" onClick={() => patch({ parts: t.parts.filter((_, k) => k !== i) })}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
              {cutOpen === i && (
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <td colSpan={7} className="px-2 py-2">
                    <PartCutEditor
                      cut={cuts[i] ?? undefined}
                      override={part.cut}
                      angle={part.angle}
                      onChange={(cut, angle) => patch({ parts: t.parts.map((x, k) => (k === i ? withCut(x, cut, angle) : x)) })}
                    />
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => patch({ parts: [...t.parts, { profileId: profiles[0]?.id ?? "", label: "", eq: "L", qty: 1 }] })}>
          <Plus className="w-4 h-4" aria-hidden />
          הוספת פרופיל
        </button>
      </div>
      <div className="font-medium">זכוכיות (מידות חיתוך בפועל)</div>
      {t.glass.map((g, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <TextField className="w-28" value={g.label} placeholder="תיאור" onCommit={(label) => patch({ glass: t.glass.map((x, k) => (k === i ? { ...x, label } : x)) })} />
          <span>רוחב</span>
          <TextField className="w-28" dir="ltr" value={g.eqW} onCommit={(eqW) => patch({ glass: t.glass.map((x, k) => (k === i ? { ...x, eqW } : x)) })} />
          <FormulaCheck eq={g.eqW} />
          <span>גובה</span>
          <TextField className="w-28" dir="ltr" value={g.eqH} onCommit={(eqH) => patch({ glass: t.glass.map((x, k) => (k === i ? { ...x, eqH } : x)) })} />
          <FormulaCheck eq={g.eqH} />
          <span>כמות</span>
          <NumberField className="w-14" value={g.qty} allowEmpty={false} onCommit={(qty) => patch({ glass: t.glass.map((x, k) => (k === i ? { ...x, qty: qty ?? 1 } : x)) })} />
          <TextField className="w-28" value={g.note} placeholder="הערה" onCommit={(note) => patch({ glass: t.glass.map((x, k) => (k === i ? { ...x, note } : x)) })} />
          <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="מחיקה" onClick={() => patch({ glass: t.glass.filter((_, k) => k !== i) })}>
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => patch({ glass: [...t.glass, { label: "זכוכית", eqW: "L-100", eqH: "H-100", qty: 1, note: "" }] })}>
          <Plus className="w-4 h-4" aria-hidden />
          הוספת זכוכית
        </button>
      </div>
      <div className="text-xs text-slate-500">שינויים נשמרים מיד כ&quot;תבנית נערכה&quot;; אפשר תמיד להחזיר את הנתונים המקוריים מ-Alumin-Packer.</div>
    </div>
  );
}

/** Bar length, saw kerf, end trims and the shortest reusable offcut (חיתוך פרופילים ← הגדרות חיתוך). */
export function CuttingSettingsFields({ s, set }: { s: CostingSettings; set: SetFn }) {
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        {(
          [
            ["stockLengthMm", "אורך מוט (מ״מ)"],
            ["kerfMm", "עובי מסור (מ״מ)"],
            ["trimMm", "חיתוך קצה מכל צד (מ״מ)"],
            ["minReusableMm", "שארית לשימוש חוזר מ- (מ״מ)"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="grid gap-1">
            {label}
            <NumberField className="w-full min-w-0" value={s.cutting[k]} allowEmpty={false} onCommit={(v) => set((x) => ({ ...x, cutting: { ...x.cutting, [k]: v ?? x.cutting[k] } }))} />
          </label>
        ))}
      </div>
      <div className="text-xs text-slate-500">פרופיל שנמכר באורך אחר (למשל 6.5 מ׳) — מגדירים אורך מוט לפרופיל בהגדרות הזמנת פרופילים.</div>
    </>
  );
}
