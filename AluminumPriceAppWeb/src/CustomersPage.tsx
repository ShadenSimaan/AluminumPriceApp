// FILE: src/CustomersPage.tsx
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Copy, FolderOpen, MoreVertical, Search, Trash2, Upload, UserPlus } from "lucide-react";
import type { Customer, Quote } from "./types";
import { quoteStatus } from "./quote/status";
import { customerInitials } from "./pages/customerUi";
import type { DraftRow } from "./customers/customerImport";

const CustomerImportDialog = React.lazy(() => import("./customers/CustomerImportDialog"));

const fmtCurrency = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const fmtDate = new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" });

type CustomersPageProps = {
  customers: Customer[];
  quotes: Quote[];
  /** Opens the customer's card (כרטיס לקוח) — the starting point for everything about them. */
  onOpenCustomer: (customerId: string) => void;
  onNewCustomer: () => void;
  onOpenPdfFolder?: () => void;
  onDeleteCustomer: (customerId: string) => void;
  onDuplicateCustomer: (customerId: string) => void;
  onImportCustomers: (rows: DraftRow[]) => void;
  /** Shown inside the documents page (no own card and title). */
  embedded?: boolean;
};

type Filter = "all" | "approved" | "open" | "none";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "הכל" },
  { key: "approved", label: "עם עבודה מאושרת" },
  { key: "open", label: "הצעה פתוחה" },
  { key: "none", label: "בלי הצעה" },
];

/** Home screen: every customer, newest activity first. Choosing one opens their card. */
const CustomersPage: React.FC<CustomersPageProps> = ({
  customers,
  quotes,
  onOpenCustomer,
  onNewCustomer,
  onOpenPdfFolder,
  onDeleteCustomer,
  onDuplicateCustomer,
  onImportCustomers,
  embedded = false,
}) => {
  const [importOpen, setImportOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const quotesByCustomer = useMemo(() => {
    const grouped: Record<string, Quote[]> = {};
    for (const q of quotes) (grouped[q.customerId] ||= []).push(q);
    for (const id in grouped) grouped[id] = [...grouped[id]].sort((a, b) => b.date - a.date);
    return grouped;
  }, [quotes]);

  const [search, setSearch] = useState("");
  const sortedCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...customers]
      .filter((c) => !q || [c.name, c.phone, c.email, c.notes].filter(Boolean).join(" ").toLowerCase().includes(q))
      .filter((c) => {
        const list = quotesByCustomer[c.id] ?? [];
        if (filter === "approved") return list.some((x) => quoteStatus(x) === "approved");
        if (filter === "open") return list.some((x) => quoteStatus(x) === "draft" || quoteStatus(x) === "sent");
        if (filter === "none") return list.length === 0;
        return true;
      })
      .sort((a, b) => (quotesByCustomer[b.id]?.[0]?.date ?? b.createdAt ?? 0) - (quotesByCustomer[a.id]?.[0]?.date ?? a.createdAt ?? 0));
  }, [customers, quotesByCustomer, search, filter]);

  return (
    <section className="grid gap-4 min-w-0 w-full max-w-full">
      <div className={embedded ? "grid gap-3" : "card p-4 sm:p-5 grid gap-4"}>
        {!embedded && (
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">לקוחות</h1>
            <p className="text-sm text-slate-500 mt-0.5">בוחרים לקוח — ומשם הצעות המחיר, הייצור וכל ההזמנות שלו</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-0 basis-full sm:basis-[14rem]">
            <Search className="absolute top-1/2 -translate-y-1/2 start-3 h-5 w-5 text-slate-400 pointer-events-none" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="חיפוש לפי שם, טלפון או אימייל"
              aria-label="חיפוש לקוח"
              className="w-full rounded-xl border border-slate-300 bg-white ps-10 pe-3 py-2.5 text-base"
            />
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            <button type="button" className="btn btn-primary flex-1 sm:flex-none justify-center py-2.5" onClick={onNewCustomer}>
              <UserPlus className="h-4 w-4 shrink-0" aria-hidden />
              לקוח חדש
            </button>
            <button type="button" className="btn btn-secondary shrink-0" onClick={() => setImportOpen(true)} title="ייבוא לקוחות מקובץ CSV / Excel / אנשי קשר">
              <Upload className="h-4 w-4 shrink-0" aria-hidden />
              <span className="hidden sm:inline">ייבוא</span>
            </button>
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5" role="tablist" aria-label="סינון לקוחות">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${filter === f.key ? "border-sky-600 bg-sky-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {importOpen && (
          <React.Suspense fallback={null}>
            <CustomerImportDialog
              customers={customers}
              onClose={() => setImportOpen(false)}
              onImport={(rows) => {
                onImportCustomers(rows);
                setImportOpen(false);
              }}
            />
          </React.Suspense>
        )}
      </div>

      {sortedCustomers.length === 0 ? (
        <div className="card p-8 text-center grid gap-3 justify-items-center">
          <div className="text-slate-500">{search.trim() || filter !== "all" ? "אין לקוחות שמתאימים לחיפוש" : "אין לקוחות עדיין"}</div>
          {!search.trim() && filter === "all" && (
            <button type="button" className="btn btn-primary" onClick={onNewCustomer}>
              <UserPlus className="h-4 w-4" aria-hidden />
              הוספת הלקוח הראשון
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
          {sortedCustomers.map((c) => {
            const list = quotesByCustomer[c.id] ?? [];
            const last = list[0];
            const approved = list.filter((x) => quoteStatus(x) === "approved").length;
            return (
              <li key={c.id} className="card relative flex items-stretch hover:ring-2 hover:ring-sky-200 transition">
                <button type="button" className="flex-1 min-w-0 flex items-center gap-3 p-4 text-start" onClick={() => onOpenCustomer(c.id)}>
                  <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-sky-100 text-sky-800 font-bold shrink-0" aria-hidden>
                    {customerInitials(c.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900 truncate">{c.name}</span>
                    {c.phone && (
                      <span className="block text-sm text-slate-500 text-right" dir="ltr">
                        {c.phone}
                      </span>
                    )}
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      {list.length ? (
                        <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">{list.length === 1 ? "מסמך אחד" : `${list.length} מסמכים`}</span>
                      ) : (
                        <span className="rounded-full bg-slate-100 text-slate-400 px-2 py-0.5">אין הצעה</span>
                      )}
                      {approved > 0 && <span className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5">{approved} מאושרות</span>}
                      {last && (
                        <span className="text-slate-500">
                          {fmtDate.format(new Date(last.date))} · {fmtCurrency.format(last.totals?.grand ?? 0)}
                        </span>
                      )}
                    </span>
                  </span>
                  <ChevronLeft className="w-5 h-5 text-slate-300 shrink-0" aria-hidden />
                </button>
                <div className="p-2 ps-0 flex items-start">
                  <CustomerRowActions onOpenPdfFolder={onOpenPdfFolder} onDuplicate={() => onDuplicateCustomer(c.id)} onDelete={() => onDeleteCustomer(c.id)} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default CustomersPage;

type CustomerRowActionsProps = {
  onOpenPdfFolder?: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

function CustomerRowActions({ onOpenPdfFolder, onDuplicate, onDelete }: CustomerRowActionsProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  const closeMenu = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setMenuPos(null);
      return;
    }
    const updatePos = () => {
      const rect = triggerRef.current!.getBoundingClientRect();
      const menuWidth = 200;
      const gap = 6;
      // Align to the end of the trigger
      let left = rect.right - menuWidth;
      left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));
      let top = rect.bottom + gap;
      const estimatedHeight = onOpenPdfFolder ? 140 : 100;
      if (top + estimatedHeight > window.innerHeight - 8) {
        top = Math.max(8, rect.top - estimatedHeight - gap);
      }
      setMenuPos({ top, left });
    };
    updatePos();
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [open, onOpenPdfFolder]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const menu =
    open && menuPos
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="fixed z-[100] min-w-[12.5rem] overflow-hidden rounded-xl border border-slate-200/90 bg-white py-1 shadow-lg shadow-slate-900/10 ring-1 ring-black/[0.04]"
            style={{ top: menuPos.top, left: menuPos.left }}
            onClick={(e) => e.stopPropagation()}
          >
            {onOpenPdfFolder && (
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-50 text-right"
                onClick={() => {
                  onOpenPdfFolder();
                  closeMenu();
                }}
              >
                <FolderOpen className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                תיקיית PDF
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-50 text-right"
              title="לקוח חדש עם אותם פרטי קשר והעתקת כל ההצעות השמורות ללקוח המקורי"
              onClick={() => {
                onDuplicate();
                closeMenu();
              }}
            >
              <Copy className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
              שכפול לקוח
            </button>
            <div className="my-0.5 h-px bg-slate-100" />
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 px-3 py-2.5 text-sm text-red-600 hover:bg-red-50 text-right"
              onClick={() => {
                onDelete();
                closeMenu();
              }}
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
              מחיקה
            </button>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="flex items-center justify-end gap-1.5 flex-nowrap shrink-0">
      <button
        ref={triggerRef}
        type="button"
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900 transition-colors"
        aria-label="עוד פעולות"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <MoreVertical className="h-4 w-4" aria-hidden />
      </button>
      {menu}
    </div>
  );
}
