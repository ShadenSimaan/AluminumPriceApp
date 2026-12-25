// What tells one quotation from another in the lists: the company logos of its products, and a name given to it here.
// Both are for the office only; the customer's documents never show the name.
import { useMemo, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import type { AppState, Quote } from "../types";
import ManufacturerBadge from "../quote/ManufacturerBadge";
import { quoteManufacturers } from "../quote/manufacturers";

/** Logos of the companies in the given quotations (Klil / EKLIEN / Alumil), each once. */
export function QuoteLogos({ quotes, state, className = "h-4" }: { quotes: readonly Pick<Quote, "items">[]; state: Pick<AppState, "profiles" | "manufacturers">; className?: string }) {
  const { profiles, manufacturers } = state;
  const used = useMemo(() => quoteManufacturers(quotes.flatMap((q) => q.items ?? []), profiles, manufacturers), [quotes, profiles, manufacturers]);
  if (!used.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 align-middle" data-testid="quote-logos">
      {used.map((m) => (
        <ManufacturerBadge key={m.id} manufacturer={m} className={className} />
      ))}
    </span>
  );
}

/** The logos of one quotation. */
export function QuoteLogo({ quote, state, className }: { quote: Pick<Quote, "items">; state: Pick<AppState, "profiles" | "manufacturers">; className?: string }) {
  const quotes = useMemo(() => [quote], [quote]);
  return <QuoteLogos quotes={quotes} state={state} className={className} />;
}

/** The quotation's own name, changed in place: Enter or leaving the field saves, Escape cancels, empty removes it. */
export function QuoteNameEdit({ quote, onRename }: { quote: Pick<Quote, "id" | "name">; onRename: (quoteId: string, name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const name = quote.name?.trim() ?? "";
  if (draft != null) {
    return (
      <input
        autoFocus
        value={draft}
        maxLength={60}
        aria-label="שם ההצעה"
        placeholder="למשל: אפשרות קליל"
        className="w-full max-w-[18rem] rounded-md border border-sky-400 bg-white px-2 py-1 text-sm"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") cancelled.current = true;
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const typed = e.currentTarget.value.trim();
          if (!cancelled.current && typed !== name) onRename(quote.id, typed);
          cancelled.current = false;
          setDraft(null);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className={`inline-flex max-w-full items-center gap-1 rounded-md py-0.5 text-start text-sm hover:underline ${name ? "font-semibold text-slate-900" : "text-sky-700"}`}
      onClick={() => setDraft(name)}
      title="שם פנימי להצעה, לא מופיע ללקוח"
      data-testid="quote-name"
    >
      <span className="truncate">{name || "הוספת שם"}</span>
      <Pencil className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden />
    </button>
  );
}
