import { useMemo } from "react";
import { EyeOff } from "lucide-react";
import type { LineItem } from "../types";
import type { EklienDefaults } from "./eklienPricing";
import { eklienCustomerCatalog, normalizeEklienCatalogSettings, type CustomerCatalogEntry, type EklienCatalogSettings } from "./eklienOptions";

function EntryCard({ e, onHide }: { e: CustomerCatalogEntry; onHide?: () => void }) {
  return (
    <div className="flex gap-3 rounded-lg border border-slate-200 bg-white p-2" data-entry={e.id}>
      <div className="w-24 h-20 shrink-0 rounded bg-slate-50 flex items-center justify-center overflow-hidden">
        {e.image ? <img src={e.image} alt="" className="max-h-20 max-w-full object-contain" loading="lazy" /> : <span className="text-[10px] text-slate-400">אין תמונה</span>}
      </div>
      <div className="min-w-0 flex-1 text-xs space-y-0.5">
        <div className="text-sm font-semibold leading-tight">
          {e.name}
          {e.model && !e.name.includes(e.model) && <span className="font-normal text-slate-500"> · <bdi dir="ltr">{e.model}</bdi></span>}
        </div>
        <div className="text-slate-700">{e.description}</div>
        {e.benefit && <div className="text-emerald-700">היתרון: {e.benefit}</div>}
        {e.windows.length > 0 && <div className="text-slate-500">{e.price ? "מתאים ל" : "בחלונות"}: <bdi dir="ltr">{e.windows.join(", ")}</bdi></div>}
        {e.price && <div className="font-semibold text-sky-800">{e.price}</div>}
      </div>
      {onHide && (
        <button type="button" className="self-start text-slate-400 hover:text-slate-700" title="לא להציע שדרוג זה בהצעה" aria-label="הסתרת השדרוג" onClick={onHide}>
          <EyeOff className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

/**
 * EKLIEN customer catalog in the quotation (the "דפי סדרות" section): what the PDF will add at the end —
 * "קטלוג המוצרים שלך" (every chosen item once, with its windows) and "אפשרויות שדרוג" (not in the total) —
 * with a switch for each before exporting.
 */
export function EklienCatalogPanel({
  items,
  defaults,
  settings: raw,
  onChange,
}: {
  items: LineItem[];
  defaults: EklienDefaults;
  settings: EklienCatalogSettings | undefined;
  onChange: (next: EklienCatalogSettings) => void;
}) {
  const settings = normalizeEklienCatalogSettings(raw);
  const { entries, upgrades } = useMemo(() => eklienCustomerCatalog(items, defaults, settings), [items, defaults, settings]);
  if (!items.some((i) => i.eklien)) return null;
  const groups = (list: CustomerCatalogEntry[]) => {
    const out: { label: string; entries: CustomerCatalogEntry[] }[] = [];
    for (const e of list) {
      const g = out.find((x) => x.label === e.categoryLabel);
      if (g) g.entries.push(e);
      else out.push({ label: e.categoryLabel, entries: [e] });
    }
    return out;
  };

  return (
    <section className="card p-4 sm:p-5 space-y-4" data-testid="eklien-catalog-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <img src="/brand/eklien-wordmark.png" alt="EKLIEN" className="h-4 w-auto" />
          <h3 className="text-base font-semibold">קטלוג ללקוח בסוף ההצעה</h3>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={settings.catalog} onChange={(e) => onChange({ ...settings, catalog: e.target.checked })} />
            קטלוג המוצרים שלך
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" className="w-4 h-4" checked={settings.upgrades} onChange={(e) => onChange({ ...settings, upgrades: e.target.checked })} />
            אפשרויות שדרוג
          </label>
        </div>
      </div>

      {settings.catalog && (
        <div className="space-y-2">
          <div className="text-sm font-semibold text-sky-800">קטלוג המוצרים שלך</div>
          {groups(entries).map((g) => (
            <div key={g.label} className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-600">{g.label}</div>
              <div className="grid gap-2 md:grid-cols-2">
                {g.entries.map((e) => (
                  <EntryCard key={e.id} e={e} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {settings.upgrades && (
        <div className="space-y-2">
          <div className="text-sm font-semibold text-sky-800">אפשרויות שדרוג</div>
          <p className="text-xs text-slate-500">
            לא כלולות במחיר ההצעה ואינן משנות את הסכום. מוצגות רק אפשרויות שמתאימות לחלונות ושמחירן אושר כמחיר ספק. המחירים ללקוח כוללים את אחוז הרווח שהוגדר בחלון
            {(() => {
              const ms = [...new Set(items.map((i) => i.eklien?.markupPercent).filter((m): m is number => typeof m === "number"))];
              return ms.length ? ` (${ms.map((m) => `${m}%`).join(" / ")})` : ` (${defaults.markupPercent}%)`;
            })()}
            .
          </p>
          {upgrades.length ? (
            <div className="grid gap-2 md:grid-cols-2">
              {upgrades.map((e) => (
                <EntryCard key={e.id} e={e} onHide={() => onChange({ ...settings, hiddenUpgrades: [...settings.hiddenUpgrades, e.id] })} />
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-500">אין שדרוגים להציע לחלונות שבהצעה.</div>
          )}
          {settings.hiddenUpgrades.length > 0 && (
            <button type="button" className="text-xs text-slate-500 underline" onClick={() => onChange({ ...settings, hiddenUpgrades: [] })}>
              החזרת {settings.hiddenUpgrades.length} שדרוגים שהוסתרו
            </button>
          )}
        </div>
      )}
    </section>
  );
}
