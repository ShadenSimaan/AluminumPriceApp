// The frame of every settings page: a dark band with the gear and "הגדרות", what the page sets and that it applies to
// every job, and all the settings pages side by side. No other page looks like this, so it is always clear that these
// are settings and not a job.
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { ArrowRight, Settings } from "lucide-react";

export type SettingsPage = "general" | "catalog" | "profiles" | "hardware" | "glass" | "cutting" | "motors" | "boxes" | "shutters" | "preframes";

export const SETTINGS_PAGES: { key: SettingsPage; label: string }[] = [
  { key: "general", label: "כללי" },
  { key: "catalog", label: "קטלוג ומחירון" },
  { key: "profiles", label: "פרופילים" },
  { key: "hardware", label: "פרזול ואביזרים" },
  { key: "glass", label: "זכוכית" },
  { key: "cutting", label: "חיתוך" },
  { key: "motors", label: "מנועים" },
  { key: "boxes", label: "ארגזים" },
  { key: "shutters", label: "תריסים" },
  { key: "preframes", label: "ספקי פריקסטים" },
];

/** Opens another settings page; `close` returns to the page the settings were opened from. */
export const SettingsNavContext = createContext<{ open: (page: SettingsPage) => void; close: () => void } | null>(null);

export function SettingsFrame({ page, title, description, onBack, children }: { page: SettingsPage; title: string; description?: ReactNode; onBack: () => void; children: ReactNode }) {
  const nav = useContext(SettingsNavContext);
  const current = useRef<HTMLButtonElement>(null);
  // A block body: newer browsers return a promise from scrollIntoView, and React would call it as the cleanup.
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [page]);
  const back = nav?.close ?? onBack;
  return (
    <div className="settings-frame grid w-full min-w-0 gap-3" data-testid="settings-page">
      <header className="rounded-2xl bg-slate-800 p-3 text-white shadow-sm sm:p-4">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15">
            <Settings className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm text-slate-300">הגדרות</div>
            <h1 className="text-xl font-bold leading-tight">{title}</h1>
          </div>
          <button type="button" className="btn shrink-0 bg-white text-slate-800 hover:bg-slate-100" onClick={back}>
            <ArrowRight className="h-4 w-4" aria-hidden />
            יציאה מההגדרות
          </button>
        </div>
        {description && <p className="mt-2 max-w-3xl text-sm text-slate-200">{description}</p>}
        {nav && (
          <nav aria-label="דפי ההגדרות" className="mt-3 flex flex-wrap gap-1.5">
            {SETTINGS_PAGES.map((p) => (
              <button
                key={p.key}
                ref={p.key === page ? current : undefined}
                type="button"
                aria-current={p.key === page ? "page" : undefined}
                onClick={() => p.key !== page && nav.open(p.key)}
                className={`rounded-lg px-3 py-1.5 text-sm whitespace-nowrap ${p.key === page ? "bg-white font-semibold text-slate-900" : "bg-white/10 text-slate-100 hover:bg-white/20"}`}
              >
                {p.label}
              </button>
            ))}
          </nav>
        )}
      </header>
      {children}
    </div>
  );
}
