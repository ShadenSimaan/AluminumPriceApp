// Number and money formatting for the production pages.
export const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
export const ils2 = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });
export const num1 = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 });
export const num2 = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
