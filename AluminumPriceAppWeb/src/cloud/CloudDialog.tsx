import React from "react";
import { Cloud, CloudOff, Loader2, LogOut, RefreshCw, X } from "lucide-react";
import { authErrorText, resetPassword, signIn, signOutCloud, signUp } from "./firebase";
import type { CloudStatus, CloudSync } from "./useCloudSync";

const STATUS_TEXT: Record<CloudStatus, string> = {
  off: "ענן לא מוגדר",
  signed_out: "לא מחובר לענן",
  connecting: "מתחבר לענן…",
  synced: "מסונכרן",
  syncing: "שולח לענן…",
  offline: "אין אינטרנט — יישלח כשיחזור",
  error: "שגיאת סנכרון",
};

const STATUS_TONE: Record<CloudStatus, string> = {
  off: "text-slate-400",
  signed_out: "text-amber-600",
  connecting: "text-sky-600",
  synced: "text-emerald-600",
  syncing: "text-sky-600",
  offline: "text-amber-600",
  error: "text-rose-600",
};

export function cloudStatusText(s: CloudStatus) {
  return STATUS_TEXT[s];
}

/** Small status button for the menu; opens the cloud dialog. */
export function CloudBadge({ sync, onOpen, compact = false }: { sync: CloudSync; onOpen: () => void; compact?: boolean }) {
  const Icon = sync.status === "off" || sync.status === "signed_out" || sync.status === "error" ? CloudOff : sync.status === "syncing" || sync.status === "connecting" ? RefreshCw : Cloud;
  const spin = sync.status === "syncing" || sync.status === "connecting";
  if (compact) {
    return (
      <button type="button" className={`btn btn-ghost px-2 ${STATUS_TONE[sync.status]}`} onClick={onOpen} aria-label={`ענן: ${STATUS_TEXT[sync.status]}`} title={STATUS_TEXT[sync.status]}>
        <Icon className={`w-5 h-5 ${spin ? "animate-spin" : ""}`} aria-hidden />
      </button>
    );
  }
  return (
    <button type="button" className="nav-item w-full" onClick={onOpen} title="סנכרון בין המחשב לטלפון">
      <Icon className={`w-[1.1rem] h-[1.1rem] shrink-0 ${STATUS_TONE[sync.status]} ${spin ? "animate-spin" : ""}`} aria-hidden />
      <span className="truncate">{STATUS_TEXT[sync.status]}</span>
    </button>
  );
}

/** Sign in to the cloud, see the sync state, sign out. */
export default function CloudDialog({ sync, onClose }: { sync: CloudSync; onClose: () => void }) {
  const [mode, setMode] = React.useState<"in" | "up">("in");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const signedIn = sync.email !== null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "in") await signIn(email, password);
      else await signUp(email, password);
      setPassword("");
    } catch (err) {
      setMessage({ tone: "error", text: authErrorText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-xl p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] grid gap-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="סנכרון לענן"
      >
        <div className="flex items-start gap-3">
          <Cloud className="w-6 h-6 text-sky-600 shrink-0 mt-0.5" aria-hidden />
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-semibold">סנכרון לענן</h2>
            <p className="text-sm text-slate-500">אותם לקוחות, הצעות והזמנות במחשב ובטלפון. כל מכשיר ממשיך לעבוד גם בלי אינטרנט ומעדכן כשהחיבור חוזר.</p>
          </div>
          <button type="button" className="btn btn-ghost px-2" onClick={onClose} aria-label="סגירה">
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>

        {sync.status === "off" ? (
          <p className="text-sm rounded-lg bg-amber-50 border border-amber-200 text-amber-900 p-3">
            פרויקט הענן עוד לא הוגדר בגרסה הזו של האפליקציה. הנתונים נשמרים במכשיר הזה בלבד.
          </p>
        ) : signedIn ? (
          <div className="grid gap-3">
            <div className="rounded-xl border border-slate-200 p-3 grid gap-1 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">מחובר בתור</span>
                <bdi className="font-medium truncate">{sync.email}</bdi>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">מצב</span>
                <span className={`font-medium ${STATUS_TONE[sync.status]}`}>
                  {STATUS_TEXT[sync.status]}
                  {sync.pending > 0 && ` (${sync.pending})`}
                </span>
              </div>
              {sync.lastSyncedAt && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">עודכן</span>
                  <span>{new Intl.DateTimeFormat("he-IL", { timeStyle: "short" }).format(sync.lastSyncedAt)}</span>
                </div>
              )}
              {sync.error && <div className="text-xs text-rose-700 break-words">{sync.error}</div>}
            </div>
            <p className="text-xs text-slate-500">כדי לראות את אותם נתונים בטלפון — מתחברים שם עם אותו אימייל וסיסמה.</p>
            <button type="button" className="btn btn-secondary justify-center" onClick={() => void signOutCloud()}>
              <LogOut className="w-4 h-4" aria-hidden />
              התנתקות (הנתונים נשארים במכשיר)
            </button>
          </div>
        ) : (
          <form className="grid gap-3" onSubmit={submit}>
            <div className="grid grid-cols-2 rounded-lg border border-slate-300 overflow-hidden text-sm" role="tablist">
              {(["in", "up"] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} className={`py-2 ${mode === m ? "bg-sky-600 text-white" : "bg-white hover:bg-slate-50"}`} onClick={() => setMode(m)}>
                  {m === "in" ? "התחברות" : "חשבון חדש"}
                </button>
              ))}
            </div>
            <label className="grid gap-1 text-sm">
              <span className="text-slate-700">אימייל</span>
              <input type="email" required autoComplete="username" dir="ltr" className="rounded-lg border border-slate-300 px-3 py-2" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-slate-700">סיסמה</span>
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                dir="ltr"
                className="rounded-lg border border-slate-300 px-3 py-2"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {message && <p className={`text-sm ${message.tone === "error" ? "text-rose-700" : "text-emerald-700"}`}>{message.text}</p>}
            <button type="submit" className="btn btn-primary justify-center py-2.5" disabled={busy}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
              {mode === "in" ? "התחברות וסנכרון" : "יצירת חשבון וסנכרון"}
            </button>
            {mode === "in" && (
              <button
                type="button"
                className="text-xs text-sky-700 hover:underline justify-self-start"
                onClick={async () => {
                  if (!email.trim()) return setMessage({ tone: "error", text: "כתבו את האימייל ואז לחצו שוב" });
                  try {
                    await resetPassword(email);
                    setMessage({ tone: "ok", text: "נשלח אימייל לאיפוס הסיסמה" });
                  } catch (err) {
                    setMessage({ tone: "error", text: authErrorText(err) });
                  }
                }}
              >
                שכחתי סיסמה
              </button>
            )}
            <p className="text-xs text-slate-500">
              בחיבור הראשון: מה שיש רק במכשיר הזה עולה לענן, מה שיש רק בענן יורד לכאן, ולרשומה שקיימת בשניהם — גרסת הענן נשמרת. שום דבר לא נמחק.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
