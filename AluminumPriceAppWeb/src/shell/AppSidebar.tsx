import { useEffect, useState } from "react";
import {
  Boxes,
  ChevronDown,
  Factory,
  FilePlus2,
  FileText,
  Files,
  Hammer,
  Layers,
  Menu,
  Package,
  Scissors,
  Settings,
  SquareDashed,
  Truck,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import type { ComponentType } from "react";
import CompanyLogo from "../brand/CompanyLogo";
import type { AppState } from "../types";
import { useIsDevBuild } from "./devBuild";
import { customerInitials } from "../pages/customerUi";
import { CloudBadge } from "../cloud/CloudDialog";
import type { CloudSync } from "../cloud/useCloudSync";

export type AppTab = AppState["ui"]["tab"];

type NavEntry = {
  key: AppTab;
  label: string;
  icon: ComponentType<{ className?: string }>;
  hint?: string;
  /** Pages reached from this entry (shown as part of it in the menu). */
  also?: AppTab[];
};

/** Daily work: customers first, then documents. */
const MAIN_NAV: NavEntry[] = [
  { key: "customers", label: "לקוחות", icon: Users, hint: "בוחרים לקוח ומשם כל ההצעות וההזמנות שלו" },
  { key: "quote", label: "המסמך הפתוח", icon: FileText, hint: "ההצעה או החשבון שעובדים עליו כעת" },
  { key: "quotes", label: "מסמכים", icon: Files, hint: "כל ההצעות והחשבונות — סיכום החודש, מעקב אחרי לקוחות וחיפוש", also: ["dashboard"] },
];

/**
 * Production and the supplier orders across all customers (each customer's card opens the same pages for their jobs).
 * Every order page has its own settings button; the production price list opens from ייצור ועלויות.
 */
const ORDERS_NAV: NavEntry[] = [
  { key: "production", label: "ייצור ועלויות", icon: Factory, hint: "פריטים ותבניות, עלויות ורווחיות, ומחירון הייצור", also: ["costCatalog"] },
  { key: "glassOrders", label: "זכוכית", icon: Layers, hint: "הזמנת זכוכית — ההגדרות בתוך הדף" },
  { key: "profileOrders", label: "פרופילים", icon: Package, hint: "הזמנת פרופילים — ההגדרות בתוך הדף" },
  { key: "hardwareOrders", label: "פרזול ואביזרים", icon: Hammer, hint: "הזמנת פרזול — ההגדרות בתוך הדף" },
  { key: "motorOrders", label: "מנועים", icon: Zap, hint: "הזמנת מנועים — המחירון בתוך הדף" },
  { key: "preframeOrders", label: "פריקסטים", icon: SquareDashed, hint: "מסגרות לפתח לפני התקנת החלון — רוחב × גובה" },
  { key: "cuttingJobs", label: "חיתוך פרופילים", icon: Scissors, hint: "רשימות חיתוך — ההגדרות בתוך הדף" },
];

const TOOLS_NAV: NavEntry[] = [
  { key: "catalog", label: "קטלוג ומחירון מכירה", icon: Boxes, hint: "פרופילים ומחיר למ״ר, תוספות, חברות — ובדיקת מחירי שוק לכל פרופיל" },
  { key: "rfq", label: "בקשות לספק", icon: Truck },
];
const SETTINGS_NAV: NavEntry = { key: "settings", label: "הגדרות", icon: Settings };

/** Bottom bar on phones: the four daily places + "more". */
const MOBILE_TABS: NavEntry[] = [
  { key: "customers", label: "לקוחות", icon: Users, also: ["customer"] },
  { key: "quote", label: "המסמך", icon: FileText },
  { key: "quotes", label: "מסמכים", icon: Files, also: ["dashboard"] },
  { key: "production", label: "ייצור", icon: Factory, also: ["costCatalog", "glassOrders", "profileOrders", "hardwareOrders", "motorOrders", "preframeOrders", "cuttingJobs"] },
];

/** Pages without their own menu entry still get a title in the top bar. */
const PAGE_TITLES: Partial<Record<AppTab, string>> = { customer: "כרטיס לקוח", costCatalog: "מחירון ייצור", dashboard: "מסמכים" };

const ALL_NAV = [...MAIN_NAV, ...ORDERS_NAV, ...TOOLS_NAV, SETTINGS_NAV];

const isActive = (entry: NavEntry, tab: AppTab) => tab === entry.key || Boolean(entry.also?.includes(tab));

export function tabLabel(tab: AppTab): string {
  return PAGE_TITLES[tab] ?? ALL_NAV.find((e) => e.key === tab)?.label ?? "";
}

/**
 * App navigation. Wide screens: a side menu (customers and documents first, the order pages of all customers in a
 * group that opens on demand, then tools and settings). Phones: a slim top bar and a bottom tab bar with "עוד" for
 * everything else.
 */
export default function AppSidebar({
  tab,
  onNavigate,
  onNewQuote,
  onNewCustomer,
  customer,
  onOpenCustomer,
  customerCount,
  quoteCount,
  cloud,
  onOpenCloud,
}: {
  tab: AppTab;
  onNavigate: (tab: AppTab) => void;
  onNewQuote: () => void;
  onNewCustomer: () => void;
  /** The customer being worked on (their card is one click away). */
  customer?: { id: string; name: string };
  onOpenCustomer: (id: string) => void;
  customerCount: number;
  quoteCount: number;
  /** Cloud sync state (hidden when the cloud is not set up). */
  cloud?: CloudSync;
  onOpenCloud?: () => void;
}) {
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
  const ordersActive = ORDERS_NAV.some((e) => isActive(e, tab));
  const [ordersOpen, setOrdersOpen] = useState(ordersActive);
  useEffect(() => {
    if (ordersActive) setOrdersOpen(true);
  }, [ordersActive]);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheetOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const go = (key: AppTab) => {
    setSheetOpen(false);
    onNavigate(key);
  };

  const item = (entry: NavEntry) => {
    const Icon = entry.icon;
    const active = isActive(entry, tab);
    const count = entry.key === "customers" ? customerCount : entry.key === "quotes" ? quoteCount : 0;
    return (
      <button
        key={entry.key}
        type="button"
        aria-current={active ? "page" : undefined}
        title={entry.hint}
        onClick={() => go(entry.key)}
        className={`nav-item w-full ${active ? "nav-item-active" : ""}`}
      >
        <Icon className="w-[1.1rem] h-[1.1rem] shrink-0" />
        <span className="truncate">{entry.label}</span>
        {count > 0 && <span className="ms-auto text-xs rounded-full bg-slate-200/70 text-slate-600 px-1.5">{count}</span>}
      </button>
    );
  };

  /** The customer being worked on, right under לקוחות: one click to their card. */
  const customerItem = customer && (
    <button
      key="current-customer"
      type="button"
      onClick={() => {
        setSheetOpen(false);
        onOpenCustomer(customer.id);
      }}
      aria-current={tab === "customer" ? "page" : undefined}
      className={`nav-item w-full ps-6 ${tab === "customer" ? "nav-item-active" : ""}`}
      title="כרטיס הלקוח: הצעות, ייצור וכל ההזמנות"
    >
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-sky-600 text-white text-[10px] font-bold shrink-0">{customerInitials(customer.name)}</span>
      <span className="truncate">{customer.name}</span>
    </button>
  );

  const groupTitle = (text: string) => <div className="px-2 pt-3 pb-0.5 text-[11px] font-semibold text-slate-400">{text}</div>;

  const navBody = (
    <>
      {MAIN_NAV.map((entry) => (entry.key === "customers" ? [item(entry), customerItem] : item(entry)))}
      <button
        type="button"
        className="flex items-center justify-between w-full px-2 pt-3 pb-1 text-[11px] font-semibold text-slate-400 hover:text-slate-600"
        onClick={() => setOrdersOpen((o) => !o)}
        aria-expanded={ordersOpen}
      >
        ייצור והזמנות — כל הלקוחות
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${ordersOpen ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {ordersOpen && ORDERS_NAV.map(item)}
      {groupTitle("כלים")}
      {TOOLS_NAV.map(item)}
    </>
  );

  const devBuild = useIsDevBuild();
  const devBadge = devBuild && (
    <div className="mt-1 inline-block rounded bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 text-[11px] font-semibold" title="גרסת פיתוח — עובדת על עותק של הנתונים. הנתונים המקוריים לא משתנים.">
      גרסת פיתוח · נתוני ניסיון
    </div>
  );

  return (
    <>
      {/* Wide screens: side menu */}
      <aside className="app-sidebar hidden lg:flex" aria-label="ניווט ראשי">
        <div className="app-sidebar-brand shrink-0 flex items-center gap-2 px-2 pb-4 mb-2 border-b border-slate-200">
          <CompanyLogo size="header" />
          <div className="min-w-0">
            <div className="font-bold leading-tight">אלום סמעאן סאמי</div>
            <div className="text-xs text-slate-500">הצעות מחיר לאלומיניום</div>
            {devBadge}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 mb-2 shrink-0">
          <button type="button" className="btn btn-primary justify-center px-2" onClick={onNewQuote}>
            <FilePlus2 className="w-4 h-4" aria-hidden />
            הצעה
          </button>
          <button type="button" className="btn btn-secondary justify-center px-2" onClick={onNewCustomer}>
            <UserPlus className="w-4 h-4" aria-hidden />
            לקוח
          </button>
        </div>
        {/* The menu scrolls on short windows; the header and הגדרות stay in place. */}
        <nav className="app-sidebar-nav grid content-start gap-1 flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-1 px-1">{navBody}</nav>
        <div className="shrink-0 pt-2 mt-1 border-t border-slate-200 grid gap-1">
          {cloudBadge(false)}
          {item(SETTINGS_NAV)}
        </div>
      </aside>

      {/* Phones and tablets: slim top bar */}
      <header className="lg:hidden sticky top-0 z-40 w-full bg-white/95 backdrop-blur border-b border-slate-200 px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2">
        <div className="flex items-center gap-2">
          <CompanyLogo size="header" />
          <div className="flex-1 min-w-0">
            <div className="font-bold truncate leading-tight">{tabLabel(tab) || "אלום סמעאן סאמי"}</div>
            {customer && tab !== "customers" && (
              <button type="button" className="block text-xs text-sky-700 truncate max-w-full" onClick={() => onOpenCustomer(customer.id)}>
                {customer.name}
              </button>
            )}
          </div>
          {cloudBadge(true)}
          <button type="button" className="btn btn-primary px-3" onClick={onNewQuote} aria-label="הצעה חדשה">
            <FilePlus2 className="w-4 h-4" aria-hidden />
            <span className="hidden sm:inline">הצעה חדשה</span>
          </button>
        </div>
      </header>

      {/* Phones and tablets: bottom tab bar */}
      <nav className="mobile-tabbar lg:hidden" aria-label="ניווט ראשי">
        {MOBILE_TABS.map(({ key, label, icon: Icon, also }) => {
          const active = isActive({ key, label, icon: Icon, also }, tab);
          return (
            <button key={key} type="button" className={`mobile-tab ${active ? "mobile-tab-active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => go(key)}>
              <Icon className="w-5 h-5" aria-hidden />
              <span>{label}</span>
            </button>
          );
        })}
        <button type="button" className={`mobile-tab ${sheetOpen ? "mobile-tab-active" : ""}`} onClick={() => setSheetOpen(true)} aria-expanded={sheetOpen}>
          <Menu className="w-5 h-5" aria-hidden />
          <span>עוד</span>
        </button>
      </nav>

      {/* Phones and tablets: "more" sheet with the whole menu */}
      {sheetOpen && (
        <div className="lg:hidden fixed inset-0 z-[55] bg-slate-900/50 flex items-end" onClick={() => setSheetOpen(false)}>
          <div
            className="w-full max-h-[85dvh] overflow-y-auto bg-white rounded-t-3xl shadow-xl px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="תפריט"
          >
            <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-slate-200" aria-hidden />
            <div className="flex items-center justify-between px-1 pb-2">
              <div>
                <div className="font-bold">תפריט</div>
                {devBadge}
              </div>
              <button type="button" className="btn btn-ghost px-2" onClick={() => setSheetOpen(false)} aria-label="סגירה">
                <X className="w-5 h-5" aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <button type="button" className="btn btn-primary justify-center py-2.5" onClick={() => (setSheetOpen(false), onNewQuote())}>
                <FilePlus2 className="w-4 h-4" aria-hidden />
                הצעה חדשה
              </button>
              <button type="button" className="btn btn-secondary justify-center py-2.5" onClick={() => (setSheetOpen(false), onNewCustomer())}>
                <UserPlus className="w-4 h-4" aria-hidden />
                לקוח חדש
              </button>
            </div>
            <nav className="grid gap-1 mobile-sheet-nav">
              {navBody}
              <div className="pt-2 mt-1 border-t border-slate-200 grid gap-1">
                {cloudBadge(false)}
                {item(SETTINGS_NAV)}
              </div>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
