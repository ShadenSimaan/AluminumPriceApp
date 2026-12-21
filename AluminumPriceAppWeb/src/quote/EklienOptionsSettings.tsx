import { useMemo, useState } from "react";
import { ImageUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { imageFileToDataUrl } from "../production/profileLibrary";
import { EKLIEN_PRICE_REVIEW, EKLIEN_SERIES, eklienSellIls, normalizeEklienPriceOverrides, type EklienCustomOption, type EklienDefaults, type EklienPriceUnit } from "./eklienPricing";
import { EKLIEN_CATEGORY_LABELS, EKLIEN_SOURCE_LABELS, EKLIEN_UNIT_LABELS, eklienOptions, type EklienOption, type EklienOptionCategory } from "./eklienOptions";

const CUSTOM_CATEGORIES: EklienCustomOption["category"][] = ["handle", "mechanism", "screen", "blinds", "shading", "motor", "extra"];
const inputCls = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";

const IMAGE_KIND: Record<EklienOption["imageKind"], string> = {
  photo: "תמונת יצרן",
  diagram: "שרטוט",
  uploaded: "תמונה שהועלתה",
  none: "אין תמונה",
};

function newCustom(): EklienCustomOption {
  return { id: `custom:${crypto.randomUUID()}`, category: "handle", nameHe: "", descriptionHe: "", benefitHe: "", usd: 0, unit: "unit", series: [], status: "optional", confirmed: false };
}

/**
 * The EKLIEN options in the settings: prices kept for review (until confirmed as supplier rates), the picture of every
 * option (upload / replace — stored once here and used by every quotation), whether it is offered as an upgrade, and
 * additions typed by hand (handles, accessories not on the printed list).
 */
export function EklienOptionsSettings({ defaults, onChange }: { defaults: EklienDefaults; onChange: (d: EklienDefaults) => void }) {
  const options = useMemo(() => eklienOptions(defaults), [defaults]);
  const [category, setCategory] = useState<EklienOptionCategory | "all">("all");
  const [draft, setDraft] = useState<EklienCustomOption | null>(null);
  const [error, setError] = useState("");
  const confirmed = new Set(defaults.prices?.confirmed ?? []);
  const hidden = new Set(defaults.hiddenUpgrades ?? []);
  const sell = (usd: number) => eklienSellIls(usd, defaults);

  const setConfirmed = (id: string, on: boolean) => {
    const next = on ? [...confirmed, id] : [...confirmed].filter((x) => x !== id);
    const prices = normalizeEklienPriceOverrides({ ...defaults.prices, confirmed: next });
    const { prices: _old, ...rest } = defaults;
    void _old;
    onChange(prices ? { ...rest, prices } : rest);
  };
  const setImage = (id: string, url: string | undefined) => {
    const images = { ...(defaults.images ?? {}) };
    if (url) images[id] = url;
    else delete images[id];
    onChange({ ...defaults, images });
  };
  const upload = async (id: string, file: File | undefined) => {
    if (!file) return;
    try {
      setError("");
      setImage(id, await imageFileToDataUrl(file, 480));
    } catch {
      setError("לא הצלחנו לקרוא את התמונה");
    }
  };
  const toggleUpgrade = (id: string) => {
    const next = hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id];
    onChange({ ...defaults, hiddenUpgrades: next });
  };
  const saveCustom = (c: EklienCustomOption) => {
    const list = defaults.customOptions ?? [];
    const next = list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c];
    onChange({ ...defaults, customOptions: next });
    setDraft(null);
  };
  const removeCustom = (id: string) => {
    const images = { ...(defaults.images ?? {}) };
    delete images[id];
    onChange({ ...defaults, customOptions: (defaults.customOptions ?? []).filter((x) => x.id !== id), images });
  };

  const shown = options.filter((o) => category === "all" || o.category === category);
  const categories = [...new Set(options.map((o) => o.category))];

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-amber-200 bg-amber-50/70 p-2.5 text-xs space-y-1.5" data-testid="eklien-review-prices">
        <div className="font-semibold text-amber-900">מחירים לבדיקה פנימית</div>
        <p className="text-amber-900/80">
          מחירים שאינם במחירון הכללי (מהצעת מחיר לפרויקט מסוים או הסכם נפרד) או שהחישוב שלהם לא אושר. הם מסומנים בהצעה לבדיקה ואינם מוצעים ללקוח
          כשדרוג. סמנו רק אחרי שהספק אישר אותם כמחיר קבוע.
        </p>
        {Object.entries(EKLIEN_PRICE_REVIEW).map(([id, note]) => (
          <label key={id} className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" className="mt-0.5 w-4 h-4" checked={confirmed.has(id)} onChange={(e) => setConfirmed(id, e.target.checked)} />
            <span>
              {note}
              {confirmed.has(id) && <span className="ms-1 text-emerald-700 font-medium">· אושר כמחיר ספק</span>}
            </span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-slate-800">קטלוג האפשרויות — תמונות, תיאורים ותאימות</div>
        <select className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs" value={category} onChange={(e) => setCategory(e.target.value as EklienOptionCategory | "all")} aria-label="קטגוריה">
          <option value="all">כל הקטגוריות</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {EKLIEN_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>
      {error && <div className="text-xs text-red-600">{error}</div>}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="eklien-option-list">
        {shown.map((o) => (
          <div key={o.id} className="flex gap-2 rounded-lg border border-slate-200 p-2">
            <div className="w-20 shrink-0 grid gap-1">
              <div className="h-16 rounded bg-slate-50 flex items-center justify-center overflow-hidden">
                {o.image ? <img src={o.image} alt="" className="max-h-16 max-w-full object-contain" loading="lazy" /> : <span className="text-[10px] text-slate-400">אין תמונה</span>}
              </div>
              <span className={`text-[10px] text-center ${o.imageKind === "photo" || o.imageKind === "uploaded" ? "text-emerald-700" : "text-amber-700"}`}>{IMAGE_KIND[o.imageKind]}</span>
            </div>
            <div className="min-w-0 flex-1 text-xs space-y-0.5">
              <div className="font-semibold text-sm leading-tight">
                {o.nameHe}
                {o.model && <span className="font-normal text-slate-500" dir="ltr"> · {o.model}</span>}
              </div>
              <div className="text-slate-600">{o.descriptionHe}</div>
              {o.benefitHe && <div className="text-slate-500">יתרון: {o.benefitHe}</div>}
              <div className="text-slate-600">
                {o.usd == null ? "מחיר לא אושר" : o.usd === 0 ? "כלול" : `$${o.usd} ${EKLIEN_UNIT_LABELS[o.unit]} · ללקוח ₪${sell(o.usd).toLocaleString("he-IL")}`}
                {" · "}
                {o.status === "included" ? "כלול" : o.status === "required" ? "נדרש" : "אופציונלי"}
              </div>
              <div className="text-slate-500">סדרות: <bdi dir="ltr">{o.series.length === EKLIEN_SERIES.length ? "כולן" : o.series.join(", ")}</bdi></div>
              <div className={o.review ? "text-amber-700" : "text-slate-500"}>
                {EKLIEN_SOURCE_LABELS[o.source]}
                {o.review ? ` · לבדיקה` : ""}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                <label className="inline-flex items-center gap-1 text-sky-700 cursor-pointer hover:underline">
                  <ImageUp className="w-3.5 h-3.5" aria-hidden />
                  {o.imageKind === "uploaded" ? "החלפת תמונה" : "העלאת תמונה"}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void upload(o.id, e.target.files?.[0])} />
                </label>
                {o.imageKind === "uploaded" && (
                  <button type="button" className="inline-flex items-center gap-1 text-slate-600 hover:underline" onClick={() => setImage(o.id, undefined)}>
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden />
                    הסרה
                  </button>
                )}
                {o.status === "optional" && o.category !== "series" && (
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" className="w-3.5 h-3.5" checked={!hidden.has(o.id)} onChange={() => toggleUpgrade(o.id)} />
                    להציע כשדרוג
                  </label>
                )}
                {o.custom && (
                  <>
                    <button type="button" className="text-sky-700 hover:underline" onClick={() => setDraft((defaults.customOptions ?? []).find((x) => x.id === o.id) ?? null)}>
                      עריכה
                    </button>
                    <button type="button" className="inline-flex items-center gap-1 text-red-600 hover:underline" onClick={() => removeCustom(o.id)}>
                      <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      מחיקה
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {draft ? (
        <CustomOptionForm draft={draft} onChange={setDraft} onSave={saveCustom} onCancel={() => setDraft(null)} />
      ) : (
        <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50" onClick={() => setDraft(newCustom())}>
          <Plus className="w-4 h-4" aria-hidden />
          הוספת ידית, אביזר או תוספת
        </button>
      )}
    </div>
  );
}

function CustomOptionForm({
  draft,
  onChange,
  onSave,
  onCancel,
}: {
  draft: EklienCustomOption;
  onChange: (d: EklienCustomOption) => void;
  onSave: (d: EklienCustomOption) => void;
  onCancel: () => void;
}) {
  const set = (patch: Partial<EklienCustomOption>) => onChange({ ...draft, ...patch });
  const toggleSeries = (id: string) => set({ series: draft.series.includes(id) ? draft.series.filter((x) => x !== id) : [...draft.series, id] });
  return (
    <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 grid gap-2 sm:grid-cols-2 text-sm" data-testid="eklien-custom-form">
      <label className="grid gap-1">
        <span className="text-xs text-slate-600">קטגוריה</span>
        <select className={inputCls} value={draft.category} onChange={(e) => set({ category: e.target.value as EklienCustomOption["category"] })}>
          {CUSTOM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {EKLIEN_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-slate-600">שם (ללקוח)</span>
        <input className={inputCls} value={draft.nameHe} onChange={(e) => set({ nameHe: e.target.value })} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-slate-600">מותג / דגם</span>
        <input className={inputCls} dir="ltr" value={draft.model ?? ""} onChange={(e) => set({ model: e.target.value || undefined })} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-slate-600">מחיר ספק ($, 0 = כלול)</span>
        <input className={inputCls} type="number" min={0} value={draft.usd} onChange={(e) => set({ usd: Math.max(0, Number(e.target.value) || 0) })} />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-slate-600">תיאור קצר</span>
        <input className={inputCls} value={draft.descriptionHe} onChange={(e) => set({ descriptionHe: e.target.value })} />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-slate-600">יתרון עיקרי ללקוח</span>
        <input className={inputCls} value={draft.benefitHe} onChange={(e) => set({ benefitHe: e.target.value })} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-slate-600">אופן תמחור</span>
        <select className={inputCls} value={draft.unit} onChange={(e) => set({ unit: e.target.value as EklienPriceUnit })}>
          {(Object.keys(EKLIEN_UNIT_LABELS) as EklienPriceUnit[]).map((u) => (
            <option key={u} value={u}>
              {EKLIEN_UNIT_LABELS[u]}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-slate-600">מצב</span>
        <select className={inputCls} value={draft.status} onChange={(e) => set({ status: e.target.value as EklienCustomOption["status"] })}>
          <option value="optional">אופציונלי</option>
          <option value="required">נדרש (נכלל אוטומטית)</option>
          <option value="included">כלול במחיר</option>
        </select>
      </label>
      <div className="sm:col-span-2 grid gap-1">
        <span className="text-xs text-slate-600">סדרות מתאימות (בלי סימון = כל הסדרות)</span>
        <div className="flex flex-wrap gap-2">
          {EKLIEN_SERIES.map((s) => (
            <label key={s.id} className="inline-flex items-center gap-1 text-xs cursor-pointer">
              <input type="checkbox" className="w-3.5 h-3.5" checked={draft.series.includes(s.id)} onChange={() => toggleSeries(s.id)} />
              <bdi dir="ltr">{s.name}</bdi>
            </label>
          ))}
        </div>
      </div>
      <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs cursor-pointer">
        <input type="checkbox" className="w-4 h-4" checked={draft.confirmed} onChange={(e) => set({ confirmed: e.target.checked })} />
        המחיר אושר כמחירון ספק קבוע (לא מחיר של פרויקט מסוים)
      </label>
      <div className="sm:col-span-2 flex gap-2 justify-end">
        <button type="button" className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm" onClick={onCancel}>
          ביטול
        </button>
        <button type="button" className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm disabled:opacity-40" disabled={!draft.nameHe.trim()} onClick={() => onSave(draft)}>
          שמירה
        </button>
      </div>
    </div>
  );
}
