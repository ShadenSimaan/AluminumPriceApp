import { useEffect, useRef, useState } from "react";
import { BarChart3, Boxes, Factory, FileText, Home, Menu, Plus, Settings, X } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { useHeightVar } from "../production/OrderActionBar";
import CompanyLogo from "../brand/CompanyLogo";
import type { AppState } from "../types";
import { CloudBadge } from "../cloud/CloudDialog";
import type { CloudSync } from "../cloud/useCloudSync";

export type AppTab = AppState["ui"]["tab"];

type NavEntry = {
  key: AppTab;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** The same picture as on the home screen (side menu and "עוד" sheet). */
  emoji: string;
  hint?: string;
  /** Pages that belong to this section (the entry stays lit on them). */
  also?: AppTab[];
};

/** The sections of a project under עבודות ביצוע (each is one page with the job open). */
export const PROJECT_TABS: AppTab[] = ["jobHome", "boxOrders", "shutterOrders", "production", "profileOrders", "glassOrders", "hardwareOrders", "motorOrders", "preframeOrders", "cuttingJobs", "rfq"];

/** The two working areas, then analytics. */
const MAIN_NAV: NavEntry[] = [
  { key: "customers", label: "הצעות מחיר", icon: FileText, emoji: "📝", hint: "לקוחות והצעות מחיר", also: ["customer", "quote", "quotes", "dashboard"] },
  { key: "projects", label: "עבודות ביצוע", icon: Factory, emoji: "🏗️", hint: "הצעות שאושרו: ייצור, הזמנות וחיתוך", also: PROJECT_TABS },
  { key: "analytics", label: "ניתוח נתונים", icon: BarChart3, emoji: "📊", hint: "הכנסות, עלויות ורווח" },
];
const TOOLS_NAV: NavEntry[] = [{ key: "catalog", label: "קטלוג ומחירון", icon: Boxes, emoji: "📚", hint: "פרופילים ומחיר למ״ר, תוספות וחברות" }];
const SETTINGS_NAV: NavEntry = { key: "settings", label: "הגדרות", icon: Settings, emoji: "⚙️" };
const HOME_NAV: NavEntry = { key: "home", label: "ראשי", icon: Home, emoji: "🏠", hint: "מסך הפתיחה: הצעות, עבודות וניתוח" };

/** Page names shown in the phone top bar. */
const PAGE_TITLES: Partial<Record<AppTab, string>> = {
  home: "ראשי",
  jobHome: "עבודת ביצוע",
  boxOrders: "הזמנת ארגזים",
  shutterOrders: "הזמנת תריסים",
  customer: "תיקיית לקוח",
  dashboard: "הצעות מחיר",
  quotes: "הצעות מחיר",
  quote: "הצעת מחיר",
  production: "ייצור ועלויות",
  profileOrders: "הזמנת חומר",
  glassOrders: "זכוכית",
  hardwareOrders: "פרזול ואביזרים",
  motorOrders: "מנועים",
  preframeOrders: "פריקסטים ומשקופי עיוור",
  cuttingJobs: "מידות חיתוך",
  rfq: "בקשות לספק",
};

const ALL_NAV = [HOME_NAV, ...MAIN_NAV, ...TOOLS_NAV, SETTINGS_NAV];

const isActive = (entry: NavEntry, tab: AppTab) => tab === entry.key || Boolean(entry.also?.includes(tab));

export function tabLabel(tab: AppTab): string {
  return PAGE_TITLES[tab] ?? ALL_NAV.find((e) => e.key === tab)?.label ?? "";
}

/** What the + button does on the page that is open (a new customer, a quote for this customer, a product…). */
export type AddAction = { label: string; run: () => void };

/**
 * App navigation. Wide screens: a side menu with the same choices as the home screen (picture, name and figures),
 * ראשי on top, and one + button that does what fits the open page. Phones: a slim top bar with a home button, and a
 * bottom tab bar with the same + in the middle.
 */
export default function AppSidebar({
  tab,
  onNavigate,
  addAction,
  details,
  customer,
  onOpenCustomer,
  project,
  onOpenProject,
  cloud,
  onOpenCloud,
}: {
  tab: AppTab;
  onNavigate: (tab: AppTab) => void;
  /** Unset on pages without something to add: the + is hidden. */
  addAction?: AddAction;
  /** The line under each entry, the same as on the home screen ("67 לקוחות · 68 הצעות פתוחות"). */
  details: Partial<Record<AppTab, string>>;
  /** The customer being worked on (phones: their name under the page title opens their folder). */
  customer?: { id: string; name: string };
  onOpenCustomer: (id: string) => void;
  /** The approved job open under עבודות ביצוע. */
  project?: { id: string; label: string };
  onOpenProject: (id: string) => void;
  cloud?: CloudSync;
  onOpenCloud?: () => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const topbarRef = useRef<HTMLElement>(null);
  useHeightVar(topbarRef, "--topbar-h");
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheetOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);
  const cloudBadge = (compact: boolean) =>
    cloud && onOpenCloud && cloud.status !== "off" ? (
      <CloudBadge
        sync={cloud}
        compact={compact}
        onOpen={() => {
          setSheetOpen(false);
          onOpenCloud();
        }}
      />
    ) : null;

  const go = (key: AppTab) => {
    setSheetOpen(false);
    onNavigate(key);
  };

  const item = (entry: NavEntry) => {
    const active = isActive(entry, tab);
    const detail = details[entry.key];
    return (
      <button key={entry.key} type="button" aria-current={active ? "page" : undefined} title={entry.hint} onClick={() => go(entry.key)} className={`nav-item w-full text-start ${active ? "nav-item-active" : ""}`}>
        <span className="w-7 shrink-0 text-center text-xl leading-none" aria-hidden>
          {entry.emoji}
        </span>
        <span className="grid min-w-0">
          <span className="font-semibold">{entry.label}</span>
          {detail && <span className="text-xs font-normal text-slate-500 tabular-nums">{detail}</span>}
        </span>
      </button>
    );
  };

  const tabButton = (entry: NavEntry) => {
    const Icon = entry.icon;
    const active = !sheetOpen && isActive(entry, tab);
    return (
      <button key={entry.key} type="button" className={`mobile-tab ${active ? "mobile-tab-active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => go(entry.key)}>
        <Icon className="w-5 h-5" aria-hidden />
        <span>{entry.key === "customers" ? "הצעות" : entry.key === "projects" ? "עבודות" : entry.key === "analytics" ? "ניתוח" : entry.label}</span>
      </button>
    );
  };

  const sheet = (body: ReactNode) => (
    <div className="lg:hidden fixed inset-0 z-[44] bg-slate-900/50 flex items-end" onClick={() => setSheetOpen(false)}>
      <div
        className="w-full max-h-[85dvh] overflow-y-auto bg-white rounded-t-3xl shadow-xl px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+var(--tabbar-h)+0.5rem)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="תפריט"
      >
        <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-slate-200" aria-hidden />
        {body}
      </div>
    </div>
  );

  return (
    <>
      {/* Wide screens: side menu */}
      <aside className="app-sidebar hidden lg:flex" aria-label="ניווט ראשי">
        <button type="button" onClick={() => go("home")} title="חזרה למסך הראשי" className="app-sidebar-brand shrink-0 flex items-center gap-2 px-2 pb-4 mb-2 border-b border-slate-200 text-start">
          <CompanyLogo size="header" />
          <span className="grid min-w-0">
            <span className="font-bold leading-tight">אלום סמעאן סאמי</span>
            <span className="text-xs text-slate-500">הצעות מחיר ועבודות ביצוע</span>
          </span>
        </button>
        {addAction && (
          <button type="button" className="btn btn-primary justify-center mb-2 shrink-0" onClick={addAction.run}>
            <Plus className="w-4 h-4" aria-hidden />
            {addAction.label}
          </button>
        )}
        <nav className="app-sidebar-nav grid content-start gap-1 flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-1 px-1">
          {ALL_NAV.map(item)}
        </nav>
        {cloudBadge(false) && <div className="shrink-0 pt-2 mt-1 border-t border-slate-200 grid gap-1">{cloudBadge(false)}</div>}
      </aside>

      {/* Phones and tablets: slim top bar */}
      <header ref={topbarRef} className="lg:hidden sticky top-0 z-40 w-full bg-white/95 backdrop-blur border-b border-slate-200 px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => go("home")} aria-label="מסך הפתיחה" className="shrink-0">
            <CompanyLogo size="header" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="font-bold truncate leading-tight">{tabLabel(tab) || "אלום סמעאן סאמי"}</div>
            {PROJECT_TABS.includes(tab) && project ? (
              <button type="button" className="block text-xs text-sky-700 truncate max-w-full" onClick={() => onOpenProject(project.id)}>
                {project.label}
              </button>
            ) : customer && (tab === "quote" || tab === "customer") ? (
              <button type="button" className="block text-xs text-sky-700 truncate max-w-full" onClick={() => onOpenCustomer(customer.id)}>
                {customer.name}
              </button>
            ) : null}
          </div>
          {cloudBadge(true)}
          {tab !== "home" && (
            <button type="button" className="btn btn-ghost px-2 shrink-0" onClick={() => go("home")} aria-label="חזרה למסך הראשי" title="חזרה למסך הראשי">
              <Home className="w-5 h-5" aria-hidden />
            </button>
          )}
        </div>
      </header>

      {/* Phones and tablets: bottom tab bar — הצעות, עבודות, ＋, ניתוח, עוד */}
      <nav className="mobile-tabbar lg:hidden" aria-label="ניווט ראשי">
        {tabButton(MAIN_NAV[0])}
        {tabButton(MAIN_NAV[1])}
        <div className="flex items-start justify-center">
          {addAction ? (
            <button type="button" className="mobile-fab" onClick={() => (setSheetOpen(false), addAction.run())} aria-label={addAction.label} title={addAction.label}>
              <Plus className="w-7 h-7" aria-hidden />
            </button>
          ) : (
            <span aria-hidden />
          )}
        </div>
        {tabButton(MAIN_NAV[2])}
        <button type="button" className={`mobile-tab ${sheetOpen || tab === "catalog" || tab === "settings" ? "mobile-tab-active" : ""}`} onClick={() => setSheetOpen((v) => !v)} aria-expanded={sheetOpen}>
          <Menu className="w-5 h-5" aria-hidden />
          <span>עוד</span>
        </button>
      </nav>

      {sheetOpen &&
        sheet(
          <div className="grid gap-3">
            <div className="flex items-center justify-between px-1">
              <div>
                <div className="font-bold">תפריט</div>
              </div>
              <button type="button" className="btn btn-ghost px-2" onClick={() => setSheetOpen(false)} aria-label="סגירה">
                <X className="w-5 h-5" aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[HOME_NAV, ...TOOLS_NAV, SETTINGS_NAV].map((entry) => {
                const active = isActive(entry, tab);
                return (
                  <button key={entry.key} type="button" onClick={() => go(entry.key)} aria-current={active ? "page" : undefined} className={`mobile-tile ${active ? "mobile-tile-active" : ""}`}>
                    <span className="text-2xl leading-none" aria-hidden>
                      {entry.emoji}
                    </span>
                    <span>{entry.label}</span>
                  </button>
                );
              })}
            </div>
            {cloudBadge(false) && <div className="pt-2 border-t border-slate-200">{cloudBadge(false)}</div>}
          </div>
        )}
    </>
  );
}
