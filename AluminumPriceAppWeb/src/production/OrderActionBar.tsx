// The actions of a job section (settings, Excel, PDF, print, WhatsApp), pinned to the top while the page scrolls. Every
// section uses this one bar, so the same action is always in the same place: settings at the start; then Excel, PDF with
// prices, print, PDF and WhatsApp at the end. Where the bar is narrow (phones) the lesser ones move into "⋯".
// Adding a piece is not here: it is the + of the bar at the bottom (JobBottomBar).
// Render it as the first child of a tall flex column: a sticky element only stays within its parent.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronDown, FileDown, FileSpreadsheet, MessageCircle, MoreHorizontal, Plus, Printer, Settings2 } from "lucide-react";

/** `choices`: the action asks which one first (e.g. which supplier) in a small menu. */
export type BarAction = {
  onClick?: () => void;
  choices?: { label: string; onClick: () => void }[];
  label?: string;
  /** Text on a narrow bar. */
  shortLabel?: string;
  icon?: ReactNode;
  title?: string;
  disabled?: boolean;
};

export type OrderActionBarProps = {
  title: string;
  /** The prices and data this section is calculated from. */
  settings?: BarAction;
  add?: BarAction;
  /** One more main action next to add (save, refresh…). */
  extra?: BarAction;
  excel?: BarAction;
  pricedPdf?: BarAction;
  print?: BarAction;
  pdf?: BarAction;
  /** Sends the supplier PDF. `phone`: the supplier's, empty = the PDF is shared; `setupHint`: where the phone is set. */
  whatsapp?: BarAction & { phone?: string; setupHint: string };
};

const WHATSAPP_CLASS = "bg-emerald-600 text-white hover:bg-emerald-700";

export function OrderActionBar({ title, settings, add, extra, excel, pricedPdf, print, pdf, whatsapp }: OrderActionBarProps) {
  const icon = "w-4 h-4 shrink-0";
  const gear: BarAction[] = settings ? [{ label: "הגדרות", icon: <Settings2 className={icon} aria-hidden />, ...settings }] : [];
  const secondary: BarAction[] = [
    ...(excel ? [{ label: "Excel", icon: <FileSpreadsheet className={icon} aria-hidden />, ...excel }] : []),
    ...(pricedPdf ? [{ label: "PDF עם מחירים", icon: <FileDown className={icon} aria-hidden />, title: "עותק פנימי עם מחירים", ...pricedPdf }] : []),
    ...(print ? [{ label: "הדפסה", icon: <Printer className={icon} aria-hidden />, ...print }] : []),
  ];
  return (
    <div
      className="order-action-bar @container sticky z-30 w-full min-w-0 rounded-xl border border-slate-200 bg-white/95 px-2 sm:px-3 py-2 shadow-sm backdrop-blur"
      role="toolbar"
      aria-label={`פעולות — ${title}`}
      data-testid="order-action-bar"
    >
      <div className="flex items-center gap-1.5">
        {add && <ActionButton action={{ label: "הוספה", icon: <Plus className={icon} aria-hidden />, ...add }} className="btn-primary" />}
        {extra && <ActionButton action={extra} className={add ? "btn-secondary" : "btn-primary"} />}
        <span className="min-w-0 truncate px-1 text-sm font-semibold text-slate-600">{title}</span>
        <span className="flex-1" />
        {gear.map((a) => (
          <span key={a.label} className="hidden @[760px]:block">
            <ActionButton action={a} className="btn-ghost" />
          </span>
        ))}
        {secondary.map((a) => (
          <span key={a.label} className="hidden @[760px]:block">
            <ActionButton action={a} className="btn-ghost" />
          </span>
        ))}
        {pdf && <ActionButton action={{ label: "PDF לספק", shortLabel: "PDF", icon: <FileDown className={icon} aria-hidden />, ...pdf }} className="btn-secondary" />}
        {whatsapp && (
          <ActionButton
            action={{
              label: "וואטסאפ לספק",
              shortLabel: "וואטסאפ",
              icon: <MessageCircle className={icon} aria-hidden />,
              title: whatsapp.choices
                ? "שליחת ה-PDF בוואטסאפ — בוחרים ספק"
                : whatsapp.phone?.trim()
                ? `שליחת ה-PDF בוואטסאפ ל-${whatsapp.phone.trim()}`
                : `שיתוף ה-PDF (וואטסאפ או כל אפליקציה). לשליחה ישר לספק — מוסיפים טלפון ב${whatsapp.setupHint}`,
              ...whatsapp,
            }}
            className={WHATSAPP_CLASS}
          />
        )}
        {gear.length + secondary.length > 0 && (
          <span className="@[760px]:hidden">
            <MoreMenu actions={[...secondary, ...gear]} />
          </span>
        )}
      </div>
    </div>
  );
}

function ActionButton({ action, className }: { action: BarAction; className: string }) {
  const menu = useMenu();
  const { label = "", shortLabel, icon, title, disabled, choices } = action;
  return (
    <div className="relative" ref={menu.ref}>
      <button
        type="button"
        className={`btn px-2.5 @[760px]:px-3.5 disabled:opacity-50 ${className}`}
        onClick={choices ? menu.toggle : action.onClick}
        disabled={disabled}
        title={title}
        aria-label={label}
        aria-haspopup={choices ? "menu" : undefined}
        aria-expanded={choices ? menu.open : undefined}
      >
        {icon}
        {shortLabel ? (
          <>
            <span className="@[760px]:hidden">{shortLabel}</span>
            <span className="hidden @[760px]:inline">{label}</span>
          </>
        ) : (
          label
        )}
        {choices && <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden />}
      </button>
      {choices && menu.open && <MenuList items={choices.map((c) => ({ ...c, disabled: false }))} onDone={menu.close} />}
    </div>
  );
}

function MoreMenu({ actions }: { actions: BarAction[] }) {
  const menu = useMenu();
  const items = actions.flatMap((a) =>
    a.choices
      ? a.choices.map((c) => ({ label: `${a.label} — ${c.label}`, icon: a.icon, onClick: c.onClick, disabled: !!a.disabled }))
      : [{ label: a.label ?? "", icon: a.icon, onClick: () => a.onClick?.(), disabled: !!a.disabled }]
  );
  return (
    <div className="relative" ref={menu.ref}>
      <button type="button" className="btn btn-ghost px-2" onClick={menu.toggle} aria-label="עוד פעולות" title="עוד פעולות" aria-haspopup="menu" aria-expanded={menu.open}>
        <MoreHorizontal className="w-5 h-5" aria-hidden />
      </button>
      {menu.open && <MenuList items={items} onDone={menu.close} />}
    </div>
  );
}

function MenuList({ items, onDone }: { items: { label: string; icon?: ReactNode; onClick: () => void; disabled: boolean }[]; onDone: () => void }) {
  return (
    <div role="menu" className="absolute end-0 top-full z-40 mt-1 grid min-w-[11rem] rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
      {items.map((x) => (
        <button
          key={x.label}
          type="button"
          role="menuitem"
          disabled={x.disabled}
          className="flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-start text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          onClick={() => {
            onDone();
            x.onClick();
          }}
        >
          {x.icon}
          {x.label}
        </button>
      ))}
    </div>
  );
}

/** Open / closed, closing on a press outside or Escape. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return { open, ref, toggle: () => setOpen((o) => !o), close: () => setOpen(false) };
}

/**
 * Keeps a CSS variable on <html> equal to an element's height (0 while it is hidden or gone), so the bar sticks
 * below whatever is already pinned above it: the phone's top bar, or the title bar of a job opened on its own.
 */
export function useHeightVar(ref: RefObject<HTMLElement | null>, name: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty(name, `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty(name);
    };
  }, [ref, name]);
}

/** After adding a row at the end of a long list: bring the last match into view. */
export function scrollToLast(selector: string) {
  setTimeout(() => [...document.querySelectorAll(selector)].at(-1)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
}
