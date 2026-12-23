// Customer wording for the built-in glass types on the "אפשרויות זכוכית" page (no prices, no technical figures).

/** Where each built-in glass type fits best (general guidance, no technical figures). */
export const GLASS_EXAMPLES: Record<string, { examples: string; light: number; sun: number; insulation: number }> = {
  clear: { examples: "חדרי שינה, מטבח וחלונות הפונים לצפון או מוצלים — כשרוצים מקסימום אור ונוף.", light: 3, sun: 1, insulation: 1 },
  anti_sun: { examples: "סלון וחלונות גדולים הפונים לדרום או למערב, ויטרינות וחזיתות בשמש ישירה.", light: 2, sun: 3, insulation: 2 },
  low_e: { examples: "בית ממוזג, חדרי ילדים וחזיתות החשופות לחום בקיץ ולקור בחורף — חוסך בחשמל.", light: 3, sun: 2, insulation: 3 },
};
