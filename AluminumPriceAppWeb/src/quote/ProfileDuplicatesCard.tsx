// Profiles that sell the same product at different prices: the user picks the right price and merges them into one
// (quote lines move to the kept profile; issued quotations keep their prices).
import { useState } from "react";
import type { AppState } from "../types";
import { duplicateProfileGroups, mergeProfileGroups, profileUses } from "./profileMerge";

const ils = (v: number) => `₪${v.toLocaleString("he-IL")}`;

export default function ProfileDuplicatesCard({ state, setState }: { state: AppState; setState: (fn: (s: AppState) => AppState) => void }) {
  const groups = duplicateProfileGroups(state.profiles, profileUses(state)).filter((g) => !g.samePrice);
  const [chosen, setChosen] = useState<Record<string, number>>({});
  if (!groups.length) return null;
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-3" data-testid="profile-duplicates">
      <div>
        <div className="font-semibold text-amber-900">פרופילים כפולים במחיר שונה ({groups.length})</div>
        <div className="text-xs text-amber-800">
          אותו מוצר (סדרה, פתיחה, זכוכית, רשת, תריס ותוספות) מופיע יותר מפעם אחת. בוחרים את המחיר הנכון וממזגים — פריטים בהצעות עוברים לפרופיל שנשאר, והמחירים בהצעות שכבר הופקו לא משתנים.
        </div>
      </div>
      {groups.map((g) => {
        const all = [g.keep, ...g.others];
        const price = chosen[g.key] ?? g.keep.unitPrice;
        return (
          <div key={g.key} className="rounded-lg border border-amber-200 bg-white p-2 space-y-2 text-sm">
            <div className="grid gap-1">
              {all.map((p) => (
                <label key={p.id} className="flex flex-wrap items-center gap-2">
                  <input type="radio" name={`dup-${g.key}`} checked={price === p.unitPrice} onChange={() => setChosen((c) => ({ ...c, [g.key]: p.unitPrice }))} />
                  <span className="font-medium">{p.name}</span>
                  <span className="tabular-nums text-slate-700">{ils(p.unitPrice)} למ״ר</span>
                  <span className="text-xs text-slate-500">{g.uses[p.id] ? `${g.uses[p.id]} פריטים בהצעות` : "לא בשימוש"}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-600">
                יישאר: <b>{g.keep.name}</b> במחיר {ils(price)}
                {g.keep.spec?.production.templateIds.length ? ` · ${g.keep.spec.production.templateIds.length} תבניות חיתוך (${g.keep.spec.production.series})` : ""}
              </span>
              <button type="button" className="btn btn-primary ms-auto" onClick={() => setState((s) => mergeProfileGroups(s, [{ keep: g.keep, others: g.others, price }]))}>
                מיזוג לפרופיל אחד
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
