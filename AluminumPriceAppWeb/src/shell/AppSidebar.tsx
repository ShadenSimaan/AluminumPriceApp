import { Boxes, Factory, FilePlus2, FileText, Files, Layers, LayoutDashboard, ReceiptText, Settings, Truck, Users } from "lucide-react";
import type { ComponentType } from "react";
import CompanyLogo from "../brand/CompanyLogo";
import type { AppState } from "../types";
import { useIsDevBuild } from "./devBuild";

export type AppTab = AppState["ui"]["tab"];

type NavEntry = { key: AppTab; label: string; icon: ComponentType<{ className?: string }>; hint?: string };

const MAIN_NAV: NavEntry[] = [
  { key: "dashboard", label: "לוח בקרה", icon: LayoutDashboard },
  { key: "quote", label: "המסמך הפתוח", icon: FileText, hint: "ההצעה או החשבון שעובדים עליו כעת" },
  { key: "quotes", label: "הצעות וחשבונות", icon: Files },
  { key: "customers", label: "לקוחות", icon: Users },
  { key: "production", label: "ייצור ועלויות", icon: Factory, hint: "עלויות ורווחיות, הזמנת זכוכית ופרזול, חיתוך פרופילים" },
  { key: "glassOrders", label: "הזמנת זכוכית", icon: Layers, hint: "הזמנות למפעל הזכוכית לעבודות שאושרו" },
  { key: "rfq", label: "בקשות לספק", icon: Truck },
  { key: "catalog", label: "קטלוג", icon: Boxes, hint: "פרופילים, תוספות וחברות" },
  { key: "costCatalog", label: "מחירון ייצור", icon: ReceiptText, hint: "מחירי קנייה, זכוכית, פרזול ותבניות חיתוך (פנימי)" },
];
const SETTINGS_NAV: NavEntry = { key: "settings", label: "הגדרות", icon: Settings };

/**
 * App navigation: a fixed side menu on wide screens, a compact scrolling bar on phones and tablets.
 * Every area is one click away and the current one is always highlighted.
 */
export default function AppSidebar({
  tab,
  onNavigate,
  onNewQuote,
  customerCount,
  quoteCount,
}: {
  tab: AppTab;
  onNavigate: (tab: AppTab) => void;
  onNewQuote: () => void;
  customerCount: number;
  quoteCount: number;
}) {
  const item = (entry: NavEntry, compact = false) => {
    const Icon = entry.icon;
    const active = tab === entry.key;
    return (
      <button
        key={entry.key}
        type="button"
        aria-current={active ? "page" : undefined}
        title={entry.hint}
        onClick={() => onNavigate(entry.key)}
        className={`nav-item ${active ? "nav-item-active" : ""} ${compact ? "shrink-0" : "w-full"}`}
      >
        <Icon className="w-[1.1rem] h-[1.1rem] shrink-0" />
        <span className="truncate">{entry.label}</span>
        {!compact && (entry.key === "customers" || entry.key === "quotes") && (entry.key === "customers" ? customerCount : quoteCount) > 0 && (
          <span className="ms-auto text-xs rounded-full bg-slate-200/70 text-slate-600 px-1.5">
            {entry.key === "customers" ? customerCount : quoteCount}
          </span>
        )}
      </button>
    );
  };

  const devBuild = useIsDevBuild();
  return (
    <>
      {/* Wide screens: side menu */}
      <aside className="app-sidebar hidden lg:flex" aria-label="ניווט ראשי">
        <div className="flex items-center gap-2 px-2 pb-4 mb-2 border-b border-slate-200">
          <CompanyLogo size="header" />
          <div className="min-w-0">
            <div className="font-bold leading-tight">אלום סמעאן סאמי</div>
            <div className="text-xs text-slate-500">הצעות מחיר לאלומיניום</div>
            {devBuild && (
              <div className="mt-1 inline-block rounded bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 text-[11px] font-semibold" title="גרסת פיתוח — עובדת על עותק של הנתונים. הנתונים המקוריים לא משתנים.">
                גרסת פיתוח · נתוני ניסיון
              </div>
            )}
          </div>
        </div>
        <button type="button" className="btn btn-primary w-full justify-center mb-3" onClick={onNewQuote}>
          <FilePlus2 className="w-4 h-4" aria-hidden />
          הצעה חדשה
        </button>
        <nav className="grid gap-1">{MAIN_NAV.map((entry) => item(entry))}</nav>
        <div className="mt-auto pt-3 border-t border-slate-200">{item(SETTINGS_NAV)}</div>
      </aside>

      {/* Phones and tablets: top bar */}
      <header className="lg:hidden sticky top-0 z-40 w-full bg-white/95 backdrop-blur border-b border-slate-200 px-3 py-2">
        <div className="flex items-center gap-2 mb-2">
          <CompanyLogo size="header" />
          <div className="font-bold flex-1 min-w-0 truncate">אלום סמעאן סאמי</div>
          <button type="button" className="btn btn-primary" onClick={onNewQuote}>
            <FilePlus2 className="w-4 h-4" aria-hidden />
            חדשה
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto" aria-label="ניווט ראשי">
          {[...MAIN_NAV, SETTINGS_NAV].map((entry) => item(entry, true))}
        </nav>
      </header>
    </>
  );
}
