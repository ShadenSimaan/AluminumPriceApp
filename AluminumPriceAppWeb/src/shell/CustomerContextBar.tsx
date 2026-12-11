// Breadcrumb above the customer's pages (document, production, orders): לקוחות › <customer> › <page>.
// One tap returns to the customer's card, so every order is reached from — and returns to — the customer.
import { ChevronLeft } from "lucide-react";
import { customerInitials } from "../pages/customerUi";

export default function CustomerContextBar({
  customerName,
  page,
  onCustomers,
  onCustomer,
}: {
  customerName: string;
  page: string;
  onCustomers: () => void;
  onCustomer: () => void;
}) {
  return (
    <nav aria-label="מיקום" className="flex items-center gap-1 text-sm min-w-0 -mb-1">
      <button type="button" className="text-slate-500 hover:text-sky-700 px-1 py-1 shrink-0" onClick={onCustomers}>
        לקוחות
      </button>
      <ChevronLeft className="w-4 h-4 text-slate-300 shrink-0" aria-hidden />
      <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 hover:border-sky-300 hover:bg-sky-50 ps-1 pe-2.5 py-0.5 min-w-0" onClick={onCustomer} title="לכרטיס הלקוח">
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-sky-600 text-white text-[11px] font-bold shrink-0">{customerInitials(customerName)}</span>
        <span className="font-semibold truncate">{customerName}</span>
      </button>
      {page && (
        <>
          <ChevronLeft className="w-4 h-4 text-slate-300 shrink-0" aria-hidden />
          <span className="text-slate-600 truncate">{page}</span>
        </>
      )}
    </nav>
  );
}
