// The green "send to the supplier on WhatsApp" button of the order pages. With the supplier's phone it opens that
// chat; without one it shares the PDF. The tooltip tells which, and where to add the phone.
import { MessageCircle } from "lucide-react";

export function WhatsappButton({
  onClick,
  phone,
  setupHint,
  disabled,
  small,
  label = "וואטסאפ לספק",
}: {
  onClick: () => void;
  /** The supplier's phone as found in the settings; empty = not set yet. */
  phone?: string;
  /** Where the phone is added, shown when there is none. */
  setupHint: string;
  disabled?: boolean;
  small?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      className={`btn bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 ${small ? "py-1 text-xs" : ""}`}
      onClick={onClick}
      disabled={disabled}
      title={
        phone?.trim()
          ? `שליחת ה-PDF בוואטסאפ ל-${phone.trim()}`
          : `שיתוף ה-PDF (וואטסאפ או כל אפליקציה). לשליחה ישר לספק — מוסיפים טלפון ב${setupHint}`
      }
    >
      <MessageCircle className={small ? "w-3.5 h-3.5" : "w-4 h-4"} aria-hidden />
      {label}
    </button>
  );
}
