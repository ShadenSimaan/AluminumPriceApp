import { useEffect, useState } from "react";
import {
  Boxes,
  Calculator,
  ChevronDown,
  Factory,
  FilePlus2,
  Hammer,
  Layers,
  Menu,
  Package,
  Plus,
  Scissors,
  Settings,
  SquareDashed,
  Truck,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";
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

/** Daily work: customers and all their documents in one place; the open customer is listed right under it. */
const MAIN_NAV: NavEntry[] = [
  { key: "customers", label: "לקוחות", icon: Users, hint: "הלקוחות וכל ההצעות והחשבונות — סיכום החודש, מעקב וחיפוש", also: ["quotes", "dashboard"] },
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
  { key: "preframeOrders", label: "פריקסטים ומשקופי עיוור", icon: SquareDashed, hint: "פריקסטים (רוחב, גובה, סף תחתון) ומשקופי עיוור (חלון וארגז, מחובר, סף, עוגן — עם שרטוט וחתכים)" },
  { key: "cuttingJobs", label: "חיתוך פרופילים", icon: Scissors, hint: "רשימות חיתוך — ההגדרות בתוך הדף" },
];

const TOOLS_NAV: NavEntry[] = [
  { key: "catalog", label: "קטלוג ומחירון מכירה", icon: Boxes, hint: "פרופילים ומחיר למ״ר, תוספות, חברות — ובדיקת מחירי שוק לכל פרופיל" },
  { key: "rfq", label: "בקשות לספק", icon: Truck },
];
const SETTINGS_NAV: NavEntry = { key: "settings", label: "הגדרות", icon: Settings };

/** Bottom bar on phones: two places on each side of the raised "＋ new" button; "עוד" opens everything else. */
const MOBILE_TABS_START: NavEntry[] = [
  { key: "customers", label: "לקוחות", icon: Users, also: ["quotes", "dashboard", "customer", "quote"] },
  { key: "catalog", label: "קטלוג", icon: Boxes },
];
const MOBILE_TABS_END: NavEntry[] = [
  { key: "production", label: "ייצור", icon: Factory, also: ["costCatalog", "glassOrders", "profileOrders", "hardwareOrders", "motorOrders", "preframeOrders", "cuttingJobs"] },
];
/** Short names for the tiles of the "עוד" sheet. */
const TILE_LABELS: Partial<Record<AppTab, string>> = { production: "ייצור ועלויות", hardwareOrders: "פרזול", cuttingJobs: "חיתוך", preframeOrders: "פריקסטים ומשקופים", catalog: "קטלוג ומחירון", rfq: "בקשות לספק" };

/** Pages without their own menu entry still get a title in the top bar. */
const PAGE_TITLES: Partial<Record<AppTab, string>> = { customer: "כרטיס לקוח", costCatalog: "מחירון ייצור", dashboard: "לקוחות", quotes: "לקוחות", quote: "מסמך" };

/** Menu entries hidden while an EKLIEN-only customer is open (their products come ready-made). */
const EKLIEN_HIDDEN_TABS: AppTab[] = ["glassOrders", "profileOrders", "hardwareOrders", "cuttingJobs"];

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
  quoteCount,
  cloud,
  onOpenCloud,
}: {
  tab: AppTab;
  onNavigate: (tab: AppTab) => void;
  onNewQuote: () => void;
  onNewCustomer: () => void;
  /** The customer being worked on (their card is one click away). */
  customer?: { id: string; name: string; eklienOnly?: boolean };
  onOpenCustomer: (id: string) => void;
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
  /** EKLIEN-only customer: glass, profiles, hardware and cutting leave the menu (the page still opens if already on it). */
  const ordersNav = customer?.eklienOnly ? ORDERS_NAV.filter((e) => !EKLIEN_HIDDEN_TABS.includes(e.key) || e.key === tab) : ORDERS_NAV;
  const ordersActive = ORDERS_NAV.some((e) => isActive(e, tab));
  const [ordersOpen, setOrdersOpen] = useState(ordersActive);
  useEffect(() => {
    if (ordersActive) setOrdersOpen(true);
  }, [ordersActive]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  useEffect(() => {
    if (!sheetOpen && !newOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (setSheetOpen(false), setNewOpen(false));
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, newOpen]);

  const go = (key: AppTab) => {
    setSheetOpen(false);
    setNewOpen(false);
    onNavigate(key);
  };
  const tabButton = ({ key, label, icon: Icon, also }: NavEntry) => {
    const active = !sheetOpen && !newOpen && isActive({ key, label, icon: Icon, also }, tab);
    return (
      <button key={key} type="button" className={`mobile-tab ${active ? "mobile-tab-active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => go(key)}>
        <Icon className="w-5 h-5" aria-hidden />
        <span>{label}</span>
      </button>
    );
  };
  const tile = (entry: NavEntry) => {
    const Icon = entry.icon;
    const active = isActive(entry, tab);
    return (
      <button
        key={entry.key}
        type="button"
        onClick={() => go(entry.key)}
        aria-current={active ? "page" : undefined}
        className={`mobile-tile ${active ? "mobile-tile-active" : ""}`}
      >
        <Icon className="w-6 h-6" aria-hidden />
        <span>{TILE_LABELS[entry.key] ?? entry.label}</span>
      </button>
    );
  };
  const sheetFrame = (label: string, onClose: () => void, body: ReactNode) => (
    <div className="lg:hidden fixed inset-0 z-[44] bg-slate-900/50 flex items-end" onClick={onClose}>
      <div
        className="w-full max-h-[85dvh] overflow-y-auto bg-white rounded-t-3xl shadow-xl px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+var(--tabbar-h)+0.5rem)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-slate-200" aria-hidden />
        {body}
      </div>
    </div>
  );

  const item = (entry: NavEntry) => {
    const Icon = entry.icon;
    const active = isActive(entry, tab);
    const count = entry.key === "customers" ? quoteCount : 0;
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

  /** The customer being worked on, right under לקוחות: one click to their card (also lit while on their document). */
  const customerItem = customer && (
    <button
      key="current-customer"
      type="button"
      onClick={() => {
        setSheetOpen(false);
        onOpenCustomer(customer.id);
      }}
      aria-current={tab === "customer" || tab === "quote" ? "page" : undefined}
      className={`nav-item w-full ps-6 ${tab === "customer" || tab === "quote" ? "nav-item-active" : ""}`}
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
      {ordersOpen && ordersNav.map(item)}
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
        </div>
      </header>

      {/* Phones and tablets: bottom tab bar — לקוחות, קטלוג, ＋ חדש, ייצור, עוד */}
      <nav className="mobile-tabbar lg:hidden" aria-label="ניווט ראשי">
        {MOBILE_TABS_START.map(tabButton)}
        <div className="flex items-start justify-center">
          <button
            type="button"
            className={`mobile-fab ${newOpen ? "mobile-fab-open" : ""}`}
            onClick={() => (setSheetOpen(false), setNewOpen((v) => !v))}
            aria-expanded={newOpen}
            aria-label="חדש: הצעה, לקוח או בקשה לספק"
          >
            <Plus className="w-7 h-7" aria-hidden />
          </button>
        </div>
        {MOBILE_TABS_END.map(tabButton)}
        <button type="button" className={`mobile-tab ${sheetOpen ? "mobile-tab-active" : ""}`} onClick={() => (setNewOpen(false), setSheetOpen((v) => !v))} aria-expanded={sheetOpen}>
          <Menu className="w-5 h-5" aria-hidden />
          <span>עוד</span>
        </button>
      </nav>

      {/* "＋": what can be started from anywhere */}
      {newOpen &&
        sheetFrame(
          "חדש",
          () => setNewOpen(false),
          <div className="grid gap-2">
            <div className="font-bold px-1">חדש</div>
            <button type="button" className="mobile-action bg-sky-600 text-white" onClick={() => (setNewOpen(false), onNewQuote())}>
              <FilePlus2 className="w-5 h-5" aria-hidden />
              <span className="grid text-start">
                <span>הצעת מחיר חדשה</span>
                <span className="text-xs font-normal opacity-80">{customer ? `ל${customer.name}` : "ללקוח חדש או קיים"}</span>
              </span>
            </button>
            <button type="button" className="mobile-action bg-slate-100 text-slate-800" onClick={() => (setNewOpen(false), onNewCustomer())}>
              <UserPlus className="w-5 h-5" aria-hidden />
              <span className="grid text-start">
                <span>לקוח חדש</span>
                <span className="text-xs font-normal text-slate-500">שם, טלפון וכתובת</span>
              </span>
            </button>
            <button type="button" className="mobile-action bg-slate-100 text-slate-800" onClick={() => go("rfq")}>
              <Truck className="w-5 h-5" aria-hidden />
              <span className="grid text-start">
                <span>בקשת מחיר מספק</span>
                <span className="text-xs font-normal text-slate-500">שליחת רשימה לספק וקבלת הצעה</span>
              </span>
            </button>
          </div>
        )}

      {/* "עוד": every page as tiles */}
      {sheetOpen &&
        sheetFrame(
          "תפריט",
          () => setSheetOpen(false),
          <div className="grid gap-3">
            <div className="flex items-center justify-between px-1">
              <div>
                <div className="font-bold">תפריט</div>
                {devBadge}
              </div>
              <button type="button" className="btn btn-ghost px-2" onClick={() => setSheetOpen(false)} aria-label="סגירה">
                <X className="w-5 h-5" aria-hidden />
              </button>
            </div>
            {customer && (
              <button
                type="button"
                className="flex items-center gap-3 rounded-2xl border border-sky-100 bg-sky-50 px-3 py-2.5 text-start"
                onClick={() => (setSheetOpen(false), onOpenCustomer(customer.id))}
              >
                <span className="grid place-items-center w-9 h-9 rounded-full bg-sky-600 text-white text-xs font-bold shrink-0">{customerInitials(customer.name)}</span>
                <span className="grid min-w-0">
                  <span className="text-xs text-sky-700">הלקוח הפתוח</span>
                  <span className="font-semibold truncate">{customer.name}</span>
                </span>
              </button>
            )}
            <section className="grid gap-1.5">
              <div className="text-xs font-semibold text-slate-500 px-1">הזמנות לספקים</div>
              <div className="grid grid-cols-3 gap-2">{ordersNav.filter((e) => e.key !== "production").map(tile)}</div>
            </section>
            <section className="grid gap-1.5">
              <div className="text-xs font-semibold text-slate-500 px-1">כלים</div>
              <div className="grid grid-cols-3 gap-2">
                {/* לקוחות, קטלוג and ייצור are on the bar itself */}
                {[{ key: "costCatalog" as AppTab, label: "מחירון ייצור", icon: Calculator }, ...TOOLS_NAV.filter((e) => e.key !== "catalog"), SETTINGS_NAV].map(tile)}
              </div>
            </section>
            {cloudBadge(false) && <div className="pt-2 border-t border-slate-200">{cloudBadge(false)}</div>}
          </div>
        )}
    </>
  );
}
