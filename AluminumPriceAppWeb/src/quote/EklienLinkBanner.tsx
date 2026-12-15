import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { LineItem, Profile } from "../types";
import type { EklienDefaults } from "./eklienPricing";
import { needsEklienPricing, priceLinesByEklienList } from "./eklienLink";
import { lineTotal } from "./pricing";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

/**
 * EKLIEN windows in the quote that are not linked to the EKLIEN catalog profiles (converted from a supplier request,
 * priced as supplier cost + markup): one click links each to its series and prices it by the EKLIEN settings.
 */
export function EklienLinkBanner({
  items,
  profiles,
  defaults,
  onApply,
}: {
  items: LineItem[];
  profiles: Profile[];
  defaults: EklienDefaults;
  onApply: (items: LineItem[]) => void;
}) {
  const [undo, setUndo] = useState<{ items: LineItem[]; count: number } | null>(null);
  // Minimized by default; the choice is remembered.
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setOpen((o) => {
      try {
        localStorage.setItem(OPEN_KEY, o ? "0" : "1");
      } catch {
        // storage unavailable: keep the choice for this visit only
      }
      return !o;
    });
  };
  const preview = useMemo(() => {
    const pending = items.filter((l) => needsEklienPricing(l, profiles));
    if (!pending.length) return null;
    const priced = priceLinesByEklienList(pending, profiles, defaults).items;
    const total = (ls: LineItem[]) => ls.reduce((s, l) => s + lineTotal(l), 0);
    const series = [...new Set(priced.map((l) => l.eklien?.seriesId).filter(Boolean))].join(", ");
    // Windows the price list puts under the supplier's real cost (shown without amounts; the comparison is in the lock tab).
    const below = priced.filter((l) => (l.supplierCost?.unitCostIls ?? 0) > Number(l.manualUnitPrice || 0)).map((l) => l.configuration?.reference || l.profileName);
    return { count: pending.length, before: total(pending), after: total(priced), series, below };
  }, [items, profiles, defaults]);

  if (undo) {
    return (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
        <span>{undo.count} פריטי EKLIEN קושרו לפרופילי הקטלוג ותומחרו לפי מחירון EKLIEN.</span>
        <span className="flex gap-2">
          <button type="button" className="px-3 py-1.5 rounded-lg border border-emerald-400 bg-white text-emerald-900 hover:bg-emerald-100" onClick={() => { onApply(undo.items); setUndo(null); }}>
            ביטול
          </button>
          <button type="button" className="px-3 py-1.5 rounded-lg text-emerald-900 hover:bg-emerald-100" onClick={() => setUndo(null)} aria-label="סגור">
            ✕
          </button>
        </span>
      </div>
    );
  }
  if (!preview) return null;
  return (
    <div className="mb-3 rounded-lg border border-sky-300 bg-sky-50 text-sm text-sky-950" data-testid="eklien-link-banner">
      <button type="button" className="w-full flex items-center justify-between gap-2 px-3 py-2 text-right" onClick={toggle} aria-expanded={open}>
        <span>
          <b>{preview.count} פריטי EKLIEN</b> לא מתומחרים לפי רשימת התצורה של EKLIEN
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
      <div className="grid gap-2 px-3 pb-2.5">
      <div>
        הפריטים ({preview.series}) יקושרו לפרופילי EKLIEN בקטלוג, והמחיר של כל אחד יחושב מחדש לפי רשימת התצורה שבהגדרות:
        סדרה, צורת החלון, דלת / חלון, רשתות, Low-E, צילון ומנועים — בלי תוספות שהוכנסו קודם כדי להגיע למחיר הספק.
      </div>
      {preview.below.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-amber-900">
          ⚠ לפי המחירון {preview.below.length} פריטים יימכרו מתחת לעלות: {preview.below.join(", ")}. ההשוואה המלאה בלשונית המנעול בעלויות.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="tabular-nums">
          סה״כ הפריטים עכשיו: {ils.format(preview.before)} ← לפי המחירון {ils.format(preview.after)}
        </span>
        <button
          type="button"
          className="px-4 py-2 rounded-lg bg-sky-700 text-white hover:bg-sky-800 text-sm font-medium"
          onClick={() => {
            const res = priceLinesByEklienList(items, profiles, defaults);
            if (!res.count) return;
            setUndo({ items, count: res.count });
            onApply(res.items);
          }}
        >
          תמחור לפי רשימת התצורה
        </button>
      </div>
      </div>
      )}
    </div>
  );
}

const OPEN_KEY = "aluprice:eklienLinkBanner:open";
