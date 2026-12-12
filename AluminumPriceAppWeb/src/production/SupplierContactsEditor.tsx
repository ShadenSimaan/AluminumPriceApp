// The supplier list in an order's settings: one card per supplier (name, contact person, phone for WhatsApp, email,
// address / notes), plus one-click adding of supplier names the orders already use.
import { MessageCircle, Plus, Trash2 } from "lucide-react";
import type { GlassSupplierContact } from "./types";
import { TextField } from "./ui";
import { normalizeWhatsappPhone } from "../share/whatsapp";

export function SupplierContactsEditor<T extends GlassSupplierContact>({
  suppliers,
  onChange,
  makeNew,
  addLabel,
  nameLabel = "שם הספק",
  suggestions = [],
  emptyText = "עדיין לא הוגדרו ספקים.",
}: {
  suppliers: T[];
  onChange: (list: T[]) => void;
  makeNew: (name?: string) => T;
  addLabel: string;
  nameLabel?: string;
  /** Names the orders use that are not listed yet — added with one click. */
  suggestions?: string[];
  emptyText?: string;
}) {
  const update = (id: string, patch: Partial<T>) => onChange(suppliers.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const field = "w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm";
  return (
    <div className="grid gap-3">
      {suppliers.length === 0 && <div className="text-sm text-slate-500">{emptyText}</div>}
      <div className="grid gap-2">
        {suppliers.map((s) => {
          const wa = normalizeWhatsappPhone(s.phone);
          return (
            <div key={s.id} className="rounded-xl border border-slate-200 bg-white p-3 grid gap-2">
              <div className="flex items-center gap-2">
                <TextField className={`${field} font-semibold flex-1`} value={s.name} onCommit={(name) => update(s.id, { name } as Partial<T>)} placeholder={nameLabel} ariaLabel={nameLabel} />
                {s.phone.trim() && (
                  <span className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${wa ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`} title={wa ? "ההזמנות יישלחו למספר הזה בוואטסאפ" : "המספר לא נראה תקין"}>
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden />
                    {wa ? "וואטסאפ" : "מספר לא תקין"}
                  </span>
                )}
                <button type="button" className="btn btn-ghost px-2 text-rose-600 shrink-0" aria-label="מחיקת ספק" title="מחיקה" onClick={() => onChange(suppliers.filter((x) => x.id !== s.id))}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                <label className="grid gap-0.5 text-xs text-slate-500">
                  טלפון / וואטסאפ
                  <TextField className={`${field} text-end`} value={s.phone} onCommit={(phone) => update(s.id, { phone: phone.trim() } as Partial<T>)} placeholder="050-0000000" />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  איש קשר
                  <TextField className={field} value={s.contact} onCommit={(contact) => update(s.id, { contact } as Partial<T>)} />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  דוא״ל
                  <TextField className={`${field} text-end`} value={s.email} onCommit={(email) => update(s.id, { email: email.trim() } as Partial<T>)} />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  כתובת / הערות
                  <TextField className={field} value={s.address} onCommit={(address) => update(s.id, { address } as Partial<T>)} />
                </label>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => onChange([...suppliers, makeNew()])}>
          <Plus className="w-4 h-4" aria-hidden />
          {addLabel}
        </button>
        {suggestions.map((name) => (
          <button key={name} type="button" className="btn btn-ghost text-sky-800" onClick={() => onChange([...suppliers, makeNew(name)])} title="ספק שמופיע בהזמנות ועוד לא ברשימה">
            <Plus className="w-4 h-4" aria-hidden />
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
