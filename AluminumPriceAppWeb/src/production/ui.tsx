// Small shared inputs for the production pages.
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** Number input that keeps the typed text while editing and commits a number (or null) on blur/Enter. */
export function NumberField({
  value,
  onCommit,
  placeholder,
  className = "",
  step,
  ariaLabel,
  allowEmpty = true,
  title,
}: {
  value: number | null | undefined;
  onCommit: (v: number | null) => void;
  placeholder?: string;
  className?: string;
  step?: number;
  ariaLabel?: string;
  allowEmpty?: boolean;
  title?: string;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => setText(value == null ? "" : String(value)), [value]);
  const commit = () => {
    const t = text.replace(",", ".").trim();
    if (!t) {
      if (allowEmpty) onCommit(null);
      else setText(value == null ? "" : String(value));
      return;
    }
    const n = Number(t);
    if (isFinite(n)) {
      if (n !== value) onCommit(n);
    } else setText(value == null ? "" : String(value));
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      aria-label={ariaLabel}
      title={title}
      step={step}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className={`rounded-md border border-slate-300 bg-white px-2 py-1 text-sm tabular-nums text-end ${className}`}
    />
  );
}

export function TextField({
  value,
  onCommit,
  placeholder,
  className = "",
  ariaLabel,
  dir,
  list,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  dir?: "ltr" | "rtl" | "auto";
  /** id of a <datalist> with suggestions. */
  list?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      type="text"
      dir={dir}
      list={list}
      aria-label={ariaLabel}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className={`rounded-md border border-slate-300 bg-white px-2 py-1 text-sm ${className}`}
    />
  );
}

export function Section({ title, subtitle, actions, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4 w-full min-w-0 grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">{title}</h3>
          {subtitle && <div className="text-sm text-slate-500">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function VerifyBadge({ children = "לאימות" }: { children?: ReactNode }) {
  return <span className="inline-block rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] px-1.5 leading-5 whitespace-nowrap">{children}</span>;
}

/** Card with a title that opens and closes its content. */
export function Collapsible({ title, subtitle, children, defaultOpen = false, badge }: { title: string; subtitle?: string; children: ReactNode; defaultOpen?: boolean; badge?: ReactNode }) {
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

export function Kpi({ label, value, tone, note }: { label: string; value: string; tone?: "good" | "bad" | "warn"; note?: string }) {
  const color = tone === "bad" ? "text-rose-700" : tone === "warn" ? "text-amber-700" : tone === "good" ? "text-emerald-700" : "";
  return (
    <div className="card p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-xl font-bold tabular-nums mt-0.5 ${color}`} dir="ltr" style={{ textAlign: "right" }}>
        {value}
      </div>
      {note && <div className="text-[11px] text-amber-700 mt-0.5">{note}</div>}
    </div>
  );
}
