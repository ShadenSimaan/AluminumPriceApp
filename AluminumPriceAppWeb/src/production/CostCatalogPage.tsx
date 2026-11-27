// מחירון ייצור — every purchase price and technical specification used by the costing engine,
// editable in one place. Catalog data imported from Alumin-Packer stays intact; edits are stored as
// an overlay so "reset to original" is always possible.
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Copy, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog } from "./catalog";
import { computeFormula, normalizeFormula } from "./formula";
import { OPENING_KIND_LABELS } from "./compute";
import { templateKind } from "./matching";
import type { AccessoryDef, CostingSettings, HardwareBasis, HardwareRule, OpeningKind, ProductionState, ShutterUnit, TemplateDef } from "./types";
import { OPENING_KINDS } from "./types";
import { NumberField, TextField, VerifyBadge } from "./ui";

const BASIS_LABELS: Record<HardwareBasis, string> = {
  item: "לפריט",
  sash: "לכנף",
  sash_perimeter_m: "מ״א להיקף כנף",
  frame_perimeter_m: "מ״א להיקף משקוף",
};
const SHUTTER_UNITS: Record<ShutterUnit, string> = {
  m2: "למ״ר",
  width_m: "למטר רוחב",
  height_m: "למטר גובה",
  unit: "ליחידה",
};

const newId = () => crypto.randomUUID();

function Block({ title, subtitle, children, defaultOpen = false, badge }: { title: string; subtitle?: string; children: ReactNode; defaultOpen?: boolean; badge?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="card w-full min-w-0">
      <button type="button" className="w-full flex items-center gap-2 px-4 py-3 text-start" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">
            {title} {badge}
          </div>
          {subtitle && <div className="text-sm text-slate-500">{subtitle}</div>}
        </div>
        <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && <div className="px-4 pb-4 grid gap-3">{children}</div>}
    </section>
  );
}

export default function CostCatalogPage({
  production,
  onUpdate,
  onBack,
}: {
  production: ProductionState;
  onUpdate: (fn: (p: ProductionState) => ProductionState) => void;
  onBack?: () => void;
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
            מחירי קנייה (לפני מע״מ), סוגי זכוכית, פרזול ותבניות חיתוך. פנימי בלבד — לא מופיע בהצעות ללקוח. מקור הנתונים הטכניים: {KLIL_CATALOG.source}, יוצא ב-{KLIL_CATALOG.exportedAt}.
          </p>
        </div>
        {onBack && (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            חזרה לפרויקט
          </button>
        )}
      </div>

      <Block title="אלומיניום — מחיר קליל לק״ג לפי סדרה" subtitle="מחיר רכישה לק״ג לפני מע״מ" defaultOpen badge={missingKg.length ? <VerifyBadge>{missingKg.length} סדרות ללא מחיר</VerifyBadge> : undefined}>
        <KgPrices s={s} set={set} series={catalog.series} />
      </Block>

      <Block title="סוגי זכוכית" subtitle="מחיר רכישה למ״ר, והתיאור שמופיע ללקוח בסעיף &quot;אפשרויות זכוכית&quot;" defaultOpen>
        <GlassTypes s={s} set={set} />
      </Block>

      <Block title="הרכב זכוכית (מרווח אוויר) לפי סדרה" subtitle="זכוכית חוץ – מרווח – זכוכית פנים, במ״מ">
        <GlassConfigs s={s} set={set} />
      </Block>

      <Block title="תריסים, רשתות, ייצור והתקנה" subtitle="מחירי רכישה ועלויות עבודה">
        <OtherPrices s={s} set={set} />
      </Block>

      <Block title="הגדרות חיתוך" subtitle="אורך מוט, עובי מסור וחיתוך קצוות למיטוב">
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
        <div className="text-xs text-slate-500">פרופיל שנמכר באורך אחר (למשל 6.5 מ׳) — מגדירים אורך מוט לפרופיל ברשימת הפרופילים.</div>
      </Block>

      <Block title="כללי פרזול ואביזרים" subtitle="איזה פרזול נדרש לכל סדרה וסוג פתיחה, ובאיזו כמות" badge={s.hardwareRules.some((r) => !r.verified) ? <VerifyBadge>כמויות לאימות</VerifyBadge> : undefined}>
        <HardwareRules s={s} set={set} accessories={catalog.accessories} series={catalog.series} />
      </Block>

      <Block title="מחירון אביזרים" subtitle={`${catalog.accessories.length} מק״טים — מחיר רכישה ליחידה`}>
        <AccessoryPrices s={s} set={set} accessories={catalog.accessories} series={catalog.series} />
      </Block>

      <Block title="פרופילים (מק״טים)" subtitle={`${catalog.profiles.size} פרופילים עם משקל למטר מקטלוג קליל`}>
        <Profiles s={s} set={set} catalog={catalog} />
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

type SetFn = (fn: (s: CostingSettings) => CostingSettings) => void;

function KgPrices({ s, set, series }: { s: CostingSettings; set: SetFn; series: string[] }) {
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

function GlassTypes({ s, set }: { s: CostingSettings; set: SetFn }) {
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

function GlassConfigs({ s, set }: { s: CostingSettings; set: SetFn }) {
  const update = (i: number, patch: Partial<CostingSettings["glassConfigs"][number]>) =>
    set((x) => ({ ...x, glassConfigs: x.glassConfigs.map((g, k) => (k === i ? { ...g, ...patch } : g)) }));
  return (
    <div className="grid gap-1.5">
      <div className="grid grid-cols-[6rem_5rem_5rem_5rem_1fr_auto] gap-2 text-xs text-slate-500">
        <span>סדרה</span>
        <span>חוץ (מ״מ)</span>
        <span>מרווח (מ״מ)</span>
        <span>פנים (מ״מ)</span>
        <span>הערה</span>
        <span />
      </div>
      {s.glassConfigs.map((g, i) => (
        <div key={i} className="grid grid-cols-[6rem_5rem_5rem_5rem_1fr_auto] gap-2 items-center">
          <TextField className="w-full min-w-0" value={g.series} onCommit={(series) => update(i, { series })} ariaLabel="סדרה" />
          <NumberField className="w-full min-w-0" value={g.outerMm} allowEmpty={false} onCommit={(v) => update(i, { outerMm: v ?? 0 })} ariaLabel="זכוכית חוץ" />
          <NumberField className="w-full min-w-0" value={g.gapMm} allowEmpty={false} onCommit={(v) => update(i, { gapMm: v ?? 0 })} ariaLabel="מרווח אוויר" />
          <NumberField className="w-full min-w-0" value={g.innerMm} allowEmpty={false} onCommit={(v) => update(i, { innerMm: v ?? 0 })} ariaLabel="זכוכית פנים" />
          <TextField className="w-full min-w-0" value={g.note ?? ""} onCommit={(note) => update(i, { note })} ariaLabel="הערה" />
          <button type="button" className="btn btn-ghost px-2 text-rose-600" aria-label="מחיקה" onClick={() => set((x) => ({ ...x, glassConfigs: x.glassConfigs.filter((_, k) => k !== i) }))}>
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => set((x) => ({ ...x, glassConfigs: [...x.glassConfigs, { series: "", outerMm: 4, gapMm: 6, innerMm: 4 }] }))}>
          <Plus className="w-4 h-4" aria-hidden />
          הרכב לסדרה נוספת
        </button>
      </div>
    </div>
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

function HardwareRules({ s, set, accessories, series }: { s: CostingSettings; set: SetFn; accessories: AccessoryDef[]; series: string[] }) {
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
                        value={s.accessoryPrices[r.accessoryId] ?? null}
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

function AccessoryPrices({ s, set, accessories, series }: { s: CostingSettings; set: SetFn; accessories: AccessoryDef[]; series: string[] }) {
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<AccessoryDef>({ id: "", series: series[0] ?? "", makat: "", name: "", supplier: "גרציאני" });
  const shown = accessories.filter((a) => !q || `${a.makat} ${a.name} ${a.series} ${a.supplier}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="grid gap-2">
      <SearchBox value={q} onChange={setQ} placeholder="חיפוש מק״ט / שם / סדרה / ספק" />
      <div className="max-h-[420px] overflow-y-auto border rounded-lg">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1 px-2">מק״ט</th>
              <th className="text-start py-1 px-2">תיאור</th>
              <th className="text-start py-1 px-2">סדרה</th>
              <th className="text-start py-1 px-2">ספק</th>
              <th className="text-start py-1 px-2">מחיר יח׳ (₪)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 300).map((a) => {
              const custom = s.customAccessories.some((c) => c.id === a.id);
              return (
                <tr key={a.id} className="border-b border-slate-100">
                  <td className="py-1 px-2 tabular-nums">{a.makat}</td>
                  <td className="py-1 px-2">{a.name}</td>
                  <td className="py-1 px-2">{a.series}</td>
                  <td className="py-1 px-2">{a.supplier}</td>
                  <td className="py-1 px-2">
                    <NumberField
                      className="w-24"
                      value={s.accessoryPrices[a.id] ?? null}
                      placeholder="חסר"
                      onCommit={(v) =>
                        set((x) => {
                          const prices = { ...x.accessoryPrices };
                          if (v == null) delete prices[a.id];
                          else prices[a.id] = v;
                          return { ...x, accessoryPrices: prices };
                        })
                      }
                    />
                  </td>
                  <td className="py-1 px-2">
                    {custom && (
                      <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="מחיקה" onClick={() => set((x) => ({ ...x, customAccessories: x.customAccessories.filter((c) => c.id !== a.id) }))}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="rounded-lg border border-slate-200 p-2 grid gap-2 sm:grid-cols-[6rem_7rem_1fr_8rem_auto] items-end text-sm">
        <label className="grid gap-1">
          סדרה
          <select className="rounded-md border border-slate-300 bg-white px-1 py-1" value={draft.series} onChange={(e) => setDraft((d) => ({ ...d, series: e.target.value }))}>
            {series.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          מק״ט
          <TextField dir="ltr" value={draft.makat} onCommit={(makat) => setDraft((d) => ({ ...d, makat }))} />
        </label>
        <label className="grid gap-1">
          תיאור
          <TextField value={draft.name} onCommit={(name) => setDraft((d) => ({ ...d, name }))} />
        </label>
        <label className="grid gap-1">
          ספק
          <TextField value={draft.supplier} onCommit={(supplier) => setDraft((d) => ({ ...d, supplier }))} />
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!draft.makat.trim() || !draft.name.trim()}
          onClick={() => {
            set((x) => ({ ...x, customAccessories: [...x.customAccessories, { ...draft, id: newId(), makat: draft.makat.trim(), name: draft.name.trim() }] }));
            setDraft((d) => ({ ...d, makat: "", name: "" }));
          }}
        >
          <Plus className="w-4 h-4" aria-hidden />
          הוספת אביזר
        </button>
      </div>
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative">
      <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-1.5 text-sm" />
    </label>
  );
}

function Profiles({ s, set, catalog }: { s: CostingSettings; set: SetFn; catalog: ReturnType<typeof effectiveCatalog> }) {
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState({ series: catalog.series[0] ?? "", makat: "", name: "", weightGm: 0 });
  const all = [...catalog.profiles.values()];
  const shown = all.filter((p) => !q || `${p.makat} ${p.name} ${p.series}`.toLowerCase().includes(q.toLowerCase()));
  const setOverride = (id: string, patch: { weightGm?: number | null; stockLengthMm?: number | null }) =>
    set((x) => {
      if (x.customProfiles.some((p) => p.id === id)) {
        return {
          ...x,
          customProfiles: x.customProfiles.map((p) =>
            p.id === id
              ? { ...p, ...(patch.weightGm !== undefined ? { weightGm: patch.weightGm ?? 0 } : {}), ...(patch.stockLengthMm !== undefined ? { stockLengthMm: patch.stockLengthMm ?? undefined } : {}) }
              : p
          ),
        };
      }
      const o = { ...x.profileOverrides[id] };
      if (patch.weightGm !== undefined) {
        if (patch.weightGm == null) delete o.weightGm;
        else o.weightGm = patch.weightGm;
      }
      if (patch.stockLengthMm !== undefined) {
        if (patch.stockLengthMm == null) delete o.stockLengthMm;
        else o.stockLengthMm = patch.stockLengthMm;
      }
      return { ...x, profileOverrides: { ...x.profileOverrides, [id]: o } };
    });
  return (
    <div className="grid gap-2">
      <SearchBox value={q} onChange={setQ} placeholder="חיפוש מק״ט / שם / סדרה" />
      <div className="max-h-[420px] overflow-y-auto border rounded-lg">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="text-xs text-slate-500 border-b">
              <th className="text-start py-1 px-2">מק״ט</th>
              <th className="text-start py-1 px-2">תיאור</th>
              <th className="text-start py-1 px-2">סדרה</th>
              <th className="text-start py-1 px-2">משקל (גרם/מטר)</th>
              <th className="text-start py-1 px-2">אורך מוט (מ״מ)</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 300).map((p) => (
              <tr key={p.id} className={`border-b border-slate-100 ${!p.weightGm ? "bg-amber-50" : ""}`}>
                <td className="py-1 px-2 tabular-nums">{p.makat}</td>
                <td className="py-1 px-2">{p.name}</td>
                <td className="py-1 px-2">{p.series}</td>
                <td className="py-1 px-2">
                  <NumberField className="w-20" value={p.weightGm} onCommit={(v) => setOverride(p.id, { weightGm: v })} />
                  {s.profileOverrides[p.id]?.weightGm != null && <span className="text-xs text-sky-700 ms-1">נערך</span>}
                </td>
                <td className="py-1 px-2">
                  <NumberField className="w-20" value={p.stockLengthMm ?? null} placeholder={String(s.cutting.stockLengthMm)} onCommit={(v) => setOverride(p.id, { stockLengthMm: v })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length > 300 && <div className="text-xs text-slate-500 p-2">מוצגים 300 ראשונים — צמצמו בחיפוש.</div>}
      </div>
      <div className="rounded-lg border border-slate-200 p-2 grid gap-2 sm:grid-cols-[6rem_7rem_1fr_7rem_auto] items-end text-sm">
        <label className="grid gap-1">
          סדרה
          <TextField value={draft.series} onCommit={(series) => setDraft((d) => ({ ...d, series }))} />
        </label>
        <label className="grid gap-1">
          מק״ט
          <TextField dir="ltr" value={draft.makat} onCommit={(makat) => setDraft((d) => ({ ...d, makat }))} />
        </label>
        <label className="grid gap-1">
          תיאור
          <TextField value={draft.name} onCommit={(name) => setDraft((d) => ({ ...d, name }))} />
        </label>
        <label className="grid gap-1">
          גרם/מטר
          <NumberField className="w-full min-w-0" value={draft.weightGm || null} onCommit={(v) => setDraft((d) => ({ ...d, weightGm: v ?? 0 }))} />
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!draft.makat.trim() || !draft.series.trim()}
          onClick={() => {
            set((x) => ({ ...x, customProfiles: [...x.customProfiles, { id: `cp-${newId()}`, series: draft.series.trim(), makat: draft.makat.trim(), name: draft.name.trim(), weightGm: draft.weightGm, supplier: "קליל" }] }));
            setDraft((d) => ({ ...d, makat: "", name: "", weightGm: 0 }));
          }}
        >
          <Plus className="w-4 h-4" aria-hidden />
          פרופיל חדש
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
              {editing === t.id && <TemplateEditor template={t} profiles={profiles.length ? profiles : [...catalog.profiles.values()]} onSave={save} />}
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

function TemplateEditor({ template, profiles, onSave }: { template: TemplateDef; profiles: { id: string; makat: string; name: string }[]; onSave: (t: TemplateDef) => void }) {
  const t = template;
  const patch = (p: Partial<TemplateDef>) => onSave({ ...t, ...p });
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
              <th className="text-start py-1 px-1">זווית</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {t.parts.map((part, i) => (
              <tr key={i} className="border-b border-slate-100">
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
                  <TextField className="w-16" value={part.angle ?? ""} placeholder="90°/45°" onCommit={(angle) => patch({ parts: t.parts.map((x, k) => (k === i ? { ...x, angle: angle || undefined } : x)) })} />
                </td>
                <td className="py-1 px-1">
                  <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="מחיקה" onClick={() => patch({ parts: t.parts.filter((_, k) => k !== i) })}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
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
