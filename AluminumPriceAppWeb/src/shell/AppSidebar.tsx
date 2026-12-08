import { Boxes, Factory, FilePlus2, FileText, Files, Hammer, Layers, LayoutDashboard, Package, ReceiptText, Scissors, Settings, Truck, Users, Zap } from "lucide-react";
import type { ComponentType } from "react";
import CompanyLogo from "../brand/CompanyLogo";
import type { AppState } from "../types";
import { useIsDevBuild } from "./devBuild";
import type { OrderKind } from "../production/ProductionPage";

export type AppTab = AppState["ui"]["tab"];

type NavEntry = { key: AppTab; label: string; icon: ComponentType<{ className?: string }>; hint?: string; /** Group title shown above this entry. */ group?: string;
  /** The page has its own settings (prices and data it uses): a gear next to it opens them. */ settings?: { kind: OrderKind; label: string } };

const MAIN_NAV: NavEntry[] = [
  { key: "dashboard", label: "לוח בקרה", icon: LayoutDashboard },
  { key: "quote", label: "המסמך הפתוח", icon: FileText, hint: "ההצעה או החשבון שעובדים עליו כעת" },
  { key: "quotes", label: "הצעות וחשבונות", icon: Files },
  { key: "customers", label: "לקוחות", icon: Users },
  { key: "production", label: "ייצור ועלויות", icon: Factory, hint: "פריטים ותבניות, עלויות ורווחיות" },
  {
    key: "glassOrders",
    label: "הזמנת זכוכית",
    icon: Layers,
    hint: "הזמנות למפעל הזכוכית לפי לקוח",
    group: "הזמנות לספקים",
    settings: { kind: "glass", label: "הגדרות זכוכית — סוגים, הרכבים לפי סדרה, מחירון ומפעלים" },
  },
  {
    key: "profileOrders",
    label: "הזמנת פרופילים",
    icon: Package,
    hint: "מוטות לכל מק״ט לפי לקוח, עם שרטוטים",
    settings: { kind: "profiles", label: "הגדרות פרופילים — מחיר לק״ג לפי סדרה ונתוני המק״טים" },
  },
  {
    key: "hardwareOrders",
    label: "פרזול ואביזרים",
    icon: Hammer,
    hint: "הזמנת פרזול לפי לקוח",
    settings: { kind: "hardware", label: "הגדרות פרזול — כללים לפי סדרה ומחירון אביזרים" },
  },
  {
    key: "motorOrders",
    label: "הזמנת מנועים",
    icon: Zap,
    hint: "מנועים לתריסים לפי לקוח (Open Art)",
    settings: { kind: "motors", label: "מחירון מנועים — לפי משקל, תוספת ללקוח והוספה אוטומטית" },
  },
  {
    key: "cuttingJobs",
    label: "חיתוך פרופילים",
    icon: Scissors,
    hint: "תכנית חיתוך לפי לקוח ועבודה, עם שרטוט כל מק״ט ורשימת חיתוך PDF",
    group: "חיתוך וקיצוץ",
    settings: { kind: "cutting", label: "הגדרות חיתוך — אורך מוט, מסור, קצוות ושאריות" },
  },
  { key: "rfq", label: "בקשות לספק", icon: Truck, group: "כללי" },
  { key: "catalog", label: "קטלוג", icon: Boxes, hint: "פרופילים, תוספות וחברות" },
  { key: "costCatalog", label: "מחירון ייצור", icon: ReceiptText, hint: "עלויות עבודה, תריסים, רשתות ותבניות (פנימי)" },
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
  onOpenSettings,
}: {
  tab: AppTab;
  onNavigate: (tab: AppTab) => void;
  /** Opens the settings of an order / cutting page. */
  onOpenSettings?: (kind: OrderKind) => void;
  onNewQuote: () => void;
  customerCount: number;
  quoteCount: number;
}) {
  const item = (entry: NavEntry, compact = false) => {
    const Icon = entry.icon;
    const active = tab === entry.key;
    const settings = !compact && onOpenSettings ? entry.settings : undefined;
    const button = (
      <button
        key={entry.key}
        type="button"
        aria-current={active ? "page" : undefined}
        title={entry.hint}
        onClick={() => onNavigate(entry.key)}
        className={`nav-item ${active ? "nav-item-active" : ""} ${compact ? "shrink-0" : "w-full"} ${settings ? "pe-9" : ""}`}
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
    if (!settings) return button;
    return (
      <div key={entry.key} className="relative">
        {button}
        <button
          type="button"
          className="absolute end-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:text-sky-700 hover:bg-sky-100/80 focus-visible:text-sky-700"
          title={settings.label}
          aria-label={settings.label}
          onClick={() => onOpenSettings?.(settings.kind)}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    );
  };

  const devBuild = useIsDevBuild();
  return (
    <>
      {/* Wide screens: side menu */}
      <aside className="app-sidebar hidden lg:flex" aria-label="ניווט ראשי">
        <div className="app-sidebar-brand shrink-0 flex items-center gap-2 px-2 pb-4 mb-2 border-b border-slate-200">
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
        <button type="button" className="btn btn-primary w-full justify-center mb-3 shrink-0" onClick={onNewQuote}>
          <FilePlus2 className="w-4 h-4" aria-hidden />
          הצעה חדשה
        </button>
        {/* The menu scrolls on short windows; the header and הגדרות stay in place. */}
        <nav className="app-sidebar-nav grid content-start gap-1 flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-1 px-1">
          {MAIN_NAV.map((entry) =>
            entry.group ? (
              <div key={entry.key} className="grid gap-1">
                <div className="px-2 pt-3 pb-0.5 text-[11px] font-semibold text-slate-400">{entry.group}</div>
                {item(entry)}
              </div>
            ) : (
              item(entry)
            )
          )}
        </nav>
        <div className="shrink-0 pt-2 mt-1 border-t border-slate-200">{item(SETTINGS_NAV)}</div>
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
