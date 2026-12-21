// When the השלמת נתונים pop-up opens: by itself the first time something is missing for a job on a page (and again when an
// answer uncovers a new question), and from the page's "השלמת נתונים" bar.
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { ShutterMotorSettings } from "../quote/shutterMotors";
import { MissingDataDialog } from "./MissingDataDialog";
import type { MissingAnswers } from "./missingData";
import type { MissingNeed } from "./missingNeeds";
import type { CostingSettings } from "./types";

/** Questions about this job only; the rest is the general setup in הגדרות. */
const JOB_KINDS = new Set<MissingNeed["kind"]>(["size", "template", "lineVar", "glassSize", "orderLine"]);

/** What was already asked since the app opened, per page and job: closing the pop-up is respected until something new is missing. */
const asked = new Map<string, Set<string>>();

export function useMissingData({
  scope,
  needs,
  settings,
  motors,
  onSave,
  onOpenQuote,
}: {
  /** Page + job, e.g. "glass:<order id>". */
  scope: string;
  needs: MissingNeed[];
  settings: CostingSettings;
  motors?: ShutterMotorSettings;
  onSave: (needs: MissingNeed[], answers: MissingAnswers) => void;
  /** Opens the quotation, where window sizes are typed. */
  onOpenQuote?: () => void;
}): { open: () => void; bar: ReactNode; dialog: ReactNode } {
  const [shown, setShown] = useState<MissingNeed[] | null>(null);
  const required = needs.filter((n) => !n.optional);
  const signature = required.map((n) => n.id).join("\n");

  // Only what this job itself lacks (sizes, template, a typed glass size) opens the pop-up by itself; data shared
  // by all jobs is completed once in הגדרות → השלמת נתונים חסרים (or from the bar here).
  useEffect(() => {
    const seen = asked.get(scope) ?? new Set<string>();
    asked.set(scope, seen);
    const own = required.filter((n) => JOB_KINDS.has(n.kind));
    const fresh = own.some((n) => !seen.has(n.id));
    required.forEach((n) => seen.add(n.id));
    if (fresh) setShown(needs);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change in what is missing opens the pop-up
  }, [scope, signature]);

  const open = () => setShown(needs);
  const refs = [...new Set(required.flatMap((n) => n.refs))];
  return {
    open,
    bar: needs.length ? (
      <div
        className={`rounded-lg border px-3 py-2 text-sm flex flex-wrap items-center gap-2 ${required.length ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-white text-slate-600"}`}
      >
        {required.length > 0 && <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />}
        <span className="flex-1 min-w-[12rem]">
          {required.length ? (
            <>
              <b>{required.length === 1 ? "חסר נתון אחד" : `חסרים ${required.length} נתונים`}</b>
              {refs.length > 0 && ` · ${refs.slice(0, 6).join(", ")}${refs.length > 6 ? ` ועוד ${refs.length - 6}` : ""}`}
            </>
          ) : (
            "חסרים פרטי ספק לשליחת ההזמנה בוואטסאפ"
          )}
        </span>
        <button type="button" className={`btn ${required.length ? "btn-primary" : "btn-secondary"} py-1`} onClick={open}>
          השלמת נתונים
        </button>
      </div>
    ) : null,
    dialog: shown ? (
      <MissingDataDialog
        needs={shown}
        settings={settings}
        motors={motors}
        onClose={() => setShown(null)}
        onOpenQuote={onOpenQuote}
        onSave={(answers) => {
          const list = shown;
          setShown(null);
          onSave(list, answers);
        }}
      />
    ) : null,
  };
}
