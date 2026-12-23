// The start screen: three big choices — הצעות מחיר, עבודות ביצוע, ניתוח נתונים — and the catalog and settings below.
import type { AppState } from "../types";
import type { AppTab } from "../shell/AppSidebar";
import { isProjectQuote } from "../projects/projects";
import { quoteStatus } from "../quote/status";

export type HomeTile = { key: AppTab; emoji: string; title: string; detail: string; tone: string };

export function homeTiles(state: Pick<AppState, "quotes" | "customers">): HomeTile[] {
  const quotes = state.quotes.filter((q) => q.documentType !== "payment_request");
  const open = quotes.filter((q) => {
    const s = quoteStatus(q);
    return s === "draft" || s === "sent";
  }).length;
  const jobs = quotes.filter(isProjectQuote).length;
  return [
    { key: "customers", emoji: "📝", title: "הצעות מחיר", detail: `${state.customers.length === 1 ? "לקוח אחד" : `${state.customers.length} לקוחות`} · ${open === 1 ? "הצעה פתוחה אחת" : `${open} הצעות פתוחות`}`, tone: "from-sky-50 to-white border-sky-200 hover:border-sky-400" },
    { key: "projects", emoji: "🏗️", title: "עבודות ביצוע", detail: jobs === 1 ? "עבודה אחת שאושרה" : `${jobs} עבודות שאושרו`, tone: "from-emerald-50 to-white border-emerald-200 hover:border-emerald-400" },
    { key: "analytics", emoji: "📊", title: "ניתוח נתונים", detail: "הכנסות, עלויות ורווח", tone: "from-violet-50 to-white border-violet-200 hover:border-violet-400" },
  ];
}

export default function HomePage({ state, onNavigate }: { state: AppState; onNavigate: (tab: AppTab) => void }) {
  const tiles = homeTiles(state);
  return (
    <div className="grid gap-4" data-testid="home-page">
      <div className="grid gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => onNavigate(t.key)}
            className={`group grid place-items-center gap-2 rounded-3xl border-2 bg-gradient-to-b ${t.tone} px-4 py-8 sm:py-12 text-center shadow-sm transition hover:shadow-md active:scale-[.99]`}
          >
            <span className="text-5xl sm:text-6xl leading-none" aria-hidden>
              {t.emoji}
            </span>
            <span className="text-xl sm:text-2xl font-bold text-slate-900">{t.title}</span>
            <span className="text-sm text-slate-500 tabular-nums">{t.detail}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => onNavigate("catalog")} className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-4 font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50">
          <span className="text-2xl" aria-hidden>
            🏷️
          </span>
          קטלוג ומחירון
        </button>
        <button type="button" onClick={() => onNavigate("settings")} className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-4 font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50">
          <span className="text-2xl" aria-hidden>
            ⚙️
          </span>
          הגדרות
        </button>
      </div>
    </div>
  );
}
