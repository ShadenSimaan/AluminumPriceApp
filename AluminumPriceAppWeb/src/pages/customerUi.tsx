// Shared bits of the customer pages: initials avatar, WhatsApp link, and the new / edit customer dialog
// (a bottom sheet on phones, a centred dialog on wider screens).
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Customer } from "../types";
import { normalizeWhatsappPhone } from "../share/whatsapp";

export function customerInitials(name: string): string {
  const words = name.replace(/^לכבוד\s+/, "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words[0][0] + (words[1]?.[0] ?? "")).toUpperCase();
}

export function waLink(phone: string): string {
  const n = normalizeWhatsappPhone(phone);
  return `https://wa.me/${n ?? phone.replace(/\D/g, "")}`;
}

export type CustomerDraft = { name: string; phone: string; email: string; notes: string };

export function CustomerFormDialog({
  initial,
  title,
  submitLabel,
  existingNames,
  onSubmit,
  onClose,
}: {
  initial?: Partial<Customer>;
  title: string;
  submitLabel: string;
  /** Names already taken (other customers); a duplicate name is refused, since quotes find their customer by name. */
  existingNames: string[];
  onSubmit: (draft: CustomerDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<CustomerDraft>({
    name: initial?.name ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    notes: initial?.notes ?? "",
  });
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const name = draft.name.trim().replace(/^לכבוד\s+/, "");
  const duplicate = !!name && existingNames.some((n) => n.trim() === name);
  const valid = !!name && !duplicate;
  const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-xl max-h-[92dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSubmit({ ...draft, name });
        }}
      >
        <div className="sm:hidden mx-auto mt-2 h-1.5 w-12 rounded-full bg-slate-200" aria-hidden />
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="btn btn-ghost px-2" onClick={onClose} aria-label="סגירה">
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>
        <div className="grid gap-3 px-5 pb-4">
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">שם הלקוח *</span>
            <input ref={nameRef} className={field} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoComplete="off" />
            {duplicate && <span className="text-xs text-rose-600">כבר יש לקוח בשם הזה</span>}
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">טלפון</span>
            <input className={field} type="tel" dir="ltr" inputMode="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">אימייל</span>
            <input className={field} type="email" dir="ltr" inputMode="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">הערות / כתובת</span>
            <textarea className={field} rows={3} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </label>
        </div>
        <div className="flex gap-2 px-5 pb-5">
          <button type="submit" className="btn btn-primary flex-1 justify-center py-3 text-base" disabled={!valid}>
            {submitLabel}
          </button>
          <button type="button" className="btn btn-secondary py-3" onClick={onClose}>
            ביטול
          </button>
        </div>
      </form>
    </div>
  );
}
