import React from "react";
import { Check, Pencil, Plus, Search, X } from "lucide-react";
import type { Manufacturer, Profile } from "../types";
import { groupProfilesByManufacturer } from "./manufacturers";
import ManufacturerBadge from "./ManufacturerBadge";
import { profileWindowSuggestion } from "./profileWindow";
import { dict } from "../rfq/i18n";
import { RFQ_OPENING_TYPES, type RfqOpeningType } from "../rfq/types";
import { ShapeThumb } from "./ItemShapePicker";

type PickMode = "series" | "shape";
const ALL = "__all__";
const NONE = "__none__";
const COMPANY_KEY = "aluprice:profilePicker:company";
const MODE_KEY = "aluprice:profilePicker:mode";
const remembered = (key: string) => {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
};

const fmtPrice = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });

/** Search words match the name, the series and the company; Hebrew final letters are not special. */
function matches(p: Profile, company: string, words: string[]): boolean {
  const hay = `${p.name} ${p.spec?.series ?? ""} ${p.spec?.altSeries ?? ""} ${company}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** What the profile makes, as one short line under its name. */
function profileHint(p: Profile): string {
  const s = profileWindowSuggestion(p);
  if (!s) return "";
  if (s.noDrawing) return s.reason;
  const first = s.types[0] ? dict("he").openingType[s.types[0]] : "";
  return [s.reason, first && `→ ${first}`].filter(Boolean).join(" ");
}

/**
 * Profile chooser for the item calculator: a search box, the profiles already used in this quote, and the whole
 * catalog grouped by company. Large touch targets; once chosen it folds into a summary card.
 */
export default function ProfilePicker({
  profiles,
  manufacturers,
  value,
  recentIds,
  onChange,
  onAdd,
  onEdit,
  onChooseWithShape,
  currentShape,
}: {
  profiles: Profile[];
  manufacturers: Manufacturer[];
  value: string | undefined;
  /** Profiles already on this quote, most used first. */
  recentIds: string[];
  onChange: (id: string | undefined) => void;
  onAdd?: () => void;
  onEdit?: (id: string) => void;
  /** Chosen by shape first: the profile together with the shape to draw. */
  onChooseWithShape?: (id: string, type: RfqOpeningType) => void;
  /** Shape already drawn on the line (pre-selected in the "by shape" view). */
  currentShape?: RfqOpeningType;
}) {
  const selected = profiles.find((p) => p.id === value);
  const [open, setOpen] = React.useState(!selected);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!selected) setOpen(true);
  }, [selected]);

  const companyName = React.useMemo(() => new Map(manufacturers.map((m) => [m.id, m.name])), [manufacturers]);
  // 1. Company (remembered between items). Only companies that have profiles are offered.
  const companies = groupProfilesByManufacturer(profiles, manufacturers);
  const companyKey = (p: Profile) => (p.manufacturerId && companyName.has(p.manufacturerId) ? p.manufacturerId : NONE);
  const [company, setCompanyState] = React.useState<string>(() => (selected ? companyKey(selected) : remembered(COMPANY_KEY) ?? ALL));
  const setCompany = (c: string) => {
    setCompanyState(c);
    remember(COMPANY_KEY, c);
    setShape(undefined);
  };
  const companyValid = company === ALL || companies.some((g) => (g.manufacturer?.id ?? NONE) === company);
  const activeCompany = companyValid ? company : ALL;
  const inCompany = activeCompany === ALL ? profiles : profiles.filter((p) => companyKey(p) === activeCompany);
  // 2. By series (the list) or by window shape.
  const [mode, setModeState] = React.useState<PickMode>(() => (onChooseWithShape && remembered(MODE_KEY) === "shape" ? "shape" : "series"));
  const setMode = (m: PickMode) => {
    setModeState(m);
    remember(MODE_KEY, m);
  };
  const [shape, setShape] = React.useState<RfqOpeningType | undefined>(currentShape);
  const suggestions = React.useMemo(() => new Map(profiles.map((p) => [p.id, profileWindowSuggestion(p)])), [profiles]);
  const shapesInCompany = RFQ_OPENING_TYPES.filter((t) => t !== "custom" && inCompany.some((p) => suggestions.get(p.id)?.types.includes(t)));
  const byShape = shape ? inCompany.filter((p) => suggestions.get(p.id)?.types.includes(shape)) : [];
  const unknownShape = inCompany.filter((p) => !suggestions.get(p.id) || suggestions.get(p.id)!.noDrawing).length;

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const pool = mode === "shape" && shape ? byShape : inCompany;
  const filtered = words.length ? pool.filter((p) => matches(p, companyName.get(p.manufacturerId ?? "") ?? "", words)) : pool;
  const groups = groupProfilesByManufacturer(filtered, manufacturers);
  const recent = recentIds
    .map((id) => inCompany.find((p) => p.id === id))
    .filter((p): p is Profile => Boolean(p))
    .slice(0, 6);

  const choose = (id: string) => {
    if (mode === "shape" && shape && onChooseWithShape) onChooseWithShape(id, shape);
    else onChange(id);
    setOpen(false);
    setQuery("");
  };
  const d = dict("he");

  if (selected && !open) {
    const manufacturer = manufacturers.find((m) => m.id === selected.manufacturerId);
    const hint = profileHint(selected);
    return (
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            {manufacturer && <ManufacturerBadge manufacturer={manufacturer} className="h-4" />}
            <span className="font-semibold text-slate-900 break-words">{selected.name}</span>
          </div>
          <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
            {hint && <span>{hint}</span>}
            {selected.unitPrice > 0 && <span>₪{fmtPrice.format(selected.unitPrice)} למ״ר</span>}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onEdit && (
            <button type="button" className="p-2 rounded-lg text-slate-500 hover:bg-white hover:text-slate-800" onClick={() => onEdit(selected.id)} aria-label="עריכת הפרופיל" title="עריכת הפרופיל">
              <Pencil className="w-4 h-4" aria-hidden />
            </button>
          )}
          <button
            type="button"
            className="px-3 py-2 rounded-lg bg-white border border-sky-300 text-sky-800 text-sm hover:bg-sky-100"
            onClick={() => {
              setOpen(true);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
          >
            החלפה
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="p-2 border-b border-slate-100 grid gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" role="radiogroup" aria-label="חברה">
          <span className="text-[11px] font-semibold text-slate-500 shrink-0">חברה:</span>
          {[{ key: ALL, label: "הכל", m: undefined as Manufacturer | undefined, n: profiles.length }, ...companies.map((g) => ({ key: g.manufacturer?.id ?? NONE, label: g.manufacturer?.name ?? "ללא חברה", m: g.manufacturer, n: g.profiles.length }))].map((c) => (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={activeCompany === c.key}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs inline-flex items-center gap-1.5 ${
                activeCompany === c.key ? "border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-200" : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
              }`}
              onClick={() => setCompany(c.key)}
            >
              {c.m ? <ManufacturerBadge manufacturer={c.m} className="h-3.5" showName /> : c.label}
              <span className="text-slate-400">({c.n})</span>
            </button>
          ))}
        </div>
        {onChooseWithShape && (
          <div className="grid grid-cols-2 rounded-lg border border-slate-300 overflow-hidden text-xs" role="radiogroup" aria-label="בחירה לפי">
            {(
              [
                ["series", "לפי סדרה / פרופיל"],
                ["shape", "לפי צורת החלון"],
              ] as [PickMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                className={`px-2 py-2 border-s first:border-s-0 border-slate-200 ${mode === m ? "bg-sky-600 text-white" : "bg-white hover:bg-slate-50"}`}
                onClick={() => setMode(m)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {mode === "shape" && onChooseWithShape && (
          <div className="grid gap-1">
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1" role="radiogroup" aria-label="צורת החלון">
              {shapesInCompany.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={shape === t}
                  className={`shrink-0 w-[5.5rem] rounded-lg border p-1 text-[11px] leading-tight text-center ${
                    shape === t ? "border-sky-500 bg-sky-50 ring-2 ring-sky-200" : "border-slate-200 bg-white hover:border-sky-400"
                  }`}
                  onClick={() => setShape(t)}
                >
                  <ShapeThumb type={t} />
                  <span className="block mt-0.5">{d.openingType[t]}</span>
                  <span className="block text-slate-400">{inCompany.filter((p) => suggestions.get(p.id)?.types.includes(t)).length} פרופילים</span>
                </button>
              ))}
            </div>
            {!shapesInCompany.length && <div className="text-xs text-slate-500">לאף פרופיל של החברה לא זוהתה צורה — בחרו לפי סדרה.</div>}
            {shape && unknownShape > 0 && (
              <div className="text-[11px] text-slate-500">{unknownShape} פרופילים בלי סדרה מזוהה לא מופיעים כאן — אפשר למצוא אותם בבחירה לפי סדרה.</div>
            )}
          </div>
        )}
      </div>
      {mode === "shape" && onChooseWithShape && !shape ? (
        <div className="p-4 text-center text-sm text-slate-500">בחרו צורה — יוצגו הפרופילים{activeCompany !== ALL ? " של החברה" : ""} שמייצרים אותה.</div>
      ) : (
      <>
      <div className="p-2 border-b border-slate-100 flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" aria-hidden />
          <input
            ref={inputRef}
            type="search"
            className="w-full rounded-lg border border-slate-300 bg-slate-50 pr-9 pl-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-200"
            placeholder="חיפוש פרופיל — שם, סדרה (7300) או חברה"
            aria-label="חיפוש פרופיל"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filtered.length === 1) {
                e.preventDefault();
                choose(filtered[0].id);
              }
              if (e.key === "Escape" && selected) setOpen(false);
            }}
          />
        </div>
        {selected && (
          <button type="button" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100" onClick={() => setOpen(false)} aria-label="סגירת הרשימה">
            <X className="w-4 h-4" aria-hidden />
          </button>
        )}
      </div>
      {!words.length && recent.length > 0 && (
        <div className="px-2 pt-2">
          <div className="text-[11px] font-semibold text-slate-500 mb-1">בשימוש בהצעה זו</div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2">
            {recent.map((p) => (
              <button
                key={p.id}
                type="button"
                className="shrink-0 max-w-[16rem] truncate rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900 hover:bg-sky-100"
                onClick={() => choose(p.id)}
                title={p.name}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="max-h-[min(22rem,50vh)] overflow-y-auto overscroll-contain" role="listbox" aria-label="פרופילים">
        {groups.map((group) => (
          <div key={group.manufacturer?.id ?? "__none__"}>
            <div className="sticky top-0 z-[1] bg-slate-50/95 backdrop-blur px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-y border-slate-100 flex items-center gap-2">
              {group.manufacturer ? <ManufacturerBadge manufacturer={group.manufacturer} className="h-4" showName /> : "ללא חברה"}
              <span className="text-slate-400">({group.profiles.length})</span>
            </div>
            {group.profiles.map((p) => {
              const active = p.id === value;
              const hint = profileHint(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`w-full text-right px-3 py-2.5 flex items-center gap-2 border-b border-slate-50 ${active ? "bg-sky-50" : "hover:bg-slate-50"}`}
                  onClick={() => choose(p.id)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-slate-900 break-words">{p.name}</span>
                    {hint && <span className="block text-[11px] text-slate-500 truncate">{hint}</span>}
                  </span>
                  {p.unitPrice > 0 && <span className="shrink-0 text-xs text-slate-500 tabular-nums">₪{fmtPrice.format(p.unitPrice)}</span>}
                  {active && <Check className="w-4 h-4 text-sky-600 shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="p-4 text-center text-sm text-slate-500">
            {words.length ? "לא נמצא פרופיל שמתאים לחיפוש." : mode === "shape" ? "אין פרופיל שמייצר את הצורה הזו." : "אין פרופילים לחברה הזו."}
          </div>
        )}
      </div>
      </>
      )}
      <div className="p-2 border-t border-slate-100 flex flex-wrap gap-2">
        {onAdd && (
          <button type="button" className="px-3 py-2 rounded-lg border border-dashed border-sky-300 text-sky-800 text-sm hover:bg-sky-50 inline-flex items-center gap-1.5" onClick={onAdd}>
            <Plus className="w-4 h-4" aria-hidden />
            פרופיל חדש
          </button>
        )}
        {value && (
          <button type="button" className="px-3 py-2 rounded-lg text-slate-600 text-sm hover:bg-slate-100" onClick={() => onChange(undefined)}>
            ללא פרופיל
          </button>
        )}
      </div>
    </div>
  );
}
